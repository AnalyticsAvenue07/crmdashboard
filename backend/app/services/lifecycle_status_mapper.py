"""
Pure, read-only status mapping helpers for Lead Lifecycle Intelligence.

Reuses the existing CANONICAL_STATUSES and DEFAULT_MAPPINGS without mutating
`status_mappings` in the database so existing CRM reconciliation tests and
business rules are completely unaffected.
"""
import hashlib
from typing import Dict, Optional, Tuple

from app.services.status_service import CANONICAL_STATUSES, DEFAULT_MAPPINGS

_CANONICAL_LOWER_MAP: Dict[str, str] = {s.lower(): s for s in CANONICAL_STATUSES}


def map_status_read_only(
    raw_label: Optional[str],
    pipeline_stage: Optional[str] = None,
    extra_mappings: Optional[Dict[str, str]] = None,
) -> str:
    """
    Resolve a raw TeleCRM status label to a canonical status label without
    side-effects or database writes. Unrecognized custom statuses are preserved
    verbatim (trimmed) instead of being masked as 'Fresh Leads'.
    """
    if raw_label is None or not str(raw_label).strip():
        stage_upper = (pipeline_stage or "").strip().upper()
        if stage_upper == "FRESH":
            return "Fresh Leads"
        if stage_upper == "WON":
            return "Won"
        if stage_upper == "LOST":
            return "Lost"
        return "Unknown"

    clean = str(raw_label).strip()
    lower = clean.lower()

    if lower in _CANONICAL_LOWER_MAP:
        return _CANONICAL_LOWER_MAP[lower]

    if lower in DEFAULT_MAPPINGS:
        return DEFAULT_MAPPINGS[lower]

    if extra_mappings and lower in extra_mappings:
        return extra_mappings[lower]

    # Do not mask distinct TeleCRM statuses like 'Retarget Lead' or 'Rejected'
    return clean


def infer_stage(canonical_status: Optional[str], pipeline_stage: Optional[str] = None) -> str:
    """Derive high-level pipeline stage (FRESH / ACTIVE / WON / LOST)."""
    if pipeline_stage and str(pipeline_stage).strip().upper() in ("FRESH", "ACTIVE", "WON", "LOST"):
        return str(pipeline_stage).strip().upper()
    s = (canonical_status or "").strip().lower()
    if s in ("fresh leads", "fresh"):
        return "FRESH"
    if s == "won":
        return "WON"
    if s == "lost":
        return "LOST"
    return "ACTIVE"


def derive_campaign_identity(raw_lead: Dict) -> Tuple[str, str, str, Optional[str], Optional[str], bool]:
    """
    Derive stable campaign identity for ALL leads (not only Facebook campaigns).
    Returns: (campaign_key, campaign_name, source_type, platform, lead_source, is_organic)

    Preserves exact campaign strings from TeleCRM fields without guessing or
    excluding Manual/Website/Organic/Older campaigns.
    """
    fields = raw_lead.get("fields") or {}
    if not isinstance(fields, dict):
        fields = {}

    # Detect organic_lead flag
    is_organic = False
    for k in ("organic_lead", "Organic Lead", "organicLead", "is_organic"):
        val = fields.get(k) if k in fields else raw_lead.get(k)
        if val is not None:
            if val is True or str(val).strip().lower() in ("yes", "true", "1"):
                is_organic = True
                break

    lead_source = str(fields.get("lead_source") or raw_lead.get("source") or "").strip()

    # 1. Explicit fb_campaign field (authoritative even if lead_source is blank/other)
    fb_campaign = str(fields.get("fb_campaign") or raw_lead.get("fb_campaign") or "").strip()
    if fb_campaign:
        digest = hashlib.sha256(fb_campaign.lower().encode("utf-8")).hexdigest()[:12]
        return f"fb:{digest}", fb_campaign, "FACEBOOK_CAMPAIGN", "Facebook", lead_source or "Facebook", is_organic

    # 2. Other explicit campaign fields
    for key in ("campaign", "campaign_name", "utm_campaign"):
        val = str(fields.get(key) or raw_lead.get(key) or "").strip()
        if val:
            platform = "Facebook" if lead_source.lower() == "facebook" else (lead_source or "Campaign")
            src_type = "FACEBOOK_CAMPAIGN" if lead_source.lower() == "facebook" else "OTHER_CAMPAIGN"
            digest = hashlib.sha256(f"{src_type}:{val.lower()}".encode("utf-8")).hexdigest()[:12]
            return f"cmp:{digest}", val, src_type, platform, lead_source or platform, is_organic

    # 3. Organic leads without explicit campaign
    if is_organic:
        return "organic:telecrm", "Organic Leads", "ORGANIC", "Organic", lead_source or "Organic", True

    # 4. Non-campaign sources (Manual, Excel, Website, Referral, Google, etc.)
    if lead_source:
        slug = hashlib.sha256(lead_source.lower().encode("utf-8")).hexdigest()[:10]
        return f"src:{slug}", f"Source: {lead_source}", "SOURCE_ONLY", lead_source, lead_source, False

    return "uncategorized", "No Campaign / Unspecified", "UNSPECIFIED", "Unspecified", "", False


def format_assignee_display_name(identifier: Optional[str], team_name_by_email: Optional[Dict[str, str]] = None) -> str:
    """Resolve human-readable assignee name from verified team-members mapping or email formatting."""
    if not identifier or not str(identifier).strip():
        return "Unassigned"
    val = str(identifier).strip()
    if team_name_by_email:
        mapped = team_name_by_email.get(val.lower())
        if mapped and mapped.strip():
            return mapped.strip()
    if "@" in val:
        local = val.split("@")[0]
        parts = [p.capitalize() for p in local.replace("_", ".").split(".") if p]
        if local.lower() == "ceo":
            return "Management (CEO)"
        if local.lower() == "indconnect":
            return "Indconnect Admin"
        return " ".join(parts) if parts else val
    return val


def compute_lifecycle_event_dedup_key(
    enterprise_id: str,
    telecrm_lead_id: str,
    telecrm_event_id: Optional[str],
    event_category: str,
    previous_status_id: Optional[int],
    new_status_id: Optional[int],
    previous_status_raw: Optional[str],
    new_status_raw: Optional[str],
    provider_timestamp_ms: Optional[int],
    event_timestamp_iso: str,
    actor_id: Optional[str],
) -> str:
    """
    Deterministic SHA-256 deduplication key for append-only lifecycle events.
    Uses provider `(enterprise_id, telecrm_event_id)` whenever available;
    otherwise falls back to a stable content tuple.
    """
    eid = (enterprise_id or "").strip()
    if telecrm_event_id and str(telecrm_event_id).strip():
        raw = f"ev|{eid}|{str(telecrm_event_id).strip()}"
    else:
        raw = (
            f"fb|{eid}|{telecrm_lead_id}|{event_category}|"
            f"{previous_status_id if previous_status_id is not None else previous_status_raw or ''}|"
            f"{new_status_id if new_status_id is not None else new_status_raw or ''}|"
            f"{provider_timestamp_ms if provider_timestamp_ms is not None else event_timestamp_iso}|"
            f"{actor_id or ''}"
        )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
