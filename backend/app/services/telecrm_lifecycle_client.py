"""
Authorized TeleCRM v2 Sync API client for Lead Lifecycle & Activity History.

Uses ONLY documented, authorized Sync API endpoints under:
  https://next.telecrm.in/autoupdate/v2/enterprise/{enterpriseId}

Verified live endpoints (read-only):
  - GET  /lead-stage-pipeline                 -> 28 statuses (active + archived) & lostReasons
  - GET  /team-members?skip=&limit=10         -> team member emails/names (server caps limit=10;
                                                 NOTE: does NOT return Firebase UID `id`)
  - POST /lead/search?skip=&limit=10          -> paginated leads across ALL statuses & campaigns
                                                 (server caps limit=10; supports onlyCount,
                                                  modified_on {from, to}, and actions.type filter)
  - GET  /lead/{leadId}                       -> single lead detail
  - POST /lead/{leadId}/action/search         -> paginated STATUS_CHANGE & other action events
                                                 (server caps limit=10; returns unique event `id`,
                                                  `creationTimestamp`, `fromStatusid`, `toStatusid`,
                                                  `employeeid` Firebase UID)

Never logs tokens or sensitive credentials. Never scrapes web UI or bypasses auth.
"""
import asyncio
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
import httpx

from app.core.config import settings

logger = logging.getLogger("telecrm_analytics.lifecycle_client")

MAX_RETRIES = 4
BASE_RETRY_DELAY = 1.0
REQUEST_TIMEOUT = 25.0
SERVER_PAGE_LIMIT = 10  # TeleCRM enforces max limit=10 on search/actions/team-members

_SENSITIVE_METADATA_KEYS = {
    "token",
    "authorization",
    "password",
    "secret",
    "phonenumber",
    "teammemberphonenumber",
    "phone",
    "email",
    "mobile",
    "messagetext",
    "richtext",
    "text",
    "note",
    "callrecording",
    "whatsappid",
    "contextid",
    "list",
    "wacainteractive",
    "replybutton",
    "referralmsg",
    "contact",
    "mediainformation",
    "location",
}


def sanitize_action_metadata(raw_action: Dict[str, Any]) -> Dict[str, Any]:
    """Strip PII, message bodies, phone numbers, and secrets before persisting event metadata."""
    clean: Dict[str, Any] = {}
    for k, v in raw_action.items():
        kl = k.lower()
        if kl in _SENSITIVE_METADATA_KEYS or any(s in kl for s in ("token", "secret", "password", "auth")):
            continue
        if isinstance(v, (str, int, float, bool)) or v is None:
            clean[k] = v
        elif isinstance(v, list) and len(v) <= 20 and all(isinstance(x, (str, int, float, bool)) for x in v):
            clean[k] = v
    return clean


def sanitize_other_activity(raw_action: Dict[str, Any]) -> Dict[str, Any]:
    """
    Build a safe summary of a non-status activity record (call/note/WA/assignment)
    for display in the separate 'Other Activities' tab of the lead timeline.
    Never exposes raw tokens or internal credentials.
    """
    act_type = str(raw_action.get("type") or "ACTIVITY")
    summary_parts: List[str] = []
    if act_type in ("OUTGOING_CALL", "INCOMING_CALL"):
        dur = raw_action.get("duration")
        if dur is not None:
            summary_parts.append(f"Duration: {dur}s")
        fb = raw_action.get("feedback")
        if fb:
            summary_parts.append(f"Feedback: {str(fb)[:120]}")
    elif act_type == "USER_NOTE":
        txt = raw_action.get("text")
        if txt:
            summary_parts.append(str(txt)[:240])
    elif "WHATSAPP" in act_type:
        mt = raw_action.get("msgType")
        if mt:
            summary_parts.append(f"Type: {mt}")
        txt = raw_action.get("messageText")
        if txt:
            summary_parts.append(str(txt)[:200])
    elif act_type == "LEAD_ASSIGNMENT":
        if raw_action.get("fromEmployeeid") or raw_action.get("toEmployeeid"):
            summary_parts.append("Assignee updated")

    return {
        "event_id": raw_action.get("id"),
        "type": act_type,
        "creation_timestamp_ms": raw_action.get("creationTimestamp"),
        "modification_timestamp_ms": raw_action.get("modificationTimestamp"),
        "actor_id": raw_action.get("employeeid") or None,
        "summary": " · ".join(summary_parts) if summary_parts else act_type.replace("_", " ").title(),
    }


