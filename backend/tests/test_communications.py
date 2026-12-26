"""
Tests for the communication (email + WhatsApp) endpoints and services.
All SMTP and WhatsApp bridge calls are mocked — no real messages are sent.
"""
from datetime import datetime, timezone
import uuid
from unittest.mock import MagicMock, patch
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient

from app.core.database import Base, get_db
from app.core.deps import require_approved_user
from app.models.user import AccountStatus, User, UserRole
from app.main import app
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.communication_log import CommunicationLog
from app.services.status_service import status_service
from app.services.communication_service import (
    build_lead_context,
    resolve_placeholders,
    send_lead_email,
    send_lead_whatsapp,
    get_communication_history,
)
from app.services.whatsapp_service import normalize_phone

# ─────────────────────────────────────────────────────────────────────────────
# Test DB setup
# ─────────────────────────────────────────────────────────────────────────────

TEST_DB_URL = "sqlite:///:memory:"


@pytest.fixture(scope="function")
def db_session():
    engine = create_engine(
        TEST_DB_URL,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = Session()
    status_service.init_cache(session)
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture(scope="function")
def client(db_session):
    """FastAPI test client with overridden DB dependency."""
    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    test_user = User(
        id=999,
        full_name="Test Admin",
        email="testadmin@example.com",
        password_hash="x",
        role=UserRole.ADMIN.value,
        account_status=AccountStatus.ACTIVE.value,
        must_change_password=False,
    )
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[require_approved_user] = lambda: test_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def campaign(db_session):
    c = Campaign(
        name="Test Campaign",
        telecrm_campaign_id="test_camp_001",
        active=True,
    )
    db_session.add(c)
    db_session.commit()
    db_session.refresh(c)
    return c


@pytest.fixture()
def lead_with_email(db_session, campaign):
    lead = Lead(
        telecrm_lead_id="lead_email_001",
        campaign_id=campaign.id,
        created_on=datetime(2026, 9, 1, 10, 0, tzinfo=timezone.utc),
        name="Priya Sharma",
        phone="+919876543210",
        email="priya@example.com",
        assignee="Rahul",
        assignee_name="Rahul Kumar",
        current_status="Fresh Leads",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(lead)
    db_session.commit()
    db_session.refresh(lead)
    return lead


@pytest.fixture()
def lead_no_email(db_session, campaign):
    lead = Lead(
        telecrm_lead_id="lead_no_email_001",
        campaign_id=campaign.id,
        created_on=datetime(2026, 9, 2, 10, 0, tzinfo=timezone.utc),
        name="Vikram Singh",
        phone="+919988776655",
        email="",
        assignee="Rahul",
        assignee_name="Rahul Kumar",
        current_status="Fresh Leads",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(lead)
    db_session.commit()
    db_session.refresh(lead)
    return lead


@pytest.fixture()
def lead_no_phone(db_session, campaign):
    lead = Lead(
        telecrm_lead_id="lead_no_phone_001",
        campaign_id=campaign.id,
        created_on=datetime(2026, 9, 3, 10, 0, tzinfo=timezone.utc),
        name="Anita Roy",
        phone="",
        email="anita@example.com",
        assignee="Meera",
        assignee_name="Meera Nair",
        current_status="Call Back Later",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(lead)
    db_session.commit()
    db_session.refresh(lead)
    return lead


def _ikey() -> str:
    """Generate a unique idempotency key per test."""
    return str(uuid.uuid4())


# ─────────────────────────────────────────────────────────────────────────────
# 1. Phone normalization
# ─────────────────────────────────────────────────────────────────────────────

class TestPhoneNormalization:
    @pytest.mark.parametrize(
        "raw,expected",
        [
            ("7200133262", "+917200133262"),
            ("917200133262", "+917200133262"),
            ("+917200133262", "+917200133262"),
            ("00917200133262", "+917200133262"),
            ("91 72001-33262", "+917200133262"),
            ("6543219876", "+916543219876"),
            ("8123456789", "+918123456789"),
            ("916543219876", "+916543219876"),
            ("918123456789", "+918123456789"),
            ("919876543210", "+919876543210"),
        ],
    )
    def test_valid_indian_formats(self, raw, expected):
        phone, err = normalize_phone(raw)
        assert err is None
        assert phone == expected

    def test_e164_passthrough(self):
        phone, err = normalize_phone("+919876543210")
        assert err is None
        assert phone == "+919876543210"

    def test_ten_digit_indian_inferred(self):
        phone, err = normalize_phone("9876543210")
        assert err is None
        assert phone == "+919876543210"

    def test_double_zero_prefix(self):
        phone, err = normalize_phone("00919876543210")
        assert err is None
        assert phone == "+919876543210"

    @pytest.mark.parametrize(
        "raw,expected",
        [
            ("+12025550123", "+12025550123"),
            ("+447911123456", "+447911123456"),
            ("00447911123456", "+447911123456"),
            ("0012025550123", "+12025550123"),
        ],
    )
    def test_international_formats_preserved(self, raw, expected):
        phone, err = normalize_phone(raw)
        assert err is None
        assert phone == expected

    @pytest.mark.parametrize(
        "raw",
        [
            "5200133262",
            "0200133262",
            "1234567890",
            "4987654321",
        ],
    )
    def test_invalid_ten_digit_numbers_rejected(self, raw):
        phone, err = normalize_phone(raw)
        assert phone is None
        assert err is not None

    @pytest.mark.parametrize(
        "raw",
        [
            "927200133262",   # non-91 country code without +
            "447911123456",   # UK without +
            "12025550123",    # US without +
            "8613800138000",  # China without +
            "915200133262",   # 91 + invalid Indian mobile starting digit (5)
            "910200133262",   # 91 + invalid Indian mobile starting digit (0)
            "911234567890",   # 91 + invalid Indian mobile starting digit (1)
            "914987654321",   # 91 + invalid Indian mobile starting digit (4)
        ],
    )
    def test_invalid_country_codes_and_twelve_digit_numbers_rejected(self, raw):
        phone, err = normalize_phone(raw)
        assert phone is None
        assert err is not None

    @pytest.mark.parametrize(
        "raw",
        [
            "12345",
            "720013326",          # 9 digits
            "91720013326",        # 11 digits starting with 91
            "72001332620",        # 11 digits
            "9172001332620",      # 13 digits starting with 91
            "+123456",            # 6 digits after + (too short)
            "+9172001332620000",  # 16 digits after + (too long)
            "00123456",           # 6 digits after 00 (too short)
            "009172001332620000", # 16 digits after 00 (too long)
        ],
    )
    def test_invalid_lengths_rejected(self, raw):
        phone, err = normalize_phone(raw)
        assert phone is None
        assert err is not None

    def test_ambiguous_short_number_fails(self):
        phone, err = normalize_phone("12345")
        assert phone is None
        assert err is not None

    def test_empty_phone_fails(self):
        phone, err = normalize_phone("")
        assert phone is None
        assert "missing" in (err or "").lower()

    def test_spaces_and_dashes_stripped(self):
        phone, err = normalize_phone("+91 98765-43210")
        assert err is None
        assert phone == "+919876543210"


# ─────────────────────────────────────────────────────────────────────────────
# 2. Placeholder resolution
# ─────────────────────────────────────────────────────────────────────────────

class TestPlaceholderResolution:
    def test_all_placeholders_resolved(self):
        context = {
            "name": "Priya",
            "email": "priya@example.com",
            "phone": "+919876543210",
            "status": "Fresh Leads",
            "assignee": "Rahul",
        }
        text = "Hi {{name}}, your status is {{status}} and assignee is {{assignee}}."
        resolved, unresolved = resolve_placeholders(text, context)
        assert "Priya" in resolved
        assert "Fresh Leads" in resolved
        assert "Rahul" in resolved
        assert unresolved == []

    def test_missing_value_placeholder(self):
        context = {"name": "", "email": "e@e.com", "phone": "p", "status": "s", "assignee": ""}
        text = "Hi {{name}}, assigned to {{assignee}}."
        resolved, unresolved = resolve_placeholders(text, context)
        assert "[NAME_UNAVAILABLE]" in resolved
        assert "[ASSIGNEE_UNAVAILABLE]" in resolved
        assert "name" in unresolved

    def test_unsupported_placeholder(self):
        context = {"name": "A", "email": "e", "phone": "p", "status": "s", "assignee": "a"}
        text = "Value: {{secret_field}}"
        resolved, unresolved = resolve_placeholders(text, context)
        assert "[UNKNOWN:secret_field]" in resolved
        assert "secret_field" in unresolved

    def test_no_placeholders(self):
        context = {"name": "A", "email": "e", "phone": "p", "status": "s", "assignee": "a"}
        text = "Plain message with no placeholders."
        resolved, unresolved = resolve_placeholders(text, context)
        assert resolved == text
        assert unresolved == []

    def test_lead_context_from_model(self, lead_with_email):
        ctx = build_lead_context(lead_with_email)
        assert ctx["name"] == "Priya Sharma"
        assert ctx["email"] == "priya@example.com"
        assert ctx["phone"] == "+919876543210"
        assert ctx["status"] == "Fresh Leads"
        assert ctx["assignee"] == "Rahul Kumar"


# ─────────────────────────────────────────────────────────────────────────────
# 3. Email service — unit (SMTP mocked)
# ─────────────────────────────────────────────────────────────────────────────

class TestEmailService:

    @patch("app.services.email_service.smtplib.SMTP")
    @patch("app.services.email_service.settings")
    def test_send_email_success(self, mock_settings, mock_smtp, db_session, lead_with_email):
        mock_settings.SMTP_HOST = "smtp.test.com"
        mock_settings.SMTP_PORT = 587
        mock_settings.SMTP_USERNAME = "user@test.com"
        mock_settings.SMTP_PASSWORD = "secret"
        mock_settings.SMTP_TLS = True
        mock_settings.SMTP_FROM_EMAIL = "from@test.com"
        mock_settings.SMTP_FROM_NAME = "Test"

        smtp_instance = MagicMock()
        smtp_instance.sendmail.return_value = {}
        mock_smtp.return_value.__enter__ = MagicMock(return_value=smtp_instance)
        mock_smtp.return_value.__exit__ = MagicMock(return_value=False)

        success, log, msg = send_lead_email(
            db=db_session,
            lead=lead_with_email,
            subject="Hello {{name}}",
            body="Your status is {{status}}.",
            idempotency_key=_ikey(),
        )

        assert success is True
        assert log is not None
        assert log.status == "SENT"
        assert log.recipient == "priya@example.com"
        assert "Priya Sharma" in log.subject

    @patch("app.services.email_service.settings")
    def test_missing_email_address(self, mock_settings, db_session, lead_no_email):
        mock_settings.SMTP_HOST = "smtp.test.com"
        mock_settings.SMTP_PASSWORD = "secret"
        mock_settings.SMTP_USERNAME = "u"
        mock_settings.SMTP_FROM_EMAIL = "from@test.com"

        success, log, msg = send_lead_email(
            db=db_session,
            lead=lead_no_email,
            subject="Test",
            body="Test body",
            idempotency_key=_ikey(),
        )

        assert success is False
        assert log is None
        assert "email address" in msg.lower()

    @patch("app.services.email_service.settings")
    def test_smtp_not_configured(self, mock_settings, db_session, lead_with_email):
        mock_settings.SMTP_HOST = ""
        mock_settings.SMTP_USERNAME = ""
        mock_settings.SMTP_PASSWORD = ""
        mock_settings.SMTP_FROM_EMAIL = ""

        success, log, msg = send_lead_email(
            db=db_session,
            lead=lead_with_email,
            subject="Test",
            body="Test body",
            idempotency_key=_ikey(),
        )

        assert success is False
        assert log is not None   # log is created PENDING then FAILED
        assert "SMTP_HOST" in msg or "not configured" in msg.lower()

    @patch("app.services.email_service.smtplib.SMTP")
    @patch("app.services.email_service.settings")
    def test_smtp_auth_failure(self, mock_settings, mock_smtp, db_session, lead_with_email):
        import smtplib
        mock_settings.SMTP_HOST = "smtp.test.com"
        mock_settings.SMTP_PORT = 587
        mock_settings.SMTP_USERNAME = "bad"
        mock_settings.SMTP_PASSWORD = "wrong"
        mock_settings.SMTP_TLS = True
        mock_settings.SMTP_FROM_EMAIL = "f@f.com"
        mock_settings.SMTP_FROM_NAME = "T"

        mock_smtp.return_value.__enter__ = MagicMock(
            side_effect=smtplib.SMTPAuthenticationError(535, b"Auth failed")
        )

        success, log, msg = send_lead_email(
            db=db_session,
            lead=lead_with_email,
            subject="Test",
            body="Test body",
            idempotency_key=_ikey(),
        )

        assert success is False
        assert "authentication" in msg.lower()
        assert "secret" not in msg  # credentials not leaked

    @patch("app.services.email_service.smtplib.SMTP")
    @patch("app.services.email_service.settings")
    def test_smtp_timeout(self, mock_settings, mock_smtp, db_session, lead_with_email):
        mock_settings.SMTP_HOST = "smtp.test.com"
        mock_settings.SMTP_PORT = 587
        mock_settings.SMTP_USERNAME = "u"
        mock_settings.SMTP_PASSWORD = "p"
        mock_settings.SMTP_TLS = True
        mock_settings.SMTP_FROM_EMAIL = "f@f.com"
        mock_settings.SMTP_FROM_NAME = "T"

        mock_smtp.return_value.__enter__ = MagicMock(side_effect=TimeoutError)

        success, log, msg = send_lead_email(
            db=db_session,
            lead=lead_with_email,
            subject="Test",
            body="Test",
            idempotency_key=_ikey(),
        )

        assert success is False
        assert "timeout" in msg.lower() or "timed out" in msg.lower()

    @patch("app.services.email_service.smtplib.SMTP")
    @patch("app.services.email_service.settings")
    def test_duplicate_submission_prevention(self, mock_settings, mock_smtp, db_session, lead_with_email):
        mock_settings.SMTP_HOST = "smtp.test.com"
        mock_settings.SMTP_PORT = 587
        mock_settings.SMTP_USERNAME = "u"
        mock_settings.SMTP_PASSWORD = "p"
        mock_settings.SMTP_TLS = True
        mock_settings.SMTP_FROM_EMAIL = "f@f.com"
        mock_settings.SMTP_FROM_NAME = "T"

        smtp_instance = MagicMock()
        smtp_instance.sendmail.return_value = {}
        mock_smtp.return_value.__enter__ = MagicMock(return_value=smtp_instance)
        mock_smtp.return_value.__exit__ = MagicMock(return_value=False)

        key = _ikey()
        success1, log1, _ = send_lead_email(
            db=db_session, lead=lead_with_email,
            subject="Sub", body="Body", idempotency_key=key,
        )
        # Second call with same key — should not send again
        success2, log2, msg2 = send_lead_email(
            db=db_session, lead=lead_with_email,
            subject="Sub", body="Body", idempotency_key=key,
        )

        assert log1.id == log2.id
        assert smtp_instance.sendmail.call_count == 1   # only sent once


# ─────────────────────────────────────────────────────────────────────────────
# 4. WhatsApp service — unit (bridge mocked)
# ─────────────────────────────────────────────────────────────────────────────

class TestWhatsAppService:

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_send_whatsapp_success(self, mock_settings, mock_client, db_session, lead_with_email):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://bridge.test"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = "test_key"
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "phone"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"id": "wa_msg_123"}

        client_instance = MagicMock()
        client_instance.post.return_value = mock_resp
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        success, log, msg = send_lead_whatsapp(
            db=db_session,
            lead=lead_with_email,
            body="Hi {{name}}, your status is {{status}}.",
            idempotency_key=_ikey(),
        )

        assert success is True
        assert log.status == "SENT"
        assert log.provider_message_id == "wa_msg_123"

    @patch("app.services.whatsapp_service.settings")
    def test_missing_phone_number(self, mock_settings, db_session, lead_no_phone):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://bridge.test"

        success, log, msg = send_lead_whatsapp(
            db=db_session, lead=lead_no_phone,
            body="Test", idempotency_key=_ikey(),
        )

        assert success is False
        assert log is None
        assert "phone" in msg.lower()

    @patch("app.services.whatsapp_service.settings")
    def test_bridge_not_configured(self, mock_settings, db_session, lead_with_email):
        mock_settings.WHATSAPP_BRIDGE_URL = ""
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "phone"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        success, log, msg = send_lead_whatsapp(
            db=db_session, lead=lead_with_email,
            body="Test", idempotency_key=_ikey(),
        )

        assert success is False
        assert "WHATSAPP_BRIDGE_URL" in msg or "not configured" in msg.lower()

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_bridge_unavailable(self, mock_settings, mock_client, db_session, lead_with_email):
        import httpx
        mock_settings.WHATSAPP_BRIDGE_URL = "http://bridge.test"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "phone"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        client_instance = MagicMock()
        client_instance.post.side_effect = httpx.ConnectError("Connection refused")
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        success, log, msg = send_lead_whatsapp(
            db=db_session, lead=lead_with_email,
            body="Test", idempotency_key=_ikey(),
        )

        assert success is False
        assert log is not None
        assert log.status == "FAILED"
        assert "bridge" in msg.lower() or "connect" in msg.lower()

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_bridge_timeout_returns_unknown(self, mock_settings, mock_client, db_session, lead_with_email):
        import httpx
        mock_settings.WHATSAPP_BRIDGE_URL = "http://bridge.test"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "phone"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        client_instance = MagicMock()
        client_instance.post.side_effect = httpx.TimeoutException("Timed out")
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        success, log, msg = send_lead_whatsapp(
            db=db_session, lead=lead_with_email,
            body="Test", idempotency_key=_ikey(),
        )

        assert success is False
        assert log is not None
        assert log.status == "UNKNOWN"   # timeout → uncertain, not FAILED
        assert "retry" in msg.lower() or "uncertain" in msg.lower() or "timed out" in msg.lower()

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_bridge_rejection_400(self, mock_settings, mock_client, db_session, lead_with_email):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://bridge.test"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "phone"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        mock_resp = MagicMock()
        mock_resp.status_code = 400
        mock_resp.json.return_value = {"error": "Invalid phone number"}

        client_instance = MagicMock()
        client_instance.post.return_value = mock_resp
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        success, log, msg = send_lead_whatsapp(
            db=db_session, lead=lead_with_email,
            body="Test", idempotency_key=_ikey(),
        )

        assert success is False
        assert log.status == "FAILED"

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_duplicate_whatsapp_prevention(self, mock_settings, mock_client, db_session, lead_with_email):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://bridge.test"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "phone"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"id": "wa_msg_456"}

        client_instance = MagicMock()
        client_instance.post.return_value = mock_resp
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        key = _ikey()
        success1, log1, _ = send_lead_whatsapp(
            db=db_session, lead=lead_with_email, body="Test", idempotency_key=key
        )
        success2, log2, _ = send_lead_whatsapp(
            db=db_session, lead=lead_with_email, body="Test", idempotency_key=key
        )

        assert log1.id == log2.id
        assert client_instance.post.call_count == 1

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_send_whatsapp_baileys_response_and_endpoint_normalization(
        self, mock_settings, mock_client, db_session, lead_with_email
    ):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://whatsapp-bridge:3001/"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "send"  # missing leading slash
        mock_settings.WHATSAPP_BRIDGE_API_KEY = "secret"
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "to"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"success": True, "messageId": "BAE5123456"}

        client_instance = MagicMock()
        client_instance.post.return_value = mock_resp
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        success, log, _ = send_lead_whatsapp(
            db=db_session,
            lead=lead_with_email,
            body="Hello {{name}}",
            idempotency_key=_ikey(),
        )

        assert success is True
        assert log.status == "SENT"
        assert log.provider_message_id == "BAE5123456"
        called_url = client_instance.post.call_args.args[0]
        assert called_url == "http://whatsapp-bridge:3001/send"
        called_json = client_instance.post.call_args.kwargs["json"]
        assert called_json["to"] == lead_with_email.phone

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_connect_error_logs_sanitized_target(self, mock_settings, mock_client, db_session, lead_with_email, caplog):
        import httpx
        import logging
        mock_settings.WHATSAPP_BRIDGE_URL = "http://user:supersecret@whatsapp-bridge:3001?token=abc"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = "my_api_key"
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "to"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        client_instance = MagicMock()
        client_instance.post.side_effect = httpx.ConnectError("Connection refused")
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        with caplog.at_level(logging.ERROR, logger="telecrm_analytics.whatsapp_service"):
            success, log, msg = send_lead_whatsapp(
                db=db_session, lead=lead_with_email, body="Test", idempotency_key=_ikey()
            )

        assert success is False
        assert log.status == "FAILED"
        assert "WHATSAPP_CONNECT_ERROR" in caplog.text
        assert "whatsapp-bridge:3001/send" in caplog.text
        assert "Connection refused" in caplog.text
        assert "supersecret" not in caplog.text
        assert "token=abc" not in caplog.text
        assert "my_api_key" not in caplog.text

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_bridge_error_503_and_401(self, mock_settings, mock_client, db_session, lead_with_email):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://whatsapp-bridge:3001"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = "wrong"
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "to"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        client_instance = MagicMock()
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        resp_401 = MagicMock()
        resp_401.status_code = 401
        client_instance.post.return_value = resp_401
        ok1, log1, msg1 = send_lead_whatsapp(db_session, lead_with_email, "Test 401", _ikey())
        assert ok1 is False
        assert log1.status == "FAILED"
        assert "auth" in msg1.lower()

        resp_503 = MagicMock()
        resp_503.status_code = 503
        resp_503.json.return_value = {"success": False, "error": "WhatsApp is not connected."}
        client_instance.post.return_value = resp_503
        ok2, log2, msg2 = send_lead_whatsapp(db_session, lead_with_email, "Test 503", _ikey())
        assert ok2 is False
        assert log2.status == "FAILED"
        assert "not connected" in msg2.lower()

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_duplicate_failed_returns_409_and_explicit_retry_succeeds(
        self, mock_settings, mock_client, client, db_session, lead_with_email
    ):
        import httpx
        mock_settings.WHATSAPP_BRIDGE_URL = "http://whatsapp-bridge:3001"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "to"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        client_instance = MagicMock()
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        # 1. Initial attempt fails with ConnectError
        client_instance.post.side_effect = httpx.ConnectError("Connection refused")
        key = _ikey()
        resp1 = client.post(f"/api/leads/{lead_with_email.id}/communicate/whatsapp", json={
            "body": "Hello retry",
            "idempotency_key": key,
        })
        assert resp1.status_code == 500

        log = db_session.query(CommunicationLog).filter_by(idempotency_key=key).first()
        assert log is not None
        assert log.status == "FAILED"

        # 2. Resubmitting the same idempotency_key must NOT silently resend — returns 409
        resp_dup = client.post(f"/api/leads/{lead_with_email.id}/communicate/whatsapp", json={
            "body": "Hello retry",
            "idempotency_key": key,
        })
        assert resp_dup.status_code == 409
        assert "retry" in resp_dup.json()["detail"].lower()
        assert client_instance.post.call_count == 1

        # 3. Explicit retry succeeds and updates the same log row
        ok_resp = MagicMock()
        ok_resp.status_code = 200
        ok_resp.json.return_value = {"success": True, "messageId": "wa_retry_ok"}
        client_instance.post.side_effect = None
        client_instance.post.return_value = ok_resp

        resp_retry = client.post(f"/api/leads/{lead_with_email.id}/communicate/whatsapp/{log.id}/retry")
        assert resp_retry.status_code == 200
        assert resp_retry.json()["status"] == "sent"
        assert resp_retry.json()["log_id"] == log.id
        assert resp_retry.json()["provider_message_id"] == "wa_retry_ok"
        assert client_instance.post.call_count == 2

        db_session.refresh(log)
        assert log.status == "SENT"
        assert log.failure_reason is None
        assert log.message_metadata["retry_count"] == 1

        # 4. Retrying a SENT log must be rejected with 409 Conflict
        resp_retry_again = client.post(f"/api/leads/{lead_with_email.id}/communicate/whatsapp/{log.id}/retry")
        assert resp_retry_again.status_code == 409
        assert client_instance.post.call_count == 2

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_retry_rejects_delivered_pending_and_unknown(
        self, mock_settings, mock_client, client, db_session, lead_with_email
    ):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://whatsapp-bridge:3001"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "to"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        for status in ("DELIVERED", "PENDING", "UNKNOWN"):
            log = CommunicationLog(
                lead_id=lead_with_email.id,
                channel="whatsapp",
                direction="OUTBOUND",
                recipient=lead_with_email.phone,
                body=f"Status {status}",
                idempotency_key=_ikey(),
                status=status,
            )
            db_session.add(log)
            db_session.commit()

            resp = client.post(f"/api/leads/{lead_with_email.id}/communicate/whatsapp/{log.id}/retry")
            assert resp.status_code == 409, f"Expected 409 for status={status}, got {resp.status_code}"

        mock_client.assert_not_called()

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_bridge_status_mapping_404_429_504_500(self, mock_settings, mock_client, db_session, lead_with_email):
        mock_settings.WHATSAPP_BRIDGE_URL = "http://whatsapp-bridge:3001"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "to"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        client_instance = MagicMock()
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        cases = [
            (404, "Recipient not registered", "FAILED"),
            (429, "rate-overlimit", "FAILED"),
            (504, "Timed Out", "UNKNOWN"),
            (500, "Unexpected error", "UNKNOWN"),
        ]
        for code, err_text, expected_status in cases:
            resp = MagicMock()
            resp.status_code = code
            resp.json.return_value = {"success": False, "error": err_text}
            client_instance.post.return_value = resp
            ok, log, msg = send_lead_whatsapp(db_session, lead_with_email, f"Msg {code}", _ikey())
            assert ok is False
            assert log.status == expected_status, f"HTTP {code} expected {expected_status}, got {log.status}"
            if expected_status == "UNKNOWN":
                assert "do not retry" in msg.lower()

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_health_check_distinguishes_authenticated_from_socket_ready(self, mock_settings, mock_client):
        from app.services.whatsapp_service import check_bridge_connectivity

        mock_settings.WHATSAPP_BRIDGE_URL = "http://whatsapp-bridge:3001"
        mock_settings.WHATSAPP_BRIDGE_HEALTH_ENDPOINT = "/health"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"

        client_instance = MagicMock()
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        # Authenticated session, but socket not ready
        degraded_resp = MagicMock()
        degraded_resp.status_code = 200
        degraded_resp.json.return_value = {
            "success": True,
            "state": "connected",
            "authenticated": True,
            "connected": False,
            "socketReady": False,
        }
        client_instance.get.return_value = degraded_resp
        ok, detail = check_bridge_connectivity()
        assert ok is False
        assert "socket not ready" in detail.lower()

        # Ready socket
        ready_resp = MagicMock()
        ready_resp.status_code = 200
        ready_resp.json.return_value = {
            "success": True,
            "state": "connected",
            "authenticated": True,
            "connected": True,
            "socketReady": True,
        }
        client_instance.get.return_value = ready_resp
        ok2, detail2 = check_bridge_connectivity()
        assert ok2 is True
        assert "socket ready" in detail2.lower()

        # Pending notifications
        pending_resp = MagicMock()
        pending_resp.status_code = 200
        pending_resp.json.return_value = {
            "success": True,
            "state": "connected",
            "authenticated": True,
            "connected": False,
            "socketReady": False,
            "pendingNotifications": True,
            "initTimedOut": False,
        }
        client_instance.get.return_value = pending_resp
        ok3, detail3 = check_bridge_connectivity()
        assert ok3 is False
        assert "pending notifications" in detail3.lower()

        # Init timed out
        timeout_resp = MagicMock()
        timeout_resp.status_code = 200
        timeout_resp.json.return_value = {
            "success": True,
            "state": "connected",
            "authenticated": True,
            "connected": False,
            "socketReady": False,
            "pendingNotifications": True,
            "initTimedOut": True,
        }
        client_instance.get.return_value = timeout_resp
        ok4, detail4 = check_bridge_connectivity()
        assert ok4 is False
        assert "timed out" in detail4.lower()

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    def test_rejected_logs_category_and_stage(self, mock_settings, mock_client, db_session, lead_with_email, caplog):
        import logging
        mock_settings.WHATSAPP_BRIDGE_URL = "http://whatsapp-bridge:3001"
        mock_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "to"
        mock_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"

        resp = MagicMock()
        resp.status_code = 400
        resp.json.return_value = {
            "success": False,
            "error": "Failed to send WhatsApp message: bad-request (code: 400)",
            "errorCategory": "session_lookup_failed",
            "stage": "session_lookup",
        }
        client_instance = MagicMock()
        client_instance.post.return_value = resp
        mock_client.return_value.__enter__ = MagicMock(return_value=client_instance)
        mock_client.return_value.__exit__ = MagicMock(return_value=False)

        with caplog.at_level(logging.WARNING, logger="telecrm_analytics.whatsapp_service"):
            ok, log, _ = send_lead_whatsapp(db_session, lead_with_email, "Test", _ikey())

        assert ok is False
        assert log.status == "FAILED"
        assert "category=session_lookup_failed" in caplog.text
        assert "stage=session_lookup" in caplog.text


# ─────────────────────────────────────────────────────────────────────────────
# 5. Communication history
# ─────────────────────────────────────────────────────────────────────────────

class TestCommunicationHistory:

    @patch("app.services.whatsapp_service.httpx.Client")
    @patch("app.services.whatsapp_service.settings")
    @patch("app.services.email_service.smtplib.SMTP")
    @patch("app.services.email_service.settings")
    def test_history_records_both_channels(
        self, mock_email_settings, mock_smtp, mock_wa_settings, mock_wa_client,
        db_session, lead_with_email
    ):
        # Email settings
        mock_email_settings.SMTP_HOST = "smtp.test.com"
        mock_email_settings.SMTP_PORT = 587
        mock_email_settings.SMTP_USERNAME = "u"
        mock_email_settings.SMTP_PASSWORD = "p"
        mock_email_settings.SMTP_TLS = True
        mock_email_settings.SMTP_FROM_EMAIL = "f@f.com"
        mock_email_settings.SMTP_FROM_NAME = "T"
        smtp_inst = MagicMock()
        smtp_inst.sendmail.return_value = {}
        mock_smtp.return_value.__enter__ = MagicMock(return_value=smtp_inst)
        mock_smtp.return_value.__exit__ = MagicMock(return_value=False)

        # WA settings
        mock_wa_settings.WHATSAPP_BRIDGE_URL = "http://bridge.test"
        mock_wa_settings.WHATSAPP_BRIDGE_SEND_ENDPOINT = "/send"
        mock_wa_settings.WHATSAPP_BRIDGE_API_KEY = ""
        mock_wa_settings.WHATSAPP_BRIDGE_HEADER_NAME = "Authorization"
        mock_wa_settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY = "phone"
        mock_wa_settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY = "message"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"id": "wa_msg_789"}
        wa_inst = MagicMock()
        wa_inst.post.return_value = mock_resp
        mock_wa_client.return_value.__enter__ = MagicMock(return_value=wa_inst)
        mock_wa_client.return_value.__exit__ = MagicMock(return_value=False)

        send_lead_email(
            db=db_session, lead=lead_with_email,
            subject="Sub", body="Body", idempotency_key=_ikey()
        )
        send_lead_whatsapp(
            db=db_session, lead=lead_with_email,
            body="Msg", idempotency_key=_ikey()
        )

        history = get_communication_history(db_session, lead_with_email.id)
        channels = {h.channel for h in history}
        assert "email" in channels
        assert "whatsapp" in channels
        assert len(history) == 2

    def test_history_scoped_to_lead(self, db_session, lead_with_email, lead_no_email, campaign):
        """History for one lead should not show entries from another lead."""
        log = CommunicationLog(
            lead_id=lead_with_email.id,
            channel="email",
            recipient="priya@example.com",
            body="Test",
            idempotency_key=_ikey(),
            status="SENT",
        )
        db_session.add(log)
        db_session.commit()

        history_priya = get_communication_history(db_session, lead_with_email.id)
        history_vikram = get_communication_history(db_session, lead_no_email.id)

        assert len(history_priya) == 1
        assert len(history_vikram) == 0


# ─────────────────────────────────────────────────────────────────────────────
# 6. API endpoint tests
# ─────────────────────────────────────────────────────────────────────────────

class TestAPIEndpoints:

    def test_unknown_lead_email_404(self, client):
        resp = client.post("/api/leads/999999/communicate/email", json={
            "subject": "Test",
            "body": "Test body",
            "idempotency_key": _ikey(),
        })
        assert resp.status_code == 404

    def test_unknown_lead_whatsapp_404(self, client):
        resp = client.post("/api/leads/999999/communicate/whatsapp", json={
            "body": "Test",
            "idempotency_key": _ikey(),
        })
        assert resp.status_code == 404

    def test_missing_subject_422(self, client, lead_with_email):
        resp = client.post(f"/api/leads/{lead_with_email.id}/communicate/email", json={
            "subject": "",
            "body": "Test body",
            "idempotency_key": _ikey(),
        })
        assert resp.status_code == 422

    def test_empty_body_email_422(self, client, lead_with_email):
        resp = client.post(f"/api/leads/{lead_with_email.id}/communicate/email", json={
            "subject": "Sub",
            "body": "",
            "idempotency_key": _ikey(),
        })
        assert resp.status_code == 422

    def test_empty_body_whatsapp_422(self, client, lead_with_email):
        resp = client.post(f"/api/leads/{lead_with_email.id}/communicate/whatsapp", json={
            "body": "",
            "idempotency_key": _ikey(),
        })
        assert resp.status_code == 422

    def test_invalid_override_email_422(self, client, lead_with_email):
        resp = client.post(f"/api/leads/{lead_with_email.id}/communicate/email", json={
            "subject": "Sub",
            "body": "Body",
            "idempotency_key": _ikey(),
            "override_recipient": "not-an-email",
        })
        assert resp.status_code == 422

    def test_invalid_override_phone_422(self, client, lead_with_email):
        resp = client.post(f"/api/leads/{lead_with_email.id}/communicate/whatsapp", json={
            "body": "Test",
            "idempotency_key": _ikey(),
            "override_phone": "abc",
        })
        assert resp.status_code == 422

    def test_no_email_on_lead_422(self, client, lead_no_email):
        """Lead with no email should return 422 with a meaningful error."""
        resp = client.post(f"/api/leads/{lead_no_email.id}/communicate/email", json={
            "subject": "Sub",
            "body": "Body",
            "idempotency_key": _ikey(),
        })
        assert resp.status_code == 422
        assert "email" in resp.json()["detail"].lower()

    def test_no_phone_on_lead_422(self, client, lead_no_phone):
        """Lead with no phone should return 422 with a meaningful error."""
        resp = client.post(f"/api/leads/{lead_no_phone.id}/communicate/whatsapp", json={
            "body": "Test",
            "idempotency_key": _ikey(),
        })
        assert resp.status_code == 422
        assert "phone" in resp.json()["detail"].lower()

    def test_templates_endpoint(self, client):
        resp = client.get("/api/leads/communicate/templates")
        assert resp.status_code == 200
        data = resp.json()
        assert "email_templates" in data
        assert "whatsapp_templates" in data
        assert len(data["email_templates"]) > 0
        assert len(data["whatsapp_templates"]) > 0

    def test_communication_history_empty(self, client, lead_with_email):
        resp = client.get(f"/api/leads/{lead_with_email.id}/communicate")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 0
        assert data["items"] == []

    @patch("app.services.email_service.smtplib.SMTP")
    @patch("app.services.email_service.settings")
    def test_email_sent_appears_in_history(self, mock_settings, mock_smtp, client, lead_with_email):
        mock_settings.SMTP_HOST = "smtp.t.com"
        mock_settings.SMTP_PORT = 587
        mock_settings.SMTP_USERNAME = "u"
        mock_settings.SMTP_PASSWORD = "p"
        mock_settings.SMTP_TLS = True
        mock_settings.SMTP_FROM_EMAIL = "f@f.com"
        mock_settings.SMTP_FROM_NAME = "T"
        smtp_inst = MagicMock()
        smtp_inst.sendmail.return_value = {}
        mock_smtp.return_value.__enter__ = MagicMock(return_value=smtp_inst)
        mock_smtp.return_value.__exit__ = MagicMock(return_value=False)

        key = _ikey()
        send_resp = client.post(f"/api/leads/{lead_with_email.id}/communicate/email", json={
            "subject": "Test subject",
            "body": "Test body for {{name}}",
            "idempotency_key": key,
        })
        assert send_resp.status_code == 200

        hist_resp = client.get(f"/api/leads/{lead_with_email.id}/communicate")
        assert hist_resp.status_code == 200
        data = hist_resp.json()
        assert data["total"] == 1
        assert data["items"][0]["channel"] == "email"
        assert data["items"][0]["status"] == "SENT"

    def test_lead_switching_does_not_mix_recipients(self, client, lead_with_email, lead_no_email, campaign):
        """Ensure that sending to lead A uses lead A's email, not lead B's."""
        # lead_no_email has no email — request should 422
        resp_b = client.post(f"/api/leads/{lead_no_email.id}/communicate/email", json={
            "subject": "Sub",
            "body": "Body",
            "idempotency_key": _ikey(),
        })
        assert resp_b.status_code == 422

        # lead_with_email request recipient should be priya@example.com
        # We can't fully send here without SMTP mock but we can verify the validation passes to the point
        # of discovering the lead's actual email is present
        with patch("app.services.email_service.smtplib.SMTP") as ms, \
             patch("app.services.email_service.settings") as mset:
            mset.SMTP_HOST = "smtp.t.com"
            mset.SMTP_PORT = 587
            mset.SMTP_USERNAME = "u"
            mset.SMTP_PASSWORD = "p"
            mset.SMTP_TLS = True
            mset.SMTP_FROM_EMAIL = "f@f.com"
            mset.SMTP_FROM_NAME = "T"
            smtp_inst = MagicMock()
            smtp_inst.sendmail.return_value = {}
            ms.return_value.__enter__ = MagicMock(return_value=smtp_inst)
            ms.return_value.__exit__ = MagicMock(return_value=False)

            resp_a = client.post(f"/api/leads/{lead_with_email.id}/communicate/email", json={
                "subject": "Sub",
                "body": "Body",
                "idempotency_key": _ikey(),
            })
            assert resp_a.status_code == 200
            assert resp_a.json()["recipient"] == "priya@example.com"

    def test_health_endpoint(self, client):
        resp = client.get("/api/leads/communicate/health")
        assert resp.status_code == 200
        data = resp.json()
        assert "email" in data
        assert "whatsapp" in data


# ─────────────────────────────────────────────────────────────────────────────
# 7. Inbound Email Tests
# ─────────────────────────────────────────────────────────────────────────────

class TestInboundEmailProcessing:
    def test_inbound_email_matched_by_in_reply_to(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_email

        # 1. Simulate outgoing email with a known provider_message_id
        outbound = CommunicationLog(
            lead_id=lead_with_email.id,
            channel="email",
            direction="OUTBOUND",
            recipient="priya@example.com",
            subject="Welcome Priya",
            body="Welcome message",
            provider_message_id="<msg_001@crm.local>",
            idempotency_key=_ikey(),
            status="SENT",
        )
        db_session.add(outbound)
        db_session.commit()

        # 2. Simulate incoming reply with In-Reply-To matching the outgoing message ID
        parsed = {
            "from_address": "priya@example.com",
            "to_address": "crm@telecrm.in",
            "subject": "Re: Welcome Priya",
            "body": "Thank you, I would like more details.",
            "message_id": "<reply_001@mail.example.com>",
            "in_reply_to": "<msg_001@crm.local>",
            "references": ["<msg_001@crm.local>"],
            "received_at": datetime(2026, 11, 2, 10, 30, tzinfo=timezone.utc),
        }

        inbound_log = process_inbound_email(db_session, parsed)
        assert inbound_log is not None
        assert inbound_log.lead_id == lead_with_email.id
        assert inbound_log.direction == "INBOUND"
        assert inbound_log.status == "RECEIVED"
        assert inbound_log.channel == "email"
        assert inbound_log.sender == "priya@example.com"
        assert inbound_log.in_reply_to_message_id == "<msg_001@crm.local>"
        assert "Thank you" in inbound_log.body

    def test_inbound_email_matched_by_references_thread(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_email

        # Outgoing original message
        outbound = CommunicationLog(
            lead_id=lead_with_email.id,
            channel="email",
            direction="OUTBOUND",
            recipient="priya@example.com",
            subject="Original Offer",
            body="Offer details",
            provider_message_id="<root_msg_100@crm.local>",
            idempotency_key=_ikey(),
            status="SENT",
        )
        db_session.add(outbound)
        db_session.commit()

        # Incoming email has missing in_reply_to but has references containing the outgoing ID
        parsed = {
            "from_address": "different_sender_alias@example.com",
            "to_address": "crm@telecrm.in",
            "subject": "Re: Original Offer",
            "body": "Thread reply via references",
            "message_id": "<ref_reply_200@mail.example.com>",
            "in_reply_to": "",
            "references": ["<other_ref@mail.example.com>", "<root_msg_100@crm.local>"],
            "received_at": datetime.now(timezone.utc),
        }

        inbound_log = process_inbound_email(db_session, parsed)
        assert inbound_log is not None
        assert inbound_log.lead_id == lead_with_email.id
        assert inbound_log.direction == "INBOUND"

    def test_inbound_email_matched_by_sender_address(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_email

        # No previous outgoing email thread, but sender email matches lead.email exactly
        parsed = {
            "from_address": "priya@example.com",
            "to_address": "crm@telecrm.in",
            "subject": "Inquiry without previous thread",
            "body": "Hello, interested in data analytics.",
            "message_id": "<cold_inbound_300@mail.example.com>",
            "in_reply_to": "",
            "references": [],
            "received_at": datetime.now(timezone.utc),
        }

        inbound_log = process_inbound_email(db_session, parsed)
        assert inbound_log is not None
        assert inbound_log.lead_id == lead_with_email.id
        assert inbound_log.sender == "priya@example.com"
        assert inbound_log.status == "RECEIVED"

    def test_inbound_email_unknown_sender_not_stored(self, db_session):
        from app.services.inbound_service import process_inbound_email

        parsed = {
            "from_address": "completely_unknown_lead@unknown.org",
            "to_address": "crm@telecrm.in",
            "subject": "Spam or unknown person",
            "body": "Hey there",
            "message_id": "<unknown_400@unknown.org>",
            "in_reply_to": "",
            "references": [],
            "received_at": datetime.now(timezone.utc),
        }

        # Must NOT attach to an arbitrary lead or crash
        inbound_log = process_inbound_email(db_session, parsed)
        assert inbound_log is None

    def test_inbound_email_duplicate_prevention(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_email

        parsed = {
            "from_address": "priya@example.com",
            "to_address": "crm@telecrm.in",
            "subject": "Duplicate test",
            "body": "Message once",
            "message_id": "<dup_test_500@example.com>",
            "in_reply_to": "",
            "references": [],
            "received_at": datetime.now(timezone.utc),
        }

        # First ingestion
        log1 = process_inbound_email(db_session, parsed)
        assert log1 is not None

        # Second ingestion with same message_id (e.g. repeated IMAP poll)
        log2 = process_inbound_email(db_session, parsed)
        assert log2 is None

        # Verify only 1 record exists in the database
        count = db_session.query(CommunicationLog).filter(
            CommunicationLog.provider_message_id == "<dup_test_500@example.com>"
        ).count()
        assert count == 1


# ─────────────────────────────────────────────────────────────────────────────
# 8. Inbound WhatsApp Tests
# ─────────────────────────────────────────────────────────────────────────────

class TestInboundWhatsAppProcessing:
    def test_inbound_whatsapp_text_message(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_whatsapp

        # lead_with_email has phone = "+919876543210"
        payload = {
            "messageId": "wa_msg_inbound_001",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Yes, please call me tomorrow at 4 PM.",
            "timestamp": 1730551200,
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        }

        log = process_inbound_whatsapp(db_session, payload)
        assert log is not None
        assert log.lead_id == lead_with_email.id
        assert log.channel == "whatsapp"
        assert log.direction == "INBOUND"
        assert log.status == "RECEIVED"
        assert log.sender == "+919876543210"
        assert log.body == "Yes, please call me tomorrow at 4 PM."
        assert log.provider_message_id == "wa_msg_inbound_001"

    def test_inbound_whatsapp_ignores_from_me(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_whatsapp

        payload = {
            "messageId": "wa_own_msg_002",
            "from": "919876543210@s.whatsapp.net",
            "to": "919876543210@s.whatsapp.net",
            "body": "Message sent by the CRM account directly",
            "timestamp": 1730551200,
            "messageType": "text",
            "fromMe": True,  # Own device!
            "isGroup": False,
        }

        log = process_inbound_whatsapp(db_session, payload)
        assert log is None

    def test_inbound_whatsapp_ignores_groups(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_whatsapp

        payload = {
            "messageId": "wa_grp_msg_003",
            "from": "120363025441@g.us",  # Group JID
            "to": "910000000000@s.whatsapp.net",
            "body": "Group chatter",
            "timestamp": 1730551200,
            "messageType": "text",
            "fromMe": False,
            "isGroup": True,
        }

        log = process_inbound_whatsapp(db_session, payload)
        assert log is None

    def test_inbound_whatsapp_unknown_sender(self, db_session):
        from app.services.inbound_service import process_inbound_whatsapp

        payload = {
            "messageId": "wa_unknown_004",
            "from": "911122334455@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Who is this?",
            "timestamp": 1730551200,
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        }

        log = process_inbound_whatsapp(db_session, payload)
        assert log is None

    def test_inbound_whatsapp_duplicate_prevention(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_whatsapp

        payload = {
            "messageId": "wa_dup_005",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Confirming my interest",
            "timestamp": 1730551200,
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        }

        log1 = process_inbound_whatsapp(db_session, payload)
        assert log1 is not None

        # Re-delivery of same messageId
        log2 = process_inbound_whatsapp(db_session, payload)
        assert log2 is None

        count = db_session.query(CommunicationLog).filter(
            CommunicationLog.provider_message_id == "wa_dup_005"
        ).count()
        assert count == 1

    def test_inbound_whatsapp_media_message_with_caption(self, db_session, lead_with_email):
        from app.services.inbound_service import process_inbound_whatsapp

        payload = {
            "messageId": "wa_media_006",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Here is my receipt screenshot",
            "timestamp": 1730551200,
            "messageType": "image",
            "fromMe": False,
            "isGroup": False,
        }

        log = process_inbound_whatsapp(db_session, payload)
        assert log is not None
        assert log.message_type == "image"
        assert log.body == "Here is my receipt screenshot"


# ─────────────────────────────────────────────────────────────────────────────
# 9. Acceptance Criteria Scenarios (1 to 5)
# ─────────────────────────────────────────────────────────────────────────────

class TestTwoWayScenarios:
    """
    Direct verification of Acceptance Criteria Scenarios 1–5.
    """

    def test_scenario_1_whatsapp_reply(self, db_session, lead_with_email):
        """
        Scenario 1:
        1. CRM sends WhatsApp message -> appears as Sent
        2. Lead replies from WhatsApp -> captured as Received under same lead
        """
        from datetime import timedelta
        from app.services.inbound_service import process_inbound_whatsapp

        # Step 1: Outgoing message
        sent_time = datetime(2026, 10, 31, 18, 30, tzinfo=timezone.utc)
        outbound = CommunicationLog(
            lead_id=lead_with_email.id,
            channel="whatsapp",
            direction="OUTBOUND",
            recipient=lead_with_email.phone,
            body="Hello! Welcome to Analytics Avenue.",
            provider_message_id="outbound_wa_s1",
            idempotency_key=_ikey(),
            status="SENT",
            requested_at=sent_time,
            sent_at=sent_time,
        )
        db_session.add(outbound)
        db_session.commit()

        # Step 2: Lead replies 5 minutes later
        reply_time = sent_time + timedelta(minutes=5)
        reply_payload = {
            "messageId": "inbound_wa_s1",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Thank you. Please share more details.",
            "timestamp": int(reply_time.timestamp()),
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        }
        inbound = process_inbound_whatsapp(db_session, reply_payload)
        assert inbound is not None

        # Verify history for this lead has both Sent and Received in chronological order
        history = get_communication_history(db_session, lead_with_email.id)
        assert len(history) == 2
        assert history[0].direction == "OUTBOUND"
        assert history[0].status == "SENT"
        assert history[1].direction == "INBOUND"
        assert history[1].status == "RECEIVED"
        assert "Thank you" in history[1].body

    def test_scenario_2_email_reply(self, db_session, lead_with_email):
        """
        Scenario 2:
        1. CRM sends email to lead -> appears as Sent
        2. Lead replies to that email -> automatically received & associated using thread IDs
        """
        from datetime import timedelta
        from app.services.inbound_service import process_inbound_email

        # Step 1: CRM sends email
        sent_time = datetime(2026, 10, 31, 18, 40, tzinfo=timezone.utc)
        outbound = CommunicationLog(
            lead_id=lead_with_email.id,
            channel="email",
            direction="OUTBOUND",
            recipient=lead_with_email.email,
            subject="Welcome to Analytics Avenue",
            body="Hello, welcome to our platform.",
            provider_message_id="<outbound_email_s2@crm.local>",
            idempotency_key=_ikey(),
            status="SENT",
            requested_at=sent_time,
            sent_at=sent_time,
        )
        db_session.add(outbound)
        db_session.commit()

        # Step 2: Lead replies with In-Reply-To 20 minutes later
        reply = {
            "from_address": "priya@example.com",
            "to_address": "admissions@crm.local",
            "subject": "Re: Welcome to Analytics Avenue",
            "body": "Thank you for reaching out. I would like to know more.",
            "message_id": "<reply_email_s2@mail.example.com>",
            "in_reply_to": "<outbound_email_s2@crm.local>",
            "references": ["<outbound_email_s2@crm.local>"],
            "received_at": sent_time + timedelta(minutes=20),
        }
        inbound = process_inbound_email(db_session, reply)
        assert inbound is not None

        history = get_communication_history(db_session, lead_with_email.id)
        assert len(history) == 2
        assert history[0].direction == "OUTBOUND"
        assert history[0].status == "SENT"
        assert history[1].direction == "INBOUND"
        assert history[1].status == "RECEIVED"
        assert history[1].in_reply_to_message_id == "<outbound_email_s2@crm.local>"

    def test_scenario_3_no_reply(self, db_session, lead_with_email):
        """
        Scenario 3:
        CRM sends an email or WhatsApp message. The lead does NOT reply.
        Outgoing message remains visible as Sent. No artificial Received entry is created.
        """
        outbound = CommunicationLog(
            lead_id=lead_with_email.id,
            channel="email",
            direction="OUTBOUND",
            recipient=lead_with_email.email,
            subject="Check-in",
            body="Checking in.",
            provider_message_id="<no_reply_s3@crm.local>",
            idempotency_key=_ikey(),
            status="SENT",
            requested_at=datetime(2026, 10, 31, 12, 0, tzinfo=timezone.utc),
        )
        db_session.add(outbound)
        db_session.commit()

        history = get_communication_history(db_session, lead_with_email.id)
        assert len(history) == 1
        assert history[0].direction == "OUTBOUND"
        assert history[0].status == "SENT"

    def test_scenario_4_multiple_replies(self, db_session, lead_with_email):
        """
        Scenario 4:
        CRM sends a message. The lead sends multiple replies.
        Every unique incoming message is stored once in chronological order.
        """
        from datetime import timedelta
        from app.services.inbound_service import process_inbound_whatsapp

        # Outgoing
        sent_time = datetime(2026, 11, 1, 9, 0, tzinfo=timezone.utc)
        outbound = CommunicationLog(
            lead_id=lead_with_email.id,
            channel="whatsapp",
            direction="OUTBOUND",
            recipient=lead_with_email.phone,
            body="Intro message",
            provider_message_id="wa_out_s4",
            idempotency_key=_ikey(),
            status="SENT",
            requested_at=sent_time,
            sent_at=sent_time,
        )
        db_session.add(outbound)
        db_session.commit()

        # Reply 1: 5 minutes later
        r1_time = sent_time + timedelta(minutes=5)
        r1 = process_inbound_whatsapp(db_session, {
            "messageId": "wa_reply_s4_1",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "First reply: What is the fees?",
            "timestamp": int(r1_time.timestamp()),
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        })
        assert r1 is not None

        # Reply 2: 10 minutes later
        r2_time = sent_time + timedelta(minutes=10)
        r2 = process_inbound_whatsapp(db_session, {
            "messageId": "wa_reply_s4_2",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Second reply: Also what is the timing?",
            "timestamp": int(r2_time.timestamp()),
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        })
        assert r2 is not None

        # Redeliver Reply 1 (duplicate event)
        r1_dup = process_inbound_whatsapp(db_session, {
            "messageId": "wa_reply_s4_1",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "First reply: What is the fees?",
            "timestamp": int(r1_time.timestamp()),
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        })
        assert r1_dup is None  # Duplicate rejected

        history = get_communication_history(db_session, lead_with_email.id)
        assert len(history) == 3
        assert history[0].direction == "OUTBOUND"
        assert history[1].direction == "INBOUND"
        assert history[1].body == "First reply: What is the fees?"
        assert history[2].direction == "INBOUND"
        assert history[2].body == "Second reply: Also what is the timing?"

    def test_scenario_5_multiple_leads(self, db_session, lead_with_email, lead_no_email):
        """
        Scenario 5:
        Multiple leads receive messages. Each lead replies independently.
        Every reply appears under the correct lead. No messages are mixed.
        """
        from app.services.inbound_service import process_inbound_whatsapp

        # lead_with_email: phone = "+919876543210"
        # lead_no_email:   phone = "+919988776655"

        # Reply from Priya (+919876543210)
        p1 = process_inbound_whatsapp(db_session, {
            "messageId": "wa_priya_msg",
            "from": "919876543210@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Hello from Priya",
            "timestamp": 1730552000,
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        })
        assert p1 is not None

        # Reply from Vikram (+919988776655)
        v1 = process_inbound_whatsapp(db_session, {
            "messageId": "wa_vikram_msg",
            "from": "919988776655@s.whatsapp.net",
            "to": "910000000000@s.whatsapp.net",
            "body": "Hello from Vikram",
            "timestamp": 1730552010,
            "messageType": "text",
            "fromMe": False,
            "isGroup": False,
        })
        assert v1 is not None

        hist_priya = get_communication_history(db_session, lead_with_email.id)
        hist_vikram = get_communication_history(db_session, lead_no_email.id)

        assert len(hist_priya) == 1
        assert hist_priya[0].body == "Hello from Priya"

        assert len(hist_vikram) == 1
        assert hist_vikram[0].body == "Hello from Vikram"


# ─────────────────────────────────────────────────────────────────────────────
# 10. Inbound Webhook API Endpoints
# ─────────────────────────────────────────────────────────────────────────────

class TestInboundWebhookEndpoints:
    def test_webhook_unauthorized_without_secret(self, client):
        with patch("app.api.routes_inbound.settings") as mock_set:
            mock_set.INBOUND_WEBHOOK_SECRET = "secret_123"
            resp = client.post("/api/communicate/inbound/whatsapp", json={
                "messageId": "wa_test_api_01",
            })
            assert resp.status_code == 401

    def test_webhook_disabled_when_secret_unset(self, client):
        with patch("app.api.routes_inbound.settings") as mock_set:
            mock_set.INBOUND_WEBHOOK_SECRET = ""
            resp = client.post(
                "/api/communicate/inbound/whatsapp",
                headers={"X-Inbound-Secret": "any"},
                json={"messageId": "wa_test_api_02"},
            )
            assert resp.status_code == 503

    def test_webhook_successful_ingestion(self, client, lead_with_email):
        with patch("app.api.routes_inbound.settings") as mock_set:
            mock_set.INBOUND_WEBHOOK_SECRET = "secret_valid"
            resp = client.post(
                "/api/communicate/inbound/whatsapp",
                headers={"X-Inbound-Secret": "secret_valid"},
                json={
                    "messageId": "wa_api_success_001",
                    "from": "919876543210@s.whatsapp.net",
                    "to": "crm@s.whatsapp.net",
                    "body": "API inbound message text",
                    "timestamp": 1730553000,
                    "messageType": "text",
                    "fromMe": False,
                    "isGroup": False,
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["status"] == "stored"
            assert "log_id" in data

