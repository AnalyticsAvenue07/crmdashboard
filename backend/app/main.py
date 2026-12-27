from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.logging import setup_logging
from app.core.database import SessionLocal
from app.services.status_service import status_service
from app.services.demo_seeder import seed_acceptance_scenario
from app.scheduler.sync_scheduler import start_scheduler, stop_scheduler

from app.api.routes_health import router as health_router
from app.api.routes_auth import router as auth_router
from app.api.routes_admin_users import router as admin_users_router
from app.api.routes_campaign import router as campaign_router
from app.api.routes_sync import router as sync_router
from app.api.routes_dashboard import router as dashboard_router
from app.api.routes_leads import router as leads_router
from app.api.routes_lead_summary import router as lead_summary_router
from app.api.routes_analytics import router as analytics_router
from app.api.routes_reconciliation import router as reconciliation_router
from app.api.routes_organic import router as organic_router
from app.api.routes_export import router as export_router
from app.api.routes_communicate import router as communicate_router
from app.api.routes_inbound import router as inbound_router
from app.models.lead import Lead

from app.models.campaign import Campaign

setup_logging()
logger = logging.getLogger("telecrm_analytics")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("APP_STARTUP | initializing TeleCRM Analytics Backend")
    db = SessionLocal()
    try:
        status_service.init_cache(db)
        
        # Check if campaign and leads exist, if not and demo enabled, seed acceptance fixture
        campaign = db.query(Campaign).filter(Campaign.name == settings.TARGET_CAMPAIGN_NAME).first()
        lead_count = db.query(Lead).filter(Lead.campaign_id == campaign.id).count() if campaign else 0
        
        if lead_count == 0 and settings.ENABLE_DEMO_SEED:
            logger.info("SEEDING_DEFAULT_FIXTURE | Initializing acceptance scenario data")
            seed_acceptance_scenario(db)
    except Exception as e:
        logger.error(f"STARTUP_INIT_ERROR | error={str(e)}")
    finally:
        db.close()

    # Start 6-hour scheduler
    start_scheduler()

    yield

    # Shutdown
    logger.info("APP_SHUTDOWN | stopping scheduler")
    stop_scheduler()

app = FastAPI(
    title="TeleCRM Campaign Intelligence & Analytics API",
    version="1.0.0",
    description=(
        "Production-grade TeleCRM campaign intelligence and created-on cohort analytics engine. "
        "Strictly enforces campaign isolation, created-on cohort grouping, and full mathematical auditability."
    ),
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS Configuration — never combine wildcard "*" with allow_credentials=True
origins = settings.get_cors_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins else ["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-CSRF-Token", "X-Inbound-Secret", "Accept"],
)

# Register Routers
app.include_router(health_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(admin_users_router, prefix="/api")
app.include_router(campaign_router, prefix="/api")
app.include_router(sync_router, prefix="/api")
app.include_router(dashboard_router, prefix="/api")
app.include_router(leads_router, prefix="/api")
app.include_router(lead_summary_router, prefix="/api")
app.include_router(analytics_router, prefix="/api")
app.include_router(reconciliation_router, prefix="/api")
app.include_router(organic_router, prefix="/api")
app.include_router(export_router, prefix="/api")
app.include_router(communicate_router, prefix="/api")
app.include_router(inbound_router, prefix="/api")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
