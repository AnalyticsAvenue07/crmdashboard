"""
Production readiness and security regression tests.
"""
from unittest.mock import patch
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import get_db
from app.main import app


def test_health_returns_200():
    with TestClient(app) as client:
        res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"


def test_ready_returns_200_when_db_ok(db_session):
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        with TestClient(app) as client:
            res = client.get("/api/ready")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ready"
        assert body["database"] == "connected"
    finally:
        app.dependency_overrides.clear()


def test_ready_returns_503_when_db_unavailable():
    class FailingDB:
        def execute(self, *args, **kwargs):
            raise RuntimeError("sensitive internal connection string")

    app.dependency_overrides[get_db] = lambda: FailingDB()
    try:
        with TestClient(app) as client:
            res = client.get("/api/ready")
        assert res.status_code == 503
        body = res.json()
        assert body["status"] == "unready"
        assert body["database"] == "disconnected"
        assert "sensitive" not in str(body)
    finally:
        app.dependency_overrides.clear()


def test_inbound_webhook_requires_secret_configured(db_session):
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        with patch.object(settings, "INBOUND_WEBHOOK_SECRET", ""):
            with TestClient(app) as client:
                res = client.post(
                    "/api/communicate/inbound/whatsapp",
                    json={"messageId": "m1"},
                )
        assert res.status_code == 503
    finally:
        app.dependency_overrides.clear()


def test_inbound_webhook_rejects_wrong_secret(db_session):
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        with patch.object(settings, "INBOUND_WEBHOOK_SECRET", "super-secret"):
            with TestClient(app) as client:
                res = client.post(
                    "/api/communicate/inbound/whatsapp",
                    json={"messageId": "m1"},
                    headers={"X-Inbound-Secret": "wrong-secret"},
                )
        assert res.status_code == 401
    finally:
        app.dependency_overrides.clear()
