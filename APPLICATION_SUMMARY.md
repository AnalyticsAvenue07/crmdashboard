# TeleCRM Campaign Intelligence & Analytics Dashboard — Complete Application Summary

## 1. Executive Overview

The **TeleCRM Campaign Intelligence & Historical Analytics System** is a full-stack enterprise analytics, reconciliation, and two-way lead communication platform built around **TeleCRM**.

It ingests leads from the official TeleCRM Sync API, strictly isolates **Facebook ad campaigns** (default target: `AA | Lead | TN | GenAI + Data Analytics | Sep 01`) from **Organic leads**, tracks lead progression across **Created-On cohorts** in `Asia/Kolkata` time, guarantees mathematical auditability via conservation laws, supports **multi-format report exports** (PDF, DOCX, XLSX, CSV), and provides **two-way Email (SMTP/IMAP) and WhatsApp (Baileys bridge)** messaging directly from lead views.

---

## 2. System Architecture

The application runs as a 5-container Docker Compose stack:

```mermaid
flowchart LR
    User["User Browser"] -->|HTTPS :443 / HTTP :80| Nginx["frontend (Nginx + React 19 SPA)"]
    Nginx -->|/api/ & /api/export/| Backend["backend (FastAPI + APScheduler)"]
    Backend -->|SQLAlchemy 2.0| PG["postgres (PostgreSQL 17)"]
    Backend -->|POST /enterprise/:id/lead/search| TeleCRM["TeleCRM Cloud API"]
    Backend -->|SMTP / STARTTLS| SMTP["SMTP Server"]
    Backend -->|IMAP SSL Polling| IMAP["IMAP Inbox"]
    Backend -->|POST /send (Internal)| WA["whatsapp-bridge (Node.js + Baileys)"]
    WA -->|POST /api/communicate/inbound/whatsapp| Backend
    Certbot["certbot"] -.->|TLS Renewal| Nginx
```