def _derive_base_url(enterprise_id: str, sync_url: Optional[str]) -> str:
    if sync_url:
        m = re.match(r"^(https?://[^/]+/autoupdate/v2/enterprise/[^/]+)", sync_url.strip())
        if m:
            return m.group(1)
    return f"https://next.telecrm.in/autoupdate/v2/enterprise/{enterprise_id}"


class TeleCRMLifecycleClient:
    """Async HTTP client wrapping authorized TeleCRM v2 historical lifecycle endpoints."""

    def __init__(
        self,
        enterprise_id: Optional[str] = None,
        access_token: Optional[str] = None,
        sync_url: Optional[str] = None,
        timeout: float = REQUEST_TIMEOUT,
    ):
        self.enterprise_id = enterprise_id or settings.TELECRM_ENTERPRISE_ID
        self.access_token = access_token if access_token is not None else settings.TELECRM_ACCESS_TOKEN
        self.base_url = _derive_base_url(self.enterprise_id, sync_url or settings.TELECRM_SYNC_API_URL)
        self.timeout = timeout

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    async def _request(
        self,
        client: httpx.AsyncClient,
        method: str,
        path: str,
        *,
        json_body: Optional[Dict[str, Any]] = None,
        params: Optional[Dict[str, Any]] = None,
    ) -> Tuple[Optional[Dict[str, Any]], Optional[str], Optional[int]]:
        """
        Execute an HTTP request with retry & exponential backoff for 429, 5xx,
        and transient network/timeout errors.
        Returns: (parsed_json, error_message, status_code)
        """
        if not self.access_token:
            return None, "TELECRM_ACCESS_TOKEN is not configured", None

        url = f"{self.base_url}{path}"
        last_err: Optional[str] = None
        last_status: Optional[int] = None

        for attempt in range(MAX_RETRIES + 1):
            try:
                resp = await client.request(
                    method,
                    url,
                    json=json_body,
                    params=params,
                    headers=self._headers(),
                    timeout=self.timeout,
                )
                last_status = resp.status_code

                if resp.status_code == 200:
                    try:
                        return resp.json(), None, 200
                    except Exception as je:
                        return None, f"Invalid JSON response: {type(je).__name__}", 200

                if resp.status_code in (401, 403):
                    msg = f"TeleCRM authorization failed (HTTP {resp.status_code})"
                    logger.error(f"LC_API_AUTH_ERROR | path={path} | status={resp.status_code}")
                    return None, msg, resp.status_code

                if resp.status_code == 404:
                    return None, f"Resource not found (HTTP 404)", 404

                if resp.status_code == 429:
                    retry_after = resp.headers.get("Retry-After")
                    delay = BASE_RETRY_DELAY * (2 ** (attempt + 1))
                    if retry_after:
                        try:
                            delay = max(1.0, min(60.0, float(retry_after)))
                        except ValueError:
                            pass
                    last_err = f"Rate limited (HTTP 429)"
                    if attempt < MAX_RETRIES:
                        logger.warning(f"LC_API_429 | path={path} | sleep={delay}s | attempt={attempt+1}/{MAX_RETRIES}")
                        await asyncio.sleep(delay)
                        continue
                    return None, last_err, 429

                if resp.status_code >= 500:
                    last_err = f"TeleCRM server error (HTTP {resp.status_code})"
                    if attempt < MAX_RETRIES:
                        delay = BASE_RETRY_DELAY * (2 ** attempt)
                        logger.warning(f"LC_API_5XX | path={path} | status={resp.status_code} | sleep={delay}s")
                        await asyncio.sleep(delay)
                        continue
                    return None, last_err, resp.status_code

                return None, f"TeleCRM API error (HTTP {resp.status_code})", resp.status_code

            except (httpx.TimeoutException, httpx.TransportError) as e:
                last_err = f"Network/timeout error ({type(e).__name__})"
                if attempt < MAX_RETRIES:
                    delay = BASE_RETRY_DELAY * (2 ** attempt)
                    logger.warning(f"LC_API_RETRY | path={path} | err={type(e).__name__} | sleep={delay}s")
                    await asyncio.sleep(delay)
                    continue
                return None, last_err, last_status
            except Exception as e:
                return None, f"Unexpected error ({type(e).__name__}: {str(e)[:120]})", last_status

        return None, last_err or "Request failed", last_status

    def build_client(self, max_connections: int = 10) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=self.timeout,
            limits=httpx.Limits(max_connections=max_connections, max_keepalive_connections=max_connections),
        )

    async def fetch_pipeline_statuses(
        self, client: Optional[httpx.AsyncClient] = None
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Optional[str]]:
        """GET /lead-stage-pipeline -> (statuses, lost_reasons, error)."""
        async def _run(c: httpx.AsyncClient):
            data, err, _ = await self._request(c, "GET", "/lead-stage-pipeline")
            if err or not isinstance(data, dict):
                return [], [], err or "Empty pipeline response"
            return list(data.get("statuses") or []), list(data.get("lostReasons") or []), None

        if client is not None:
            return await _run(client)
        async with self.build_client(2) as c:
            return await _run(c)

    async def fetch_team_members(
        self, client: Optional[httpx.AsyncClient] = None
    ) -> Tuple[List[Dict[str, Any]], Optional[str]]:
        """GET /team-members paginated by 10 (includes deleted members for historical display)."""
        async def _run(c: httpx.AsyncClient):
            members: List[Dict[str, Any]] = []
            skip = 0
            while skip < 1000:
                data, err, _ = await self._request(
                    c,
                    "GET",
                    "/team-members",
                    params={"skip": skip, "limit": SERVER_PAGE_LIMIT, "includeDeleted": "true"},
                )
                if err or not isinstance(data, dict):
                    return members, err
                batch = data.get("data") or []
                total = int(data.get("total_count") or 0)
                members.extend(batch)
                if not batch:
                    break
                skip += len(batch)
                if total > 0 and skip >= total:
                    break
                if total == 0 and len(batch) < SERVER_PAGE_LIMIT:
                    break
            return members, None

        if client is not None:
            return await _run(client)
        async with self.build_client(2) as c:
            return await _run(c)

    async def count_leads(
        self,
        client: httpx.AsyncClient,
        *,
        fields: Optional[Dict[str, Any]] = None,
        actions: Optional[Dict[str, Any]] = None,
    ) -> Tuple[Optional[int], Optional[str]]:
        body: Dict[str, Any] = {"fields": fields or {}}
        if actions:
            body["actions"] = actions
        data, err, _ = await self._request(
            client,
            "POST",
            "/lead/search",
            json_body=body,
            params={"onlyCount": "true"},
        )
        if err or not isinstance(data, dict):
            return None, err or "Failed to count leads"
        return int(data.get("total_count") or 0), None

    async def fetch_leads_page(
        self,
        client: httpx.AsyncClient,
        *,
        skip: int = 0,
        limit: int = SERVER_PAGE_LIMIT,
        fields: Optional[Dict[str, Any]] = None,
        actions: Optional[Dict[str, Any]] = None,
    ) -> Tuple[List[Dict[str, Any]], int, Optional[str]]:
        body: Dict[str, Any] = {"fields": fields or {}}
        if actions:
            body["actions"] = actions
        data, err, _ = await self._request(
            client,
            "POST",
            "/lead/search",
            json_body=body,
            params={"skip": skip, "limit": min(limit, SERVER_PAGE_LIMIT)},
        )
        if err or not isinstance(data, dict):
            return [], 0, err or "Empty lead search response"
        return list(data.get("data") or []), int(data.get("total_count") or 0), None

    async def fetch_lead_by_id(
        self, lead_id: str, client: Optional[httpx.AsyncClient] = None
    ) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        async def _run(c: httpx.AsyncClient):
            data, err, _ = await self._request(c, "GET", f"/lead/{lead_id}")
            return data, err

        if client is not None:
            return await _run(client)
        async with self.build_client(2) as c:
            return await _run(c)

    async def fetch_lead_status_changes(
        self,
        lead_id: str,
        client: Optional[httpx.AsyncClient] = None,
        max_pages: int = 50,
    ) -> Tuple[List[Dict[str, Any]], str, Optional[str], int]:
        """
        Retrieve ALL genuine STATUS_CHANGE events for a single lead via
        POST /lead/{leadId}/action/search with {"type": "STATUS_CHANGE"}.

        Returns: (events, sync_status, error_message, provider_total_count)
          sync_status is one of: "SYNCED", "PARTIAL", "FAILED"
        """
        async def _run(c: httpx.AsyncClient):
            events: List[Dict[str, Any]] = []
            seen_ids = set()
            skip = 0
            total_count = 0

            for _ in range(max_pages):
                data, err, _ = await self._request(
                    c,
                    "POST",
                    f"/lead/{lead_id}/action/search",
                    json_body={"type": "STATUS_CHANGE"},
                    params={"skip": skip, "limit": SERVER_PAGE_LIMIT},
                )
                if err or not isinstance(data, dict):
                    if events:
                        return events, "PARTIAL", err or "Partial pagination failure", total_count
                    return [], "FAILED", err or "Failed to fetch status change actions", 0

                batch = data.get("data") or []
                total_count = int(data.get("total_count") or 0)
                if not batch:
                    break

                for item in batch:
                    if isinstance(item, dict) and item.get("type") == "STATUS_CHANGE":
                        aid = item.get("id")
                        if aid and aid in seen_ids:
                            continue
                        if aid:
                            seen_ids.add(aid)
                        events.append(item)

                skip += len(batch)
                if total_count > 0 and skip >= total_count:
                    return events, "SYNCED", None, total_count
                if total_count == 0 and len(batch) < SERVER_PAGE_LIMIT:
                    return events, "SYNCED", None, len(events)

            # Hit max_pages before reaching total_count
            if total_count > skip:
                return events, "PARTIAL", f"Reached safety page cap ({max_pages}); fetched {skip}/{total_count}", total_count
            return events, "SYNCED", None, total_count or len(events)

        if client is not None:
            return await _run(client)
        async with self.build_client(2) as c:
            return await _run(c)

    async def fetch_lead_other_activities(
        self,
        lead_id: str,
        *,
        skip: int = 0,
        limit: int = SERVER_PAGE_LIMIT,
        client: Optional[httpx.AsyncClient] = None,
    ) -> Tuple[List[Dict[str, Any]], int, Optional[str]]:
        """
        Read-only fetch of non-STATUS_CHANGE activities (calls, notes, WhatsApp,
        assignments) for display in a strictly separated timeline section.
        """
        async def _run(c: httpx.AsyncClient):
            data, err, _ = await self._request(
                c,
                "POST",
                f"/lead/{lead_id}/action/search",
                json_body={},
                params={"skip": skip, "limit": min(limit, SERVER_PAGE_LIMIT)},
            )
            if err or not isinstance(data, dict):
                return [], 0, err or "Failed to fetch lead activities"
            batch = data.get("data") or []
            total = int(data.get("total_count") or 0)
            non_status = [
                sanitize_other_activity(item)
                for item in batch
                if isinstance(item, dict) and item.get("type") != "STATUS_CHANGE"
            ]
            return non_status, total, None

        if client is not None:
            return await _run(client)
        async with self.build_client(2) as c:
            return await _run(c)
