from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.core.database import get_db
from app.core.timezone import get_ist_now, format_ist

router = APIRouter(tags=["Health"])

@router.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "TeleCRM Analytics Dashboard API",
        "time_ist": format_ist(get_ist_now())
    }

@router.get("/ready")
def readiness_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {
            "status": "ready",
            "database": "connected",
            "time_ist": format_ist(get_ist_now())
        }
    except Exception:
        return JSONResponse(
            status_code=503,
            content={
                "status": "unready",
                "database": "disconnected",
                "time_ist": format_ist(get_ist_now())
            },
        )
