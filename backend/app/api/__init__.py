from app.api.routes_health import router as health_router
from app.api.routes_auth import router as auth_router
from app.api.routes_admin_users import router as admin_users_router
from app.api.routes_campaign import router as campaign_router
from app.api.routes_sync import router as sync_router
from app.api.routes_dashboard import router as dashboard_router
from app.api.routes_leads import router as leads_router
from app.api.routes_analytics import router as analytics_router
from app.api.routes_reconciliation import router as reconciliation_router

__all__ = [
    "health_router",
    "auth_router",
    "admin_users_router",
    "campaign_router",
    "sync_router",
    "dashboard_router",
    "leads_router",
    "analytics_router",
    "reconciliation_router",
]
