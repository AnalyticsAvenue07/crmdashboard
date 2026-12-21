import hashlib
from typing import Dict, List, Optional
from sqlalchemy.orm import Session
from app.models.status_mapping import StatusMapping
from app.core.timezone import get_utc_now

CANONICAL_STATUSES = [
    "Fresh Leads",
    "Presentation Scheduled",
    "Presentation Done",
    "Call Not Picked",
    "Call Back Later",
    "Fee Pending",
    "Future Prospect",
    "Not Interested",
    "Won",
    "Lost",
    "Wrong Number",
]

DEFAULT_MAPPINGS = {
    # Fresh variations
    "fresh": "Fresh Leads",
    "fresh lead": "Fresh Leads",
    "fresh leads": "Fresh Leads",
    "new": "Fresh Leads",
    "new lead": "Fresh Leads",
    "imported": "Fresh Leads",
    
    # Presentation Scheduled variations
    "presentation scheduled": "Presentation Scheduled",
    "scheduled": "Presentation Scheduled",
    "demo scheduled": "Presentation Scheduled",
    "webinar scheduled": "Presentation Scheduled",
    
    # Presentation Done variations
    "presentation done": "Presentation Done",
    "done": "Presentation Done",
    "demo attended": "Presentation Done",
    "attended": "Presentation Done",
    "webinar attended": "Presentation Done",
    
    # Call Not Picked variations
    "call not picked": "Call Not Picked",
    "not picked": "Call Not Picked",
    "unpicked call": "Call Not Picked",
    "rnr": "Call Not Picked",
    "ring no response": "Call Not Picked",
    "no response": "Call Not Picked",
    "unanswered": "Call Not Picked",
    "call disconnect": "Call Not Picked",
    "call disconnected": "Call Not Picked",
    
    # Call Back Later variations
    "call back later": "Call Back Later",
    "callback": "Call Back Later",
    "call back": "Call Back Later",
    "reminder call": "Call Back Later",
    "follow up": "Call Back Later",
    "followup": "Call Back Later",

    # Presentation Scheduled variations
    "webinar invite": "Presentation Scheduled",
    
    # Fee Pending variations
    "fee pending": "Fee Pending",
    "pending fee": "Fee Pending",
    "payment pending": "Fee Pending",
    "token received": "Fee Pending",
    "fee issue": "Fee Pending",
    "fee negotation": "Fee Pending",
    "fee negotiation": "Fee Pending",
    
    # Future Prospect variations
    "future prospect": "Future Prospect",
    "prospect": "Future Prospect",
    "next batch": "Future Prospect",
    "existing": "Future Prospect",
    "job seekers": "Future Prospect",
    "hire": "Future Prospect",
    
    # Not Interested variations
    "not interested": "Not Interested",
    "ni": "Not Interested",
    "dropped": "Not Interested",
    "junk": "Not Interested",

    # Won variations
    "won": "Won",
    "closed won": "Won",
    "converted": "Won",
    "admission taken": "Won",

    # Lost variations
    "lost": "Lost",
    "closed lost": "Lost",
    "dead lead": "Lost",

    # Wrong Number variations
    "wrong number": "Wrong Number",
    "wrong no": "Wrong Number",
    "invalid number": "Wrong Number",
    "wn": "Wrong Number",
}

class StatusService:
    def __init__(self):
        self._cached_mappings: Dict[str, str] = {}
        self._cache_initialized = False

    def init_cache(self, db: Session):
        """Load mappings from database into in-memory cache and sync defaults."""
        existing = db.query(StatusMapping).filter(StatusMapping.active == True).all()
        existing_sources = {m.source_status.lower().strip(): m for m in existing}

        # Sync all canonical mappings
        for src, can in DEFAULT_MAPPINGS.items():
            if src in existing_sources:
                curr_mapping = existing_sources[src]
                if curr_mapping.canonical_status != can:
                    curr_mapping.canonical_status = can
                    db.add(curr_mapping)
            else:
                db_mapping = StatusMapping(source_status=src, canonical_status=can, active=True)
                db.add(db_mapping)

        try:
            with db.begin_nested():
                db.flush()
        except Exception:
            pass

        # Reload after sync
        all_active = db.query(StatusMapping).filter(StatusMapping.active == True).all()
        self._cached_mappings = {m.source_status.lower().strip(): m.canonical_status for m in all_active}
        self._cache_initialized = True

    def normalize_status_with_confidence(self, raw_status: Optional[str], db: Session) -> tuple[str, str]:
        """
        Normalize a raw TeleCRM status string and return (canonical_status, confidence_level).
        Confidence levels: EXACT, NORMALIZED, KEYWORD, RAW
        """
        if not raw_status or not str(raw_status).strip():
            return "Fresh Leads", "EXACT"

        cleaned = str(raw_status).lower().strip()

        if not self._cache_initialized:
            self.init_cache(db)

        # 1. Exact canonical status match (case-insensitive)
        for can in CANONICAL_STATUSES:
            if cleaned == can.lower():
                return can, "EXACT"

        # 2. Cached mappings match
        if cleaned in self._cached_mappings:
            return self._cached_mappings[cleaned], "NORMALIZED"

        # 3. Keyword heuristic match
        canonical = None
        if "won" in cleaned or "convert" in cleaned:
            canonical = "Won"
        elif "wrong" in cleaned or "invalid" in cleaned:
            canonical = "Wrong Number"
        elif "schedul" in cleaned:
            canonical = "Presentation Scheduled"
        elif "done" in cleaned or "attend" in cleaned:
            canonical = "Presentation Done"
        elif "pick" in cleaned or "rnr" in cleaned:
            canonical = "Call Not Picked"
        elif "back" in cleaned or "follow" in cleaned:
            canonical = "Call Back Later"
        elif "fee" in cleaned or "pay" in cleaned:
            canonical = "Fee Pending"
        elif "prospect" in cleaned:
            canonical = "Future Prospect"
        elif "lost" in cleaned:
            canonical = "Lost"
        elif "not" in cleaned or "drop" in cleaned:
            canonical = "Not Interested"
        elif "fresh" in cleaned or "new" in cleaned:
            canonical = "Fresh Leads"

        if canonical:
            confidence = "KEYWORD"
        else:
            # If no keyword matched, do NOT silently mask as Fresh Leads.
            # Preserve raw status as title-cased or canonical label.
            canonical = str(raw_status).strip().title()
            confidence = "RAW"

        # Dynamically persist newly observed status mapping to database (safe nested block)
        try:
            with db.begin_nested():
                mapping = StatusMapping(source_status=cleaned, canonical_status=canonical, active=True)
                db.add(mapping)
                db.flush()
            self._cached_mappings[cleaned] = canonical
        except Exception:
            pass

        return canonical, confidence

    def normalize_status(self, raw_status: Optional[str], db: Session) -> str:
        """
        Normalize a raw TeleCRM status string to a canonical status.
        Uses database status_mappings table.
        """
        canonical, _ = self.normalize_status_with_confidence(raw_status, db)
        return canonical

def compute_event_hash(lead_id: str, prev_status: Optional[str], new_status: str, changed_at_iso: str, event_id: Optional[str] = None) -> str:
    """Compute deterministic SHA-256 hash for status history event deduplication."""
    content = f"{lead_id}|{prev_status or ''}|{new_status}|{changed_at_iso}|{event_id or ''}"
    return hashlib.sha256(content.encode("utf-8")).hexdigest()

status_service = StatusService()