### Key Network Boundaries
- **Publicly exposed**: Only `frontend` (Nginx) on ports `80` and `443`.
- **Loopback-bound on host**: `postgres` (`127.0.0.1:5432`) and `backend` (`127.0.0.1:8000`).
- **Docker-internal only**: `whatsapp-bridge` exposes port `3001` solely on the internal Docker network (`expose: ["3001"]`). Nginx does **not** proxy `/send` or `/auth/qr`.

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.11+, FastAPI, Uvicorn, SQLAlchemy 2.0, Alembic, Pydantic v2 (`pydantic-settings`), APScheduler, `httpx`, `pytz`, `psycopg2-binary` |
| **Exports** | ReportLab (PDF), `python-docx` (DOCX), `openpyxl` (XLSX), `matplotlib` (embedded charts), stdlib `csv` |
| **Messaging** | stdlib `smtplib` (outbound email), stdlib `imaplib` (inbound email polling), HTTP client to WhatsApp Bridge |
| **Frontend** | React 19, TypeScript 6, Vite 8, Tailwind CSS 3, TanStack Query v5, Recharts 3, Three.js (`DataFlowScene`), Lucide Icons |
| **WhatsApp Bridge** | Node.js >= 20, Express 4, `@whiskeysockets/baileys`, Pino logger, `qrcode-terminal` |
| **Database** | PostgreSQL 17 (`postgres:17-alpine`) with JSONB columns and composite indexes |
| **Infrastructure** | Docker, Docker Compose, Nginx reverse proxy with TLS/HSTS, Certbot (Let's Encrypt) |
| **Testing** | `pytest` + `pytest-asyncio` (backend), Jest (WhatsApp bridge) |

---

## 4. Repository & Code Structure

```text
crm_dashboard/
├── docker-compose.yml              # 5-service stack (postgres, backend, whatsapp-bridge, frontend, certbot)
├── init-letsencrypt.sh             # Initial Let's Encrypt TLS certificate bootstrap script
├── start-dev.ps1                   # Local Windows development startup helper
├── .env.example                    # Environment variable template
├── telecrm_metadata.json           # TeleCRM schema/metadata reference
├── telecrm_openapi.json            # TeleCRM API OpenAPI specification
├── README.md                       # Project overview and quick-start guide
│
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── alembic.ini
│   ├── alembic/                    # 16 database migrations (initial schema -> inbound comms)
│   ├── app/
│   │   ├── main.py                 # FastAPI app, CORS, lifespan (cache init, demo seed, scheduler), routers
│   │   ├── core/
│   │   │   ├── config.py           # Pydantic Settings (TeleCRM, DB, CORS, SMTP, IMAP, WhatsApp, Inbound)
│   │   │   ├── database.py         # SQLAlchemy engine, SessionLocal, Base
│   │   │   ├── logging.py          # Structured logging setup
│   │   │   └── timezone.py         # Asia/Kolkata (IST) <-> UTC conversion helpers
│   │   ├── models/                 # SQLAlchemy ORM models
│   │   │   ├── campaign.py         # Facebook campaigns registry
│   │   │   ├── lead.py             # Leads (campaign + organic isolated via CheckConstraint)
│   │   │   ├── lead_status_history.py # Immutable status transition events (SHA-256 event_hash)
│   │   │   ├── assignee.py         # Sales consultants / assignees
│   │   │   ├── status_mapping.py   # Dynamic raw -> canonical status mappings
│   │   │   ├── sync_run.py         # Campaign/workspace sync audit trail
│   │   │   ├── organic_sync_run.py # Organic lead sync audit trail
│   │   │   └── communication_log.py # Outbound & inbound Email/WhatsApp logs + ImapSyncState
│   │   ├── schemas/                # Pydantic v2 request/response schemas (7 modules)
│   │   ├── api/                    # FastAPI routers mounted under /api
│   │   │   ├── routes_health.py
│   │   │   ├── routes_campaign.py
│   │   │   ├── routes_sync.py
│   │   │   ├── routes_dashboard.py
│   │   │   ├── routes_leads.py
│   │   │   ├── routes_analytics.py
│   │   │   ├── routes_reconciliation.py
│   │   │   ├── routes_organic.py
│   │   │   ├── routes_export.py
│   │   │   ├── routes_communicate.py
│   │   │   └── routes_inbound.py
│   │   ├── scheduler/
│   │   │   └── sync_scheduler.py   # APScheduler: 6h TeleCRM sync + 30s IMAP polling
│   │   └── services/
│   │       ├── telecrm_client.py   # Paginated TeleCRM HTTP client with retry/backoff & matching logic
│   │       ├── telecrm_sync_service.py # Campaign/lead/assignee/history ingestion pipeline
│   │       ├── organic_sync_service.py # Organic lead sync pipeline
│   │       ├── analytics_service.py # Cohort matrix, KPIs, funnel, transitions, assignee analytics
│   │       ├── organic_analytics_service.py # Organic cohort, KPI, reconciliation analytics
│   │       ├── date_service.py     # Authoritative active Created-On date aggregation (IST)
│   │       ├── status_service.py   # Canonical status catalog & 4-tier normalization
│   │       ├── communication_service.py # Templates, placeholder resolution, send orchestration
│   │       ├── email_service.py    # SMTP/STARTTLS/SMTPS sender
│   │       ├── imap_service.py     # UID-checkpointed IMAP poller
│   │       ├── whatsapp_service.py # E.164 normalization & HTTP bridge client
│   │       ├── inbound_service.py  # Safe inbound matching, dedup & CommunicationLog persistence
│   │       ├── demo_seeder.py      # Acceptance-scenario seed fixture
│   │       └── export/             # Multi-format export engine
│   │           ├── export_service.py
│   │           ├── report_schema.py
│   │           ├── chart_generator.py
│   │           ├── csv_exporter.py
│   │           ├── xlsx_exporter.py
│   │           ├── docx_exporter.py
│   │           └── pdf_exporter.py
│   └── tests/                      # 14 pytest test suites + conftest.py
│
├── frontend/
│   ├── Dockerfile
│   ├── entrypoint.sh               # Runtime DOMAIN_NAME substitution for Nginx config
│   ├── nginx.conf / nginx.conf.template # TLS, gzip, SPA fallback, unbuffered /api/export/ proxy
│   ├── package.json
│   └── src/
│       ├── main.tsx
│       ├── App.tsx                 # Root layout, URL deep-linking, tab/campaign/date state, TanStack Query
│       ├── tokens.ts               # Design tokens & pill styling helpers
│       ├── index.css               # Tailwind & global styles
│       ├── types/                  # dashboard.ts, communication.ts
│       ├── services/               # api.ts (typed REST client), exportService.ts (binary downloads)
│       └── components/             # 35+ modular React components (KPIs, matrices, charts, drawers, modals)
│
└── whatsapp-bridge/
    ├── Dockerfile
    ├── package.json
    └── src/
        ├── server.js               # Express server, body limits, timeouts, graceful shutdown, QR stdout
        ├── routes.js               # /send, /health, /status, /auth/qr, /auth/logout
        ├── whatsapp.js             # Baileys socket lifecycle, auth persistence, reconnection, inbound hook
        ├── inboundForwarder.js     # Fire-and-forget webhook forwarder to FastAPI backend
        ├── middleware/
        │   └── authMiddleware.js   # API key verification middleware
        └── utils/
            ├── logger.js           # Pino structured logger (redacts PII/secrets)
            └── phone.js            # Phone normalization & JID conversion
    └── tests/                      # inboundForwarder, phone, routes Jest tests
```

---

## 5. Database Schema & Core Models

All models use UTC-aware timestamps (`DateTime(timezone=True)`) and PostgreSQL `JSONB` (with `JSON` fallback for SQLite tests).

| Table / Model | Purpose | Notable Constraints & Indexes |
|---|---|---|
| `campaigns` (`Campaign`) | Registry of discovered Facebook campaigns | Unique `name`, unique `telecrm_campaign_id`, tracks `first_seen_at`/`last_seen_at`, `raw_data` |
| `leads` (`Lead`) | Unified lead store for campaign and organic leads | Unique `telecrm_lead_id`; `CheckConstraint("NOT organic_lead OR campaign_id IS NULL")`; composite indexes on `(campaign_id, created_on)`, `(campaign_id, current_status)`, `(campaign_id, assignee_id, current_status)`, `(organic_lead, created_on/status/data_origin)` |
| `lead_status_history` (`LeadStatusHistory`) | Immutable chronological status transitions | Unique `event_hash` (SHA-256); `history_confidence` (`HIGH` / `LOW`); nullable `campaign_id` for organic leads |
| `assignees` (`Assignee`) | Normalized sales consultants/owners | Unique `telecrm_assignee_id`, `name`, `email`, `active`, `raw_data` |
| `status_mappings` (`StatusMapping`) | Raw TeleCRM status to canonical status map | Unique `source_status`, `canonical_status`, `active` |
| `sync_runs` (`SyncRun`) | Full audit log of TeleCRM campaign/workspace syncs | Counts fetched, matched, campaign, organic, inserted, updated, failed, missing, duplicates, warnings |
| `organic_sync_runs` (`OrganicSyncRun`) | Dedicated audit log for organic lead syncs | Duration, fetched, unique, inserted, updated, missing, duplicates, `telecrm_total_count` |
| `communication_logs` (`CommunicationLog`) | Two-way Email & WhatsApp message history | `direction` (`OUTBOUND`/`INBOUND`), unique `idempotency_key`, `provider_message_id`, `in_reply_to_message_id`, `status` (`PENDING`, `SENT`, `DELIVERED`, `FAILED`, `UNKNOWN`, `RECEIVED`), `message_metadata` (JSONB) |
| `imap_sync_state` (`ImapSyncState`) | Persistent IMAP polling checkpoint | Unique `mailbox`, `last_seen_uid`, `last_polled_at` |

### Data Origin Isolation
Every lead carries `data_origin` (`LIVE_TELECRM` vs `DEMO`). In production (`ENVIRONMENT=production`), `AnalyticsService._resolve_data_origin` **strictly enforces** `LIVE_TELECRM` so demo seed records never contaminate live dashboards.

---

## 6. Core Business Logic & Algorithms

### 6.1 Strict Campaign & Organic Isolation
Implemented in `telecrm_client.py`:
- **Organic qualification (`is_organic_lead`)**: Checks `organic_lead`, `Organic Lead`, `organicLead`, and `is_organic` for truthy values (`yes`, `true`, `1`, `True`).
- **Campaign matching (`matches_campaign`)**:
  - Immediately rejects organic leads.
  - Rejects `manual`, `organic`, `referral`, `website`, or `google` sources unless an explicit `fb_campaign` field is present.
  - Requires exact match against authoritative fields (`fb_campaign`, `campaign`, `campaign_name`, `utm_campaign`, `batch`, `program`) or exact tag match — no loose substring guessing.
- **Database-level guard**: `ck_leads_organic_without_campaign` prevents any organic lead from ever being linked to a `campaign_id`.

### 6.2 Canonical Status Normalization (`status_service.py`)
Defines **11 canonical statuses**:
`Fresh Leads`, `Presentation Scheduled`, `Presentation Done`, `Call Not Picked`, `Call Back Later`, `Fee Pending`, `Future Prospect`, `Not Interested`, `Won`, `Lost`, `Wrong Number`.

Normalization follows a **4-tier resolution order** with confidence tagging:
1. **`EXACT`**: Case-insensitive match against canonical names (empty/null defaults to `Fresh Leads`).
2. **`NORMALIZED`**: Lookup in database-backed in-memory `status_mappings` cache (seeded from `DEFAULT_MAPPINGS`).
3. **`KEYWORD`**: Heuristic keyword match (e.g., `rnr`/`pick` -> `Call Not Picked`, `schedul` -> `Presentation Scheduled`).
4. **`RAW`**: Unknown statuses are **not** silently masked as `Fresh Leads`; they are title-cased and preserved, then persisted into `status_mappings`.

### 6.3 Deterministic Deduplication
- **Status history**: `event_hash = sha256(lead_id | prev_status | new_status | changed_at_iso | event_id)` ensures re-syncing never duplicates transition rows.
- **Inbound communications**: `idempotency_key = sha256("inbound_" + channel + "_" + provider_message_id)`.

### 6.4 Created-On Cohort Engine & Active Reporting Dates (`date_service.py`)
- All dates are computed in **`Asia/Kolkata` (IST)**.
- A calendar date `D` is considered an **active reporting date** if and only if at least one relevant `telecrm_lead_id` has `created_on` in IST equal to `D`. Zero-lead dates are strictly omitted from reporting axes.
- On PostgreSQL, `func.date(func.timezone("Asia/Kolkata", Lead.created_on))` performs grouped aggregation directly in the database; a Python fallback handles SQLite in unit tests.
- **Conservation invariant**: Across any cohort or campaign summary, the sum of leads across all current statuses equals the total distinct campaign leads (no double-counting).

### 6.5 TeleCRM Sync Client & Scheduler
- **Client (`telecrm_client.py`)**: Streams pages via `POST` with query parameters `skip` and `limit` (no unsupported MongoDB operators). Uses exponential backoff on HTTP `429`, `5xx`, timeouts, and transient exceptions (up to 3 retries).
- **APScheduler (`sync_scheduler.py`)**:
  - `telecrm_sync_job`: Runs every `SYNC_INTERVAL_HOURS` (default **6 hours**), executing campaign sync followed by organic sync (errors in one do not block the other).
  - `imap_poll_job`: Runs every `IMAP_POLL_INTERVAL_SECONDS` (default **30 seconds**) with `max_instances=1` to prevent overlapping polls; safely no-ops if IMAP is unconfigured.

### 6.6 Two-Way Communication Pipeline
- **Outbound (`communication_service.py`)**:
  - Built-in templates for Email (`email_introduction`, `email_followup`, `email_presentation_invite`, `email_blank`) and WhatsApp (`wa_introduction`, `wa_followup`, `wa_presentation_reminder`, `wa_blank`) supporting `{{name}}`, `{{status}}`, and `{{assignee}}` placeholders.
  - **Email (`email_service.py`)**: Uses stdlib `smtplib` with implicit TLS (`SMTP_SSL` on port 465) or `STARTTLS` (e.g. port 587). Returns `(success, message_id, error)` without raising or leaking credentials.
  - **WhatsApp (`whatsapp_service.py`)**: Normalizes phone numbers to E.164 (auto-infers `+91` for 10-digit Indian numbers starting with `6–9`), attaches API key + `X-Correlation-Id`, and calls the bridge's `POST /send` endpoint with configurable payload keys (`to`, `message`). Returns `SENT`, `FAILED`, or `UNKNOWN`.
- **Inbound**:
  - **Email (`imap_service.py`)**: Runs in a thread-pool executor, tracks `last_seen_uid` in `imap_sync_state`, and passes new messages to `inbound_service.py`.
  - **WhatsApp (`inboundForwarder.js` -> `routes_inbound.py` -> `inbound_service.py`)**: Bridge forwards incoming messages using the shared `X-Inbound-Secret` header (`INBOUND_WEBHOOK_SECRET`).
  - **Safe lead matching (`inbound_service.py`)**: Only attaches a message when the lead match is unambiguous (e.g., exactly 1 matching email), never duplicates via `idempotency_key`, and isolates per-message errors.

### 6.7 Multi-Format Export Engine (`services/export/`)
- Centralized in `ExportService`: reuses `AnalyticsService` and `OrganicAnalyticsService` directly so exported numbers always match the live UI with zero duplicated logic.
- Builds a standardized `ReportPayload` (metadata, KPIs, tables, chart specs) and dispatches to `pdf`, `docx`, `xlsx`, or `csv` exporters.
- Nginx exposes a dedicated `/api/export/` proxy location with `proxy_buffering off`, `gzip off`, and 300s read/send timeouts for deterministic binary streaming.

---

## 7. Backend API Reference (Mounted at `/api`)

| Group | Method & Path | Purpose |
|---|---|---|
| **Health** | `GET /health`, `GET /ready` | Liveness and readiness probes |
| **Campaigns** | `GET /campaigns`, `GET /campaigns/{campaign_id}`, `GET /campaign`, `GET /campaign/all` | Campaign registry and active campaign metadata |
| **Sync** | `GET /sync/status`, `POST /sync/run`, `POST /sync/seed-demo` | Sync audit status, manual sync trigger, demo seeding |
| **Dashboard** | `GET /dashboard/summary`, `/created-on-cohorts`, `/status-trends`, `/status-transitions`, `/cohorts`, `/funnel`, `/integrity`, `/current-status`, `/reconciliation` | Core campaign KPIs, cohort matrix, trends, funnel, integrity |
| **Assignees** | `GET /dashboard/assignees`, `/{id}`, `/{id}/status`, `/{id}/cohorts`, `/{id}/transitions`, `/{id}/leads`, `GET /analytics/assignee` | Assignee performance, comparison, cohorts, drilldown |
| **Leads** | `GET /leads`, `GET /leads/{lead_id}`, `GET /leads/{lead_id}/timeline` | Paginated lead list, detail, chronological timeline |
| **Analytics / Reconciliation** | `GET /statuses`, `GET /reconciliation/summary`, `/reconciliation/current-status`, `/debug/status-lineage`, `/debug/current-status-lineage` | Canonical status catalog and deep audit/lineage checks |
| **Organic Leads** | `GET /organic/summary`, `/status-distribution`, `/cohorts`, `/reconciliation`, `/leads`, `/leads/{lead_id}`, `/sync/status`, `POST /organic/sync` | Dedicated organic lead analytics & sync |
| **Export** | `GET /export/overview`, `/cohorts`, `/historical-snapshot`, `/assignees`, `/status-changes`, `/leads`, `/reconciliation`, `/sync-monitor`, `/current-status`, `/organic`, `/organic-cohorts`, `/organic-leads` | Downloadable PDF/DOCX/XLSX/CSV reports |
| **Communications** | `GET /leads/communicate/templates`, `/communicate/health`, `POST /leads/{lead_id}/communicate/email`, `POST /leads/{lead_id}/communicate/whatsapp`, `GET /leads/{lead_id}/communicate` | Templates, health check, outbound send, history |
| **Inbound** | `POST /communicate/inbound/whatsapp`, `GET /communicate/inbound/health` | Authenticated webhook receiver for incoming WhatsApp messages |

---

## 8. Frontend Architecture (`frontend/src/`)

- **State & Data Fetching**: Managed by **TanStack Query v5** (`staleTime: 60s`, `refetchOnWindowFocus: false`) backed by the typed `api` wrapper in `services/api.ts`.
- **Navigation & Deep Linking (`App.tsx`)**: Synchronizes active view, selected campaign, and assignee directly with browser URL history:
  - `/` (`?campaign=...&tab=...`) — Campaign Overview, Cohorts, Trends, Funnel, Reconciliation
  - `/assignees` and `/assignees/{id}` — Assignee Performance Dashboard & Detail
  - `/organic-leads` — Dedicated Organic Leads Dashboard
- **Major UI Component Groups**:
  - **Navigation & Controls**: `Navbar`, `CampaignSelector`, `ExportButton`, `Toast`, `DataFlowScene` (Three.js visual header)
  - **Campaign Overview**: `KpiCards`, `CreatedOnCohortTable`, `CohortAnalysisTable`, `CurrentStatusDonut`, `StatusTrendChart`, `StatusTransitionChart`, `ExecutiveFunnel`, `DataIntegrityPanel`, `ReconciliationPanel`
  - **Assignee Analytics**: `AssigneePerformancePage`, `AssigneeCards`, `AssigneeSummaryTable`, `AssigneeComparisonView`, `AssigneeStatusChart`, `AssigneeStatusMatrix`, `AssigneeCohortChart`, `AssigneeTransitionChart`, `AssigneeReconciliationBanner`, `AssigneeDetailDrawer`
  - **Organic Leads**: `OrganicLeadsPage`, `OrganicKpiCards`, `OrganicCohortMatrixTable`, `OrganicCohortTrendChart`, `OrganicStatusVisuals`, `OrganicReconciliationPanel`, `OrganicLeadDrilldownModal`, `OrganicLeadDetailDrawer`
  - **Lead Drilldown & Messaging**: `LeadDrilldownModal`, `LeadDetailDrawer`, `SendEmailModal`, `SendWhatsAppModal`

---

## 9. WhatsApp Bridge Service (`whatsapp-bridge/`)

A standalone Node.js microservice using **`@whiskeysockets/baileys`** so WhatsApp sessions persist in the `whatsapp_auth` Docker volume (`/app/auth_data`).

- **`server.js`**: Starts the Express server immediately (so health checks pass during WA initialization), enforces JSON/form content-type checks, body size limit (`64kb`), request timeout (`35s`), strips `x-powered-by`, prints QR visually to stdout without logging raw QR strings, and handles graceful `SIGTERM`/`SIGINT` shutdown.
- **`routes.js`**:
  - `GET /health` (unauthenticated): Returns `{ success, service, connected, authenticated, state }`.
  - `GET /status` (API key required): Detailed connection state & QR availability.
  - `GET /auth/qr` (API key required): Returns raw QR string for pairing via WhatsApp Linked Devices.
  - `POST /auth/logout` (API key required): Logs out and disconnects the session.
  - `POST /send` (API key required): Validates `to` and `message` (max 4,096 chars), normalizes phone to WhatsApp JID, checks connection (`503` if disconnected), and sends via Baileys.
- **`inboundForwarder.js`**: Fire-and-forget `POST` to `BACKEND_INBOUND_URL` using `INBOUND_WEBHOOK_SECRET`, logging only SHA-256 hashes of phone numbers/JIDs. Disabled cleanly if the secret is unset.

---

## 10. Deployment & Security Highlights

- **Docker Compose (`docker-compose.yml`)**:
  - `postgres` healthcheck uses `pg_isready`; `backend` waits on `condition: service_healthy`.
  - `whatsapp-bridge` starts independently (FastAPI handles unavailability gracefully) and persists auth state in the named volume `whatsapp_auth` (**never** run `docker compose down -v` in production).
  - `whatsapp-bridge` healthcheck checks `http://127.0.0.1:3001/health` (explicit IPv4 loopback to avoid IPv6 `::1` connection refused errors inside the container).
- **TLS & Security (`nginx.conf.template`)**:
  - HTTP-to-HTTPS `301` redirect with Let's Encrypt ACME challenge support.
  - TLSv1.2/TLSv1.3 only, HSTS (`max-age=31536000; includeSubDomains`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`.
- **Secret Isolation**:
  - TeleCRM tokens, SMTP/IMAP passwords, WhatsApp bridge API keys, and `INBOUND_WEBHOOK_SECRET` stay strictly server-side and are never logged or exposed to the React frontend.

---

## 11. Key Environment Variables

| Variable | Service | Purpose |
|---|---|---|
| `DATABASE_URL` | Backend | PostgreSQL SQLAlchemy connection URL (auto-normalized to `postgresql+psycopg2://`) |
| `TELECRM_ENTERPRISE_ID`, `TELECRM_ACCESS_TOKEN`, `TELECRM_SYNC_API_URL` | Backend | TeleCRM API authentication and endpoint |
| `TARGET_CAMPAIGN_NAME` | Backend | Default isolated Facebook campaign name |
| `SYNC_INTERVAL_HOURS` | Backend | Scheduled TeleCRM sync interval (default `6`) |
| `TIMEZONE` | Backend | Reporting timezone (default `Asia/Kolkata`) |
| `ENVIRONMENT`, `ENABLE_DEMO_SEED` | Backend | Production guards and acceptance fixture seeding |
| `DOMAIN_NAME`, `CORS_ORIGINS` | Backend / Frontend | HTTPS domain (Certbot/Nginx) and allowed CORS origins |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_TLS`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` | Backend | Outbound email delivery |
| `IMAP_HOST`, `IMAP_PORT`, `IMAP_USERNAME`, `IMAP_PASSWORD`, `IMAP_USE_SSL`, `IMAP_MAILBOX`, `IMAP_POLL_INTERVAL_SECONDS` | Backend | Inbound email reply polling |
| `WHATSAPP_BRIDGE_URL`, `WHATSAPP_BRIDGE_API_KEY`, `WHATSAPP_BRIDGE_HEADER_NAME`, `WHATSAPP_BRIDGE_SEND_ENDPOINT`, `WHATSAPP_BRIDGE_HEALTH_ENDPOINT` | Backend | Outbound WhatsApp bridge integration |
| `BRIDGE_API_KEY` (mapped from `WHATSAPP_BRIDGE_API_KEY`), `WHATSAPP_AUTH_DIR`, `RECONNECT_DELAY_MS`, `MAX_RECONNECT_ATTEMPTS`, `BACKEND_INBOUND_URL` | WhatsApp Bridge | Bridge auth, session volume path, reconnection, inbound forwarding |
| `INBOUND_WEBHOOK_SECRET` | Backend & Bridge | Shared secret authenticating inbound WhatsApp webhooks |

---

## 12. Automated Test Suite

- **Backend (`backend/tests/` — 14 test modules)**:
  - `test_acceptance_scenario.py`, `test_business_rules.py`, `test_production_corrections.py`
  - `test_cohort_matrix_and_live_sync.py`, `test_sparse_active_dates.py`, `test_dynamic_campaigns.py`
  - `test_assignee_dashboard.py`, `test_organic_module.py`, `test_export_system.py`
  - `test_communications.py`, `test_sync_and_api.py`, `test_sync_integrity_fix.py`
  - `test_real_telecrm_reconciliation.py`, `test_total_and_audit.py`
- **WhatsApp Bridge (`whatsapp-bridge/tests/` — 3 Jest suites)**:
  - `inboundForwarder.test.js`, `phone.test.js`, `routes.test.js`
