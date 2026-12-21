import logging
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.timezone import APP_TIMEZONE, to_utc, get_utc_now
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.sync_run import SyncRun
from app.models.assignee import Assignee
from app.services.status_service import compute_event_hash


logger = logging.getLogger("telecrm_analytics.demo_seeder")

def make_ist_datetime(year: int, month: int, day: int, hour: int, minute: int) -> datetime:
    """Create a timezone-aware UTC datetime corresponding to the given IST time."""
    dt_ist = datetime(year, month, day, hour, minute, 0, tzinfo=APP_TIMEZONE)
    return dt_ist.astimezone(timezone.utc)

def seed_acceptance_scenario(db: Session) -> Campaign:
    """
    Seeds the EXACT scenario from Section 14, 45, 60:
    Disabled in production environment.
    """
    if settings.ENVIRONMENT.lower() == "production":
        raise PermissionError("Demo seeding is strictly forbidden in production mode")

    campaign_name = settings.TARGET_CAMPAIGN_NAME
    campaign = db.query(Campaign).filter(Campaign.name == campaign_name).first()
    if not campaign:
        campaign = Campaign(name=campaign_name, active=True)
        db.add(campaign)
        db.commit()
        db.refresh(campaign)

    # 1. Clean existing records for this campaign
    db.query(LeadStatusHistory).filter(LeadStatusHistory.campaign_id == campaign.id).delete()
    db.query(Lead).filter(Lead.campaign_id == campaign.id).delete()
    db.commit()

    # Sep 2 created_on: 09:00 IST
    sep2_created = make_ist_datetime(2026, 9, 2, 9, 0)
    
    leads_data = [
        ("DEMO-SEP02-001", "Aarav Sharma", "919811111111", "aarav@example.com", "Priya Consultant"),
        ("DEMO-SEP02-002", "Bhavya Patel", "919822222222", "bhavya@example.com", "Subramani Senior"),
        ("DEMO-SEP02-003", "Chirag Reddy", "919833333333", "chirag@example.com", "Priya Consultant"),
        ("DEMO-SEP02-004", "Divya Nair", "919844444444", "divya@example.com", "Kavitha Sales"),
        ("DEMO-SEP02-005", "Eshwar Kumar", "919855555555", "eshwar@example.com", "Kavitha Sales"),
    ]

    created_leads: dict[str, Lead] = {}

    for telecrm_id, name, phone, email, assignee in leads_data:
        assignee_obj = db.query(Assignee).filter(Assignee.telecrm_assignee_id == assignee).first()
        if not assignee_obj:
            assignee_obj = Assignee(
                telecrm_assignee_id=assignee,
                name=assignee,
                email=None,
                active=True,
                raw_data={"source": "Demo Seeder"}
            )
            db.add(assignee_obj)
            db.flush()

        lead = Lead(
            telecrm_lead_id=telecrm_id,
            campaign_id=campaign.id,
            created_on=sep2_created,
            name=name,
            phone=phone,
            email=email,
            assignee=assignee,
            assignee_id=assignee_obj.id,
            telecrm_assignee_id=assignee_obj.telecrm_assignee_id,
            assignee_name=assignee_obj.name,
            assignee_raw_data={"name": assignee},
            current_status="Fresh Leads",
            telecrm_current_status_raw="Fresh Leads",
            data_origin="DEMO",
            current_status_changed_at=sep2_created,
            raw_data={"campaign": campaign_name, "source": "Demo Seeder"},
            last_synced_at=get_utc_now(),
        )
        db.add(lead)
        db.flush()
        created_leads[telecrm_id] = lead


        # Explicit initial state for each lead
        initial_hash = compute_event_hash(
            lead_id=telecrm_id,
            prev_status=None,
            new_status="Fresh Leads",
            changed_at_iso=sep2_created.isoformat()
        )
        history_init = LeadStatusHistory(
            lead_id=lead.id,
            campaign_id=campaign.id,
            previous_status=None,
            new_status="Fresh Leads",
            status_changed_at=sep2_created,
            source="initial_state",
            history_confidence="HIGH",
            raw_event={"initial": True},
            event_hash=initial_hash
        )
        db.add(history_init)

    # 2. Sep 4 transitions:
    # Lead 1 -> Presentation Done at 14:00 IST
    sep4_1400 = make_ist_datetime(2026, 9, 4, 14, 0)
    lead1 = created_leads["DEMO-SEP02-001"]
    lead1.current_status = "Presentation Done"
    lead1.current_status_changed_at = sep4_1400
    h1 = LeadStatusHistory(
        lead_id=lead1.id,
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Presentation Done",
        status_changed_at=sep4_1400,
        source="telecrm_sync",
        history_confidence="HIGH",
        event_hash=compute_event_hash(lead1.telecrm_lead_id, "Fresh Leads", "Presentation Done", sep4_1400.isoformat())
    )
    db.add(h1)

    # Lead 2 -> Presentation Done at 15:30 IST
    sep4_1530 = make_ist_datetime(2026, 9, 4, 15, 30)
    lead2 = created_leads["DEMO-SEP02-002"]
    lead2.current_status = "Presentation Done"
    lead2.current_status_changed_at = sep4_1530
    h2 = LeadStatusHistory(
        lead_id=lead2.id,
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Presentation Done",
        status_changed_at=sep4_1530,
        source="telecrm_sync",
        history_confidence="HIGH",
        event_hash=compute_event_hash(lead2.telecrm_lead_id, "Fresh Leads", "Presentation Done", sep4_1530.isoformat())
    )
    db.add(h2)

    # Lead 3 -> Call Not Picked at 11:00 IST
    sep4_1100 = make_ist_datetime(2026, 9, 4, 11, 0)
    lead3 = created_leads["DEMO-SEP02-003"]
    lead3.current_status = "Call Not Picked"
    lead3.current_status_changed_at = sep4_1100
    h3 = LeadStatusHistory(
        lead_id=lead3.id,
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Call Not Picked",
        status_changed_at=sep4_1100,
        source="telecrm_sync",
        history_confidence="HIGH",
        event_hash=compute_event_hash(lead3.telecrm_lead_id, "Fresh Leads", "Call Not Picked", sep4_1100.isoformat())
    )
    db.add(h3)

    # 3. Sep 6 transition:
    # Lead 4 -> Presentation Scheduled at 10:30 IST
    sep6_1030 = make_ist_datetime(2026, 9, 6, 10, 30)
    lead4 = created_leads["DEMO-SEP02-004"]
    lead4.current_status = "Presentation Scheduled"
    lead4.current_status_changed_at = sep6_1030
    h4 = LeadStatusHistory(
        lead_id=lead4.id,
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Presentation Scheduled",
        status_changed_at=sep6_1030,
        source="telecrm_sync",
        history_confidence="HIGH",
        event_hash=compute_event_hash(lead4.telecrm_lead_id, "Fresh Leads", "Presentation Scheduled", sep6_1030.isoformat())
    )
    db.add(h4)

    # 4. Generate remaining 133 realistic leads (DEMO-SEP-006 to DEMO-SEP-138)
    first_names = [
        "Aadhav", "Aakash", "Aditi", "Ananya", "Anirudh", "Arun", "Deepak", "Ganesh",
        "Gayathri", "Harini", "Karthik", "Keerthi", "Lavanya", "Meenakshi", "Muthu",
        "Naveen", "Nithya", "Prabhu", "Pooja", "Raghav", "Rahul", "Rajesh", "Ramya",
        "Rithika", "Rohit", "Sai", "Sanjay", "Santhosh", "Saranya", "Shankar", "Sindhu",
        "Siva", "Sneha", "Sowmya", "Sridhar", "Subash", "Suresh", "Surya", "Swathi",
        "Varun", "Vignesh", "Vijay", "Vinoth", "Yogesh"
    ]
    last_names = [
        "Kumar", "Rajan", "Sundaram", "Natarajan", "Pillai", "Iyer", "Reddy", "Murugan",
        "Subramanian", "Balaji", "Krishnan", "Venkatesh", "Mani", "Selvam", "Chandran",
        "Prasad", "Ganesan", "Moorthy", "Naidu", "Menon"
    ]
    assignees = ["Priya Consultant", "Subramani Senior", "Kavitha Sales", "Shanmugam Analyst"]

    # Target transitions sequence for rich funnel realism
    pipeline_patterns = [
        [],  # Remains Fresh Leads
        ["Presentation Scheduled"],
        ["Presentation Scheduled", "Presentation Done"],
        ["Presentation Scheduled", "Presentation Done", "Fee Pending"],
        ["Call Not Picked"],
        ["Call Not Picked", "Call Back Later"],
        ["Call Back Later", "Presentation Scheduled", "Presentation Done"],
        ["Not Interested"],
        ["Future Prospect"],
    ]

    for idx in range(6, 139):
        fn = first_names[idx % len(first_names)]
        ln = last_names[(idx * 3) % len(last_names)]
        name = f"{fn} {ln}"
        phone = f"9198{idx:08d}"
        email = f"{fn.lower()}.{ln.lower()}{idx}@example.com"
        assignee = assignees[idx % len(assignees)]
        telecrm_id = f"DEMO-SEP-{idx:03d}"

        # Created between Sep 2 and Sep 12
        created_day = 2 + (idx % 11)  # 2 to 12
        created_dt = make_ist_datetime(2026, 9, created_day, 9 + (idx % 9), (idx * 11) % 60)

        pattern = pipeline_patterns[idx % len(pipeline_patterns)]
        transitions_to_add = []
        current_step_dt = created_dt

        for step_idx, step_status in enumerate(pattern):
            step_day = min(13, created_day + step_idx + 1)
            step_dt = make_ist_datetime(2026, 9, step_day, 10 + ((idx + step_idx) % 8), ((idx + 1) * 13) % 60)
            if step_dt > created_dt:
                transitions_to_add.append((step_dt, step_status))

        final_status = pattern[-1] if pattern else "Fresh Leads"
        final_status_changed_at = transitions_to_add[-1][0] if transitions_to_add else created_dt

        lead = Lead(
            telecrm_lead_id=telecrm_id,
            campaign_id=campaign.id,
            created_on=created_dt,
            name=name,
            phone=phone,
            email=email,
            assignee=assignee,
            current_status=final_status,
            telecrm_current_status_raw="Demo Lead",
            data_origin="DEMO",
            current_status_changed_at=final_status_changed_at,
            raw_data={"campaign": campaign_name, "source": "Demo Seeder"},
            last_synced_at=get_utc_now(),
        )
        db.add(lead)
        db.flush()

        # Initial Fresh Leads status history
        init_h = LeadStatusHistory(
            lead_id=lead.id,
            campaign_id=campaign.id,
            previous_status=None,
            new_status="Fresh Leads",
            status_changed_at=created_dt,
            source="initial_state",
            history_confidence="HIGH",
            raw_event={"initial": True, "created_on": created_dt.isoformat()},
            event_hash=compute_event_hash(telecrm_id, None, "Fresh Leads", created_dt.isoformat())
        )
        db.add(init_h)

        prev_st = "Fresh Leads"
        for tr_dt, new_st in transitions_to_add:
            th = LeadStatusHistory(
                lead_id=lead.id,
                campaign_id=campaign.id,
                previous_status=prev_st,
                new_status=new_st,
                status_changed_at=tr_dt,
                source="telecrm_sync",
                history_confidence="HIGH",
                raw_event={"transition": f"{prev_st} -> {new_st}"},
                event_hash=compute_event_hash(telecrm_id, prev_st, new_st, tr_dt.isoformat())
            )
            db.add(th)
            prev_st = new_st

    # Record a demo sync run reflecting the test seed
    now_ts = get_utc_now()
    sync_run = SyncRun(
        started_at=now_ts - timedelta(minutes=1),
        completed_at=now_ts,
        status="COMPLETE",
        records_fetched=138,
        records_inserted=138,
        records_updated=0,
        history_records_inserted=db.query(LeadStatusHistory).filter(LeadStatusHistory.campaign_id == campaign.id).count(),
        expected_records=138,
        telecrm_total_count=0,
        missing_records=0,
        duplicate_records=0,
        sync_status_detail="DEMO SEED: 138 test leads seeded",
        error_count=0
    )
    db.add(sync_run)
    db.commit()

    logger.info(f"DEMO_SEED_COMPLETED | campaign={campaign.name} | leads_count=138")
    return campaign
