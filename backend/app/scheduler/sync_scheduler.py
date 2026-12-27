import asyncio
from datetime import datetime, timedelta
import logging
from typing import Optional
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger

from app.core.config import settings
from app.core.timezone import APP_TIMEZONE, format_ist
from app.services.telecrm_sync_service import telecrm_sync_service
from app.services.organic_sync_service import organic_sync_service
from app.services.lead_lifecycle_sync_service import lead_lifecycle_sync_service

logger = logging.getLogger("telecrm_analytics.scheduler")

scheduler: Optional[AsyncIOScheduler] = None


async def scheduled_sync_job():
    logger.info("SCHEDULED_SYNC_TRIGGERED | starting 6-hour sync cycle")
    try:
        await telecrm_sync_service.run_sync(full_historical=False, trigger_source="SCHEDULED")
    except Exception as e:
        logger.error(f"SCHEDULED_CAMPAIGN_SYNC_ERROR | error={str(e)}")

    try:
        await organic_sync_service.run_organic_sync(full_historical=False)
    except Exception as e:
        logger.error(f"SCHEDULED_ORGANIC_SYNC_ERROR | error={str(e)}")


async def scheduled_lifecycle_sync_job():
    """
    Bounded incremental lifecycle sync using TeleCRM modified_on watermark.
    Runs on a staggered schedule so it never collides with the main sync job.
    """
    logger.info("SCHEDULED_LIFECYCLE_SYNC_TRIGGERED | running incremental history sync")
    try:
        await lead_lifecycle_sync_service.run_lifecycle_sync(
            mode="INCREMENTAL",
            trigger_source="SCHEDULED",
            resume=True,
        )
    except Exception as e:
        logger.error(f"SCHEDULED_LIFECYCLE_SYNC_ERROR | error={str(e)}")


async def scheduled_imap_poll():
    """
    Poll IMAP inbox for incoming email replies.
    Runs in a thread-pool executor to avoid blocking the async event loop.
    A failure in this job does not affect any other scheduled job.
    """
    try:
        from app.services.imap_service import poll_imap_inbox_async
        await poll_imap_inbox_async()
    except Exception as e:
        logger.error(f"SCHEDULED_IMAP_POLL_ERROR | error={str(e)}")


def start_scheduler():
    global scheduler
    if scheduler is not None and scheduler.running:
        return

    scheduler = AsyncIOScheduler(timezone=APP_TIMEZONE)
    interval_hours = max(1, settings.SYNC_INTERVAL_HOURS)

    scheduler.add_job(
        scheduled_sync_job,
        trigger=IntervalTrigger(hours=interval_hours, timezone=APP_TIMEZONE),
        id="telecrm_sync_job",
        name=f"TeleCRM Sync every {interval_hours} hours",
        replace_existing=True,
        max_instances=1,
    )

    lc_interval_hours = max(1, getattr(settings, "LIFECYCLE_SYNC_INTERVAL_HOURS", 6))
    scheduler.add_job(
        scheduled_lifecycle_sync_job,
        trigger=IntervalTrigger(
            hours=lc_interval_hours,
            start_date=datetime.now(APP_TIMEZONE) + timedelta(minutes=15),
            timezone=APP_TIMEZONE,
        ),
        id="telecrm_lifecycle_incremental_job",
        name=f"TeleCRM Lifecycle Incremental Sync every {lc_interval_hours} hours",
        replace_existing=True,
        max_instances=1,
    )

    # IMAP polling — always schedule (no-ops if IMAP_HOST not configured)
    imap_interval = max(10, getattr(settings, "IMAP_POLL_INTERVAL_SECONDS", 30))
    scheduler.add_job(
        scheduled_imap_poll,
        trigger=IntervalTrigger(seconds=imap_interval, timezone=APP_TIMEZONE),
        id="imap_poll_job",
        name=f"IMAP Email Poll every {imap_interval}s",
        replace_existing=True,
        max_instances=1,  # prevent overlapping runs if poll is slow
    )
    logger.info("IMAP_POLL_SCHEDULED | interval=%ds", imap_interval)

    scheduler.start()
    logger.info(
        f"SYNC_SCHEDULER_STARTED | sync_interval={interval_hours}h | "
        f"imap_interval={imap_interval}s | timezone={settings.TIMEZONE}"
    )


def stop_scheduler():
    global scheduler
    if scheduler is not None and scheduler.running:
        scheduler.shutdown(wait=False)
        logger.info("SYNC_SCHEDULER_STOPPED")


def get_next_sync_time() -> Optional[str]:
    global scheduler
    if scheduler and scheduler.running:
        job = scheduler.get_job("telecrm_sync_job")
        if job and job.next_run_time:
            return format_ist(job.next_run_time)
    return None


def get_next_lifecycle_sync_time() -> Optional[str]:
    global scheduler
    if scheduler and scheduler.running:
        job = scheduler.get_job("telecrm_lifecycle_incremental_job")
        if job and job.next_run_time:
            return format_ist(job.next_run_time)
    return None
