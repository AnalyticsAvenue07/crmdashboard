import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Dict, List, Optional
import httpx

from app.core.config import settings

logger = logging.getLogger("telecrm_analytics.client")

MAX_RETRIES = 3
RETRY_DELAYS = [1.0, 2.0, 4.0]
REQUEST_TIMEOUT = 30.0

class TeleCRMClient:
    """
    HTTP Client for TeleCRM Sync API with rate-limiting, retries, and exponential backoff.
    Conforms to official TeleCRM OpenAPI Specification.
    """
    def __init__(self, enterprise_id: Optional[str] = None, access_token: Optional[str] = None):
        self.enterprise_id = enterprise_id or settings.TELECRM_ENTERPRISE_ID
        self.access_token = access_token or settings.TELECRM_ACCESS_TOKEN
        self.sync_url = settings.get_sync_url()
        self.timeout = REQUEST_TIMEOUT
        self.last_total_count: int = 0
        self.workspace_total_count: int = 0
        self.campaign_total_count: int = 0
        self.organic_total_count: int = 0
        self.last_fetch_failed: bool = False
        self.last_fetch_pages: int = 0

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    async def _post(
        self,
        body: Dict[str, Any],
        params: Optional[Dict[str, Any]] = None,
        retry_count: int = 0
    ) -> Optional[Dict[str, Any]]:
        """POST request with query params, exponential backoff, and safe token error logging."""
        if not self.access_token:
            logger.warning("TELECRM_API | status=NO_ACCESS_TOKEN_CONFIGURED")
            return None

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(
                    self.sync_url,
                    json=body,
                    params=params,
                    headers=self._headers()
                )

                if response.status_code == 200:
                    return response.json()
                elif response.status_code in (401, 403):
                    logger.error(f"TELECRM_AUTH_FAILED | status={response.status_code} | msg=Invalid or expired token")
                    return None
                elif response.status_code == 429:
                    logger.warning(f"TELECRM_RATE_LIMIT | status=429 | retry={retry_count + 1}/{MAX_RETRIES}")
                    if retry_count < MAX_RETRIES:
                        await asyncio.sleep(RETRY_DELAYS[retry_count] * 2)
                        return await self._post(body, params=params, retry_count=retry_count + 1)
                    return None
                elif response.status_code >= 500:
                    logger.warning(f"TELECRM_SERVER_ERROR | status={response.status_code} | retry={retry_count + 1}/{MAX_RETRIES}")
                    if retry_count < MAX_RETRIES:
                        await asyncio.sleep(RETRY_DELAYS[retry_count])
                        return await self._post(body, params=params, retry_count=retry_count + 1)
                    return None
                else:
                    logger.error(f"TELECRM_API_ERROR | status={response.status_code} | body={response.text[:200]}")
                    return None

        except httpx.TimeoutException:
            logger.warning(f"TELECRM_TIMEOUT | retry={retry_count + 1}/{MAX_RETRIES}")
            if retry_count < MAX_RETRIES:
                await asyncio.sleep(RETRY_DELAYS[retry_count])
                return await self._post(body, params=params, retry_count=retry_count + 1)
            return None
        except Exception as e:
            logger.error(f"TELECRM_EXCEPTION | error={type(e).__name__}: {str(e)} | retry={retry_count + 1}/{MAX_RETRIES}")
            if retry_count < MAX_RETRIES:
                await asyncio.sleep(RETRY_DELAYS[retry_count])
                return await self._post(body, params=params, retry_count=retry_count + 1)
            return None

    async def get_lead_by_id(self, lead_id: str) -> Optional[Dict[str, Any]]:
        """Fetch lead details from GET /enterprise/{EID}/lead/{lead_id}."""
        if not self.access_token or not lead_id:
            return None
        url = f"https://next.telecrm.in/autoupdate/v2/enterprise/{self.enterprise_id}/lead/{lead_id}"
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.get(url, headers=self._headers())
                if resp.status_code == 200:
                    return resp.json()
                return None
        except Exception as e:
            logger.error(f"TELECRM_GET_LEAD_ERROR | lead_id={lead_id} | error={str(e)}")
            return None

    def matches_campaign(self, lead_data: Dict[str, Any], target_campaign: str) -> bool:
        """
        Check if a lead belongs to the target campaign:
        AA | Lead | TN | GenAI + Data Analytics | Sep 01

        Strict Rule:
        1. Organic/manual leads without explicit Facebook campaign metadata are never matched.
        2. Requires exact campaign name or authoritative campaign identifier. No loose substring guessing.
        """
        if not isinstance(lead_data, dict):
            return False

        target = (target_campaign or "").strip()
        if not target:
            return False
        target_lower = target.lower()

        # Reject organic leads immediately
        is_org, _ = self.is_organic_lead(lead_data)
        if is_org:
            return False

        fields = lead_data.get("fields", {})
        if not isinstance(fields, dict):
            fields = {}

        lead_source = str(fields.get("lead_source") or lead_data.get("source") or "").strip().lower()
        if lead_source in ("manual", "organic", "referral", "website", "google"):
            # Without explicit fb_campaign field, cannot be matched to Facebook campaign
            if not (fields.get("fb_campaign") or lead_data.get("fb_campaign")):
                return False

        # 1. Authoritative campaign fields
        for field_name in ("fb_campaign", "campaign", "campaign_name", "utm_campaign", "batch", "program"):
            val = fields.get(field_name) or lead_data.get(field_name)
            if val:
                val_str = str(val).strip()
                val_lower = val_str.lower()
                # Strict exact match
                if val_str == target or val_lower == target_lower:
                    return True
                if field_name == "batch" and val_lower in ("sept 1", "sep 01", "sep 1", "sept 01") and ("sep 01" in target_lower or "sept 1" in target_lower):
                    return True

        # 2. Exact tag match only
        tags = fields.get("tags") or lead_data.get("tags") or []
        if isinstance(tags, list):
            for t in tags:
                t_str = str(t).strip().lower()
                if t_str == target_lower:
                    return True

        return False

    async def fetch_campaign_leads(
        self,
        target_campaign: str,
        page_size: int = 100,
        limit_total: Optional[int] = None,
        since_timestamp: Optional[datetime] = None
    ) -> AsyncGenerator[List[Dict[str, Any]], None]:
        """
        Paginate through TeleCRM leads using URL query parameters skip and limit.
        Yields batches of leads that belong to the target campaign.
        Safely avoids sending unsupported MongoDB operators to the search endpoint.
        """
        skip = 0
        total_matched = 0
        self.last_fetch_failed = False
        self.last_fetch_pages = 0
        self.campaign_total_count = 0

        while True:
            body: Dict[str, Any] = {
                "fields": {},
            }

            params: Dict[str, Any] = {
                "skip": skip,
                "limit": page_size,
            }

            logger.info(f"TELECRM_FETCH | skip={skip} | limit={page_size}")
            resp = await self._post(body, params=params)

            if not resp or "data" not in resp:
                self.last_fetch_failed = True
                logger.warning(f"TELECRM_FETCH_INCOMPLETE | missing_data_response | skip={skip}")
                break

            self.last_fetch_pages += 1
            leads_batch = resp.get("data", [])
            total_count = resp.get("total_count", 0) or 0
            self.workspace_total_count = total_count
            self.last_total_count = total_count

            if not leads_batch:
                break

            # Filter for target campaign
            matched_leads = [
                lead for lead in leads_batch
                if self.matches_campaign(lead, target_campaign)
            ]

            if matched_leads:
                total_matched += len(matched_leads)
                self.campaign_total_count = total_matched
                yield matched_leads

            if limit_total and total_matched >= limit_total:
                break

            skip += len(leads_batch)
            if total_count > 0 and skip >= total_count:
                break
            if total_count == 0 and len(leads_batch) < page_size:
                break

        self.campaign_total_count = total_matched

    def extract_facebook_campaign(self, lead_data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Authoritatively extract Facebook campaign information from TeleCRM lead data.
        Determines Facebook campaign identity based on:
        1. fields.fb_campaign (authoritative TeleCRM field)
        2. fields.lead_source == 'Facebook' or source == 'Facebook'
        3. fields.fb_o in ('fb', 'ig') or fields.fb_ad present

        Explicitly rejects:
        - Non-Facebook campaigns (Google, Website, Referral, etc.)
        - Pure organic leads without Facebook campaign linkage
        """
        if not isinstance(lead_data, dict):
            return None

        fields = lead_data.get("fields", {})
        if not isinstance(fields, dict):
            fields = {}

        # 1. Authoritative fb_campaign field in TeleCRM
        fb_campaign = fields.get("fb_campaign") or lead_data.get("fb_campaign")
        if fb_campaign:
            camp_name = str(fb_campaign).strip()
            if camp_name:
                lead_source = fields.get("lead_source") or lead_data.get("lead_source") or "Facebook"
                return {
                    "campaign_name": camp_name,
                    "platform": "Facebook",
                    "source": str(lead_source).strip() or "Facebook",
                    "raw_campaign_data": {
                        "fb_campaign": camp_name,
                        "ad_set_name": fields.get("ad_set_name"),
                        "ad_set_id": fields.get("ad_set_id"),
                        "fb_ad": fields.get("fb_ad"),
                        "fb_o": fields.get("fb_o"),
                        "lead_source": lead_source,
                    }
                }

        # Check if lead qualifies as organic - organic leads without explicit fb_campaign cannot be Facebook campaign leads
        is_org, _ = self.is_organic_lead(lead_data)
        if is_org and not (fields.get("fb_campaign") or lead_data.get("fb_campaign")):
            return None

        # 2. Check if platform/source is explicitly Facebook
        lead_source = str(fields.get("lead_source") or lead_data.get("source") or "").strip()
        is_fb_source = lead_source.lower() == "facebook" or fields.get("fb_o") in ("fb", "ig") or fields.get("fb_ad")

        # Explicitly reject known non-Facebook sources if no FB metadata
        if lead_source.lower() in ("google", "google_search", "website", "referral", "linkedin", "organic", "manual") and not is_fb_source:
            return None

        # Check for campaign name in standard fields if Facebook origin confirmed
        for key in ("campaign", "campaign_name", "utm_campaign"):
            val = fields.get(key) or lead_data.get(key)
            if val:
                camp_name = str(val).strip()
                if is_fb_source and camp_name:
                    return {
                        "campaign_name": camp_name,
                        "platform": "Facebook",
                        "source": lead_source or "Facebook",
                        "raw_campaign_data": {
                            "campaign": camp_name,
                            "lead_source": lead_source,
                        }
                    }

        return None

    async def fetch_all_leads(
        self,
        page_size: int = 100,
        limit_total: Optional[int] = None,
    ) -> AsyncGenerator[List[Dict[str, Any]], None]:
        """
        Paginates through ALL TeleCRM leads using URL query parameters skip and limit.
        Yields raw batches of leads for multi-campaign discovery and lead ingestion.
        """
        skip = 0
        total_fetched = 0
        self.last_fetch_failed = False
        self.last_fetch_pages = 0

        while True:
            body: Dict[str, Any] = {
                "fields": {},
            }
            params: Dict[str, Any] = {
                "skip": skip,
                "limit": page_size,
            }

            logger.info(f"TELECRM_FETCH_ALL | skip={skip} | limit={page_size}")
            resp = await self._post(body, params=params)

            if not resp or "data" not in resp:
                self.last_fetch_failed = True
                logger.warning(f"TELECRM_FETCH_ALL_INCOMPLETE | missing_data_response | skip={skip}")
                break

            self.last_fetch_pages += 1
            leads_batch = resp.get("data", [])
            total_count = resp.get("total_count", 0) or 0
            self.workspace_total_count = total_count
            self.last_total_count = total_count

            if not leads_batch:
                break

            total_fetched += len(leads_batch)
            yield leads_batch

            if limit_total and total_fetched >= limit_total:
                break

            skip += len(leads_batch)
            if total_count > 0 and skip >= total_count:
                break
            if total_count == 0 and len(leads_batch) < page_size:
                break

    def is_organic_lead(self, lead_data: Dict[str, Any]) -> tuple[bool, Optional[str]]:

        """
        Determines whether a lead qualifies as an Organic Lead based on the actual
        TeleCRM API field 'organic_lead'.
        Returns: (is_organic: bool, raw_value: Optional[str])
        """
        fields = lead_data.get("fields", {})
        if not isinstance(fields, dict):
            fields = {}

        # Search across exact field names observed in TeleCRM schema
        for key in ("organic_lead", "Organic Lead", "organicLead", "is_organic"):
            val = fields.get(key) if key in fields else lead_data.get(key)
            if val is not None:
                raw_str = str(val).strip()
                if raw_str.lower() in ("yes", "true", "1") or val is True:
                    return True, raw_str
                return False, raw_str

        return False, None

    async def fetch_organic_leads(
        self,
        page_size: int = 100,
        limit_total: Optional[int] = None
    ) -> AsyncGenerator[List[Dict[str, Any]], None]:
        """
        Paginates through ALL TeleCRM leads using URL query parameters skip and limit.
        Yields batches of leads that qualify as Organic Leads (organic_lead == Yes/True).
        Never stops early until the entire TeleCRM workspace leads are evaluated.
        Tracks organic_total_count and workspace_total_count dynamically.
        """
        skip = 0
        total_organic_matched = 0
        self.last_fetch_failed = False
        self.last_fetch_pages = 0
        self.organic_total_count = 0

        while True:
            body: Dict[str, Any] = {
                "fields": {},
            }

            params: Dict[str, Any] = {
                "skip": skip,
                "limit": page_size,
            }

            logger.info(f"TELECRM_ORGANIC_FETCH | skip={skip} | limit={page_size}")
            resp = await self._post(body, params=params)

            if not resp or "data" not in resp:
                self.last_fetch_failed = True
                logger.warning(f"TELECRM_ORGANIC_FETCH_INCOMPLETE | missing_data_response | skip={skip}")
                break

            self.last_fetch_pages += 1
            leads_batch = resp.get("data", [])
            total_count = resp.get("total_count", 0) or 0
            self.workspace_total_count = total_count
            self.last_total_count = total_count

            if not leads_batch:
                break

            # Filter for organic leads
            organic_leads = [
                lead for lead in leads_batch
                if self.is_organic_lead(lead)[0]
            ]

            if organic_leads:
                total_organic_matched += len(organic_leads)
                self.organic_total_count = total_organic_matched
                yield organic_leads

            if limit_total and total_organic_matched >= limit_total:
                break

            skip += len(leads_batch)
            if total_count > 0 and skip >= total_count:
                break
            if total_count == 0 and len(leads_batch) < page_size:
                break

        self.organic_total_count = total_organic_matched

