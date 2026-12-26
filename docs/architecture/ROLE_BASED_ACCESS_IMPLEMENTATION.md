# Role-Based Access Control (RBAC) & Authentication Architecture

## 1. Existing Project Architecture

The TeleCRM CRM Dashboard (`crm_dashboard`) is a three-service Dockerized web application:

| Layer | Technology | Entry Point | Port |
| --- | --- | --- | --- |
| Backend API | FastAPI (Python 3.11 in Docker), SQLAlchemy 2.x, Alembic, APScheduler | `backend/app/main.py` | `8000` (bound to `127.0.0.1:8000`) |
| Database | PostgreSQL 17 Alpine (`pgdata` named volume) | `postgres` service in `docker-compose.yml` | `5432` (bound to `127.0.0.1:5432`) |
| WhatsApp Bridge | Node.js / Baileys HTTP Bridge (`whatsapp_auth` named volume) | `whatsapp-bridge/src/server.js` | `3001` (internal network only) |
| Frontend SPA | React 19, TypeScript 6, Vite 8, Tailwind CSS 3, TanStack Query v5, Recharts | `frontend/src/main.tsx` → `App.tsx` | `80`/`443` via Nginx (`frontend/nginx.conf.template`) |
| Reverse Proxy / TLS | Nginx + Certbot | `frontend/nginx.conf.template` | `80`, `443` |

### Key Verified Architectural Observation (Navigation)

The existing frontend uses a **sticky top horizontal navigation bar** (`frontend/src/components/Navbar.tsx`), not a left sidebar. To honor the requirement *"Do not unnecessarily redesign the existing dashboard"*, the **User Access Management** navigation item will be added to the existing `Navbar.tsx` navigation row, visible strictly to `SUPER_ADMIN`. A user profile chip (name, role badge, change password, sign out) will sit alongside the existing navbar controls.

---

## 2. Backend Folder and Module Structure

```
backend/
├── alembic/
│   ├── env.py
│   └── versions/                          # 17 migrations; single head: c6d7e8f9a0b1
├── app/
│   ├── main.py                            # FastAPI app, lifespan, CORS, router registration
│   ├── api/
│   │   ├── routes_health.py               # GET /api/health, /api/ready
│   │   ├── routes_campaign.py             # GET /api/campaigns, /api/campaigns/{id}, /api/campaign, /api/campaign/all
│   │   ├── routes_sync.py                 # GET /api/sync/status, POST /api/sync/run, POST /api/sync/seed-demo
│   │   ├── routes_dashboard.py            # /api/dashboard/* (summary, cohorts, trends, transitions, funnel, integrity, assignees)
│   │   ├── routes_leads.py                # GET /api/leads, /api/leads/{id}, /api/leads/{id}/timeline
│   │   ├── routes_analytics.py            # GET /api/statuses, GET /api/analytics/assignee
│   │   ├── routes_reconciliation.py       # /api/reconciliation/*, /api/debug/*
│   │   ├── routes_organic.py              # /api/organic/* (summary, status-distribution, cohorts, reconciliation, leads, sync)
│   │   ├── routes_export.py               # /api/export/* (overview, cohorts, historical-snapshot, assignees, leads, organic, etc.)
│   │   ├── routes_communicate.py          # /api/leads/{id}/communicate/{email,whatsapp,retry}, templates, health
│   │   └── routes_inbound.py              # POST /api/communicate/inbound/whatsapp (X-Inbound-Secret), GET health
│   ├── core/
│   │   ├── config.py                      # Pydantic Settings (env-based)
│   │   ├── database.py                    # SQLAlchemy engine, SessionLocal, Base, get_db
│   │   ├── logging.py                     # SensitiveDataFilter (redacts Bearer, TeleCRM, SMTP, WA keys)
│   │   └── timezone.py                    # Asia/Kolkata (IST) & UTC helpers
│   ├── models/                            # SQLAlchemy ORM models (no existing User model)
│   │   ├── assignee.py                    # Table: assignees
│   │   ├── campaign.py                    # Table: campaigns
│   │   ├── communication_log.py           # Tables: communication_logs, imap_sync_state
│   │   ├── lead.py                        # Table: leads
│   │   ├── lead_status_history.py         # Table: lead_status_history
│   │   ├── organic_sync_run.py            # Table: organic_sync_runs
│   │   ├── status_mapping.py              # Table: status_mappings
│   │   └── sync_run.py                    # Table: sync_runs
│   ├── scheduler/
│   │   └── sync_scheduler.py              # APScheduler: 6h TeleCRM/Organic sync + 30s IMAP polling
│   ├── schemas/                           # Pydantic v2 response/request models
│   └── services/
│       ├── analytics_service.py           # Cohort, funnel, assignee, reconciliation analytics
│       ├── communication_service.py       # Email/WhatsApp orchestration + idempotency
│       ├── email_service.py               # SMTP delivery (smtplib)
│       ├── imap_service.py                # IMAP reply polling
│       ├── inbound_service.py             # Inbound WhatsApp processing
│       ├── organic_analytics_service.py   # Organic-specific analytics
│       ├── organic_sync_service.py        # Organic TeleCRM sync
│       ├── status_service.py              # Canonical status normalization cache
│       ├── telecrm_client.py              # TeleCRM API client
│       ├── telecrm_sync_service.py        # Campaign TeleCRM sync
│       ├── whatsapp_service.py            # HTTP client for Baileys WhatsApp bridge
│       └── export/                        # PDF, DOCX, XLSX, CSV exporters
└── tests/                                 # Pytest suite (SQLite in-memory fixtures)
```

---

## 3. Frontend Folder and Component Structure

```
frontend/src/
├── main.tsx                               # React root
├── App.tsx                                # QueryClientProvider, DashboardContent, URL routing, modals/drawers
├── index.css                              # Tailwind + dark theme scrollbar
├── tokens.ts                              # Design tokens (#0B0E14, #12151D, #5B8DEF, #3DD68C, #F0655B)
├── services/
│   ├── api.ts                             # Fetch wrapper (API_BASE = '/api')
│   └── exportService.ts                   # Blob download handler + Toast pub/sub
├── types/
│   ├── dashboard.ts
│   └── communication.ts
└── components/
    ├── Navbar.tsx                         # Top nav tabs, campaign selector, sync controls
    ├── CampaignSelector.tsx
    ├── DataFlowScene.tsx                  # Three.js ambient header canvas
    ├── KpiCards.tsx
    ├── CurrentStatusDonut.tsx
    ├── CreatedOnCohortTable.tsx
    ├── StatusTrendChart.tsx
    ├── StatusTransitionChart.tsx
    ├── ExecutiveFunnel.tsx
    ├── CohortAnalysisTable.tsx
    ├── DataIntegrityPanel.tsx
    ├── ReconciliationPanel.tsx
    ├── AssigneePerformancePage.tsx        # Assignee summary, cards, comparison, detail drawer
    ├── OrganicLeadsPage.tsx               # Independent Organic Leads module
    ├── OrganicLeadDrilldownModal.tsx
    ├── OrganicLeadDetailDrawer.tsx        # Read-only organic lead detail drawer
    ├── LeadDrilldownModal.tsx             # Campaign lead drilldown modal
    ├── LeadDetailDrawer.tsx               # Campaign lead detail drawer + Send Email / Send WhatsApp + History
    ├── SendEmailModal.tsx
    ├── SendWhatsAppModal.tsx
    ├── ExportButton.tsx
    └── Toast.tsx
```

---

## 4. Existing Database Tables and Relationships

Current Alembic head revision: `c6d7e8f9a0b1` (`2026_12_22_2345-c6d7e8f9a0b1_add_organic_sync_counters.py`).

| Table | Purpose | Key Relationships |
| --- | --- | --- |
| `campaigns` | Facebook campaigns from TeleCRM | 1:N → `leads` |
| `assignees` | TeleCRM sales assignees (NOT login users) | 1:N → `leads` |
| `leads` | Campaign & organic leads (`ck_leads_organic_without_campaign`) | N:1 → `campaigns`, N:1 → `assignees`, 1:N → `lead_status_history` |
| `lead_status_history` | Immutable chronological status transitions (`event_hash` unique) | N:1 → `leads`, N:1 → `campaigns` |
| `status_mappings` | Raw → canonical status normalization table | Standalone |
| `sync_runs` | Campaign/workspace sync audit counters | Standalone |
| `organic_sync_runs` | Organic-only sync audit counters | Standalone |
| `communication_logs` | Outbound & inbound Email/WhatsApp messages (`idempotency_key` unique) | N:1 → `leads` |
| `imap_sync_state` | Last processed IMAP UID per mailbox | Standalone |

> **Important distinction:** `assignees` stores TeleCRM sales rep metadata synced from TeleCRM APIs. It is **not** an authentication table and has no passwords, roles, or login state. We therefore create new dedicated auth/RBAC tables (`users`, `user_sessions`, `auth_audit_logs`) without modifying `assignees` or any existing table.

---

## 5. Existing API Endpoints Relevant to Auth & Permissions

Prior to this implementation, **every** public `/api/*` endpoint (except `POST /api/communicate/inbound/whatsapp`) had **no user authentication or role check**.

| Area | Endpoints | Sensitivity |
| --- | --- | --- |
| Health | `GET /api/health`, `GET /api/ready` | Public |
| Campaigns & Metadata | `GET /api/campaigns`, `/api/campaigns/{id}`, `/api/campaign`, `/api/campaign/all`, `/api/statuses` | Analytics Read |
| Dashboard Analytics | `GET /api/dashboard/{summary,created-on-cohorts,status-trends,status-transitions,cohorts,funnel,integrity,current-status,reconciliation,assignees,assignees/{id},assignees/{id}/status,assignees/{id}/cohorts,assignees/{id}/transitions}`, `GET /api/analytics/assignee`, `GET /api/reconciliation/*` | Analytics Read |
| Assignee Lead PII | `GET /api/dashboard/assignees/{id}/leads` | Admin / Super Admin |
| Leads PII & Timeline | `GET /api/leads`, `GET /api/leads/{id}`, `GET /api/leads/{id}/timeline` | Admin / Super Admin |
| Organic Analytics | `GET /api/organic/{summary,status-distribution,cohorts,reconciliation,sync/status}` | Analytics Read |
| Organic Lead PII | `GET /api/organic/leads`, `GET /api/organic/leads/{id}` | Admin / Super Admin |
| Sync & Demo Triggers | `GET /api/sync/status` (Analytics Read); `POST /api/sync/run`, `POST /api/sync/seed-demo`, `POST /api/organic/sync` | Admin / Super Admin |
| Communications | `GET /api/leads/communicate/{templates,health}`, `GET /api/leads/{id}/communicate`, `POST /api/leads/{id}/communicate/{email,whatsapp}`, `POST /api/leads/{id}/communicate/whatsapp/{log_id}/retry` | Admin / Super Admin |
| Inbound Webhook | `POST /api/communicate/inbound/whatsapp` | `X-Inbound-Secret` header (Docker-internal, blocked in Nginx) |
| Exports | `overview`, `cohorts`, `historical-snapshot`, `assignees`, `reconciliation`, `current-status`, `organic`, `organic-cohorts` (Analytics Read); `leads`, `organic-leads`, `status-changes`, `sync-monitor` | Admin / Super Admin for lead/audit exports |
| Debug Lineage | `GET /api/debug/status-lineage`, `GET /api/debug/current-status-lineage` | Super Admin only (also blocked when `ENVIRONMENT=production`) |

---

## 6. Existing Authentication Mechanisms

- **User authentication:** None existed. No `User` model, no login/register endpoints, no password hashing, no session/JWT handling, no frontend auth context or login screen.
- **Service-to-service auth (preserved unchanged):**
  - WhatsApp Bridge inbound webhook: `X-Inbound-Secret` validated via `hmac.compare_digest` against `INBOUND_WEBHOOK_SECRET` (returns `503` if unconfigured, `401` if invalid). Nginx explicitly returns `403` for `/api/communicate/inbound/`.
  - WhatsApp Bridge outbound calls: `WHATSAPP_BRIDGE_API_KEY` sent via `WHATSAPP_BRIDGE_HEADER_NAME`.
  - TeleCRM API calls: `TELECRM_ACCESS_TOKEN` Bearer header.

---

## 7. Existing Communication Workflows

- **Outbound Email (`routes_communicate.py` → `communication_service.send_lead_email` → `email_service.py`):** Resolves lead email from PostgreSQL, enforces `idempotency_key`, writes `communication_logs` row (`PENDING` → `SENT`/`FAILED`), sends via SMTP (`smtplib`).
- **Outbound WhatsApp (`routes_communicate.py` → `communication_service.send_lead_whatsapp` → `whatsapp_service.py`):** Resolves lead phone from PostgreSQL, normalizes to E.164, enforces `idempotency_key`, POSTs to Baileys bridge (`WHATSAPP_BRIDGE_URL` + `WHATSAPP_BRIDGE_SEND_ENDPOINT`), writes `communication_logs` (`SENT`/`UNKNOWN`/`FAILED`). Explicit retry allowed only on definitively `FAILED` logs (`POST .../retry`).
- **Inbound WhatsApp (`routes_inbound.py` → `inbound_service.py`):** Bridge forwards incoming messages to Docker-internal `/api/communicate/inbound/whatsapp` authenticated by `X-Inbound-Secret`. Deduplicates via `inbound_whatsapp_<provider_message_id>`.
- **Inbound Email (`scheduler/sync_scheduler.py` → `imap_service.py`):** Background job polls IMAP every `IMAP_POLL_INTERVAL_SECONDS` (default 30s) and tracks `imap_sync_state.last_seen_uid`.
- **UI entry point:** `LeadDetailDrawer.tsx` renders **Send Email**, **Send WhatsApp**, retry button, and Communication History.

All communication services, payload formats, provider integrations, and webhook authentication remain untouched; only FastAPI RBAC dependencies and frontend visibility guards are added.

---

## 8. Proposed RBAC Architecture

### Roles & Account Statuses

- **Roles (`UserRole`):** `SUPER_ADMIN`, `ADMIN`, `ASSIGNEE` (or `NULL` while `PENDING`).
- **Account Statuses (`AccountStatus`):** `PENDING`, `ACTIVE`, `REJECTED`, `SUSPENDED`.
- **Constraint:** An `ACTIVE` account must have a non-null role. New self-registered accounts always receive `account_status = 'PENDING'` and `role = NULL`.

### Authentication & Session Flow

- **Password hashing:** `bcrypt` (cost 12) stored exclusively in `users.password_hash`.
- **Sessions:** Opaque 256-bit cryptographically random session tokens; only SHA-256 hash stored in `user_sessions.token_hash`. Delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie `telecrm_session` (plus Bearer token support for programmatic API testing).
- **CSRF protection:** Double-submit cookie (`telecrm_csrf`) + `X-CSRF-Token` header verified on all cookie-authenticated mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`).
- **Instant revocation:** Logout, account suspension, and password change revoke affected rows in `user_sessions`. Every request reads `users.account_status`, `users.role`, and `users.must_change_password` from PostgreSQL.
- **Brute-force protection:** Thread-safe sliding-window rate limiter on `/api/auth/login` and `/api/auth/register` returning HTTP `429` with `Retry-After`.
- **Pending user login:** Valid credentials for a `PENDING` user establish a restricted session that can only access `/api/auth/me` and `/api/auth/logout` (all CRM/admin endpoints return `403`).
- **Initial Super Admin bootstrap:** Idempotent CLI command `python -m app.scripts.bootstrap_super_admin` reading `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_INITIAL_PASSWORD`, and `SUPER_ADMIN_FULL_NAME` from environment variables. Sets `must_change_password = True`. Never promotes an existing account or overwrites an existing super admin's password.

### Centralized FastAPI Dependencies (`backend/app/core/deps.py`)

- `get_authenticated_user`: Validates session cookie or Bearer token, checks expiry/revocation, validates CSRF for cookie mutations.
- `require_approved_user`: Requires `ACTIVE` status, non-null role, and `must_change_password == False`.
- `require_dashboard_read_access`: Allows `SUPER_ADMIN`, `ADMIN`, `ASSIGNEE`.
- `require_admin_or_super_admin`: Allows `SUPER_ADMIN`, `ADMIN` (denies `ASSIGNEE` with `403`).
- `require_super_admin`: Allows `SUPER_ADMIN` only (denies `ADMIN` and `ASSIGNEE` with `403`).

### Permission Matrix

| Capability | SUPER_ADMIN | ADMIN | ASSIGNEE | PENDING | Unauthenticated |
| --- | :---: | :---: | :---: | :---: | :---: |
| Register / Login / Logout | Yes | Yes | Yes | Login (restricted) | Yes |
| View Own Status (`/api/auth/me`) | Yes | Yes | Yes | Yes | No (401) |
| Dashboard Analytics & Reconciliation | Yes | Yes | Yes | No (403) | No (401) |
| Aggregate Exports (PDF/CSV/DOCX/XLSX) | Yes | Yes | Yes | No (403) | No (401) |
| View Leads / Organic Leads / Lead PII | Yes | Yes | No (403) | No (403) | No (401) |
| Export Leads / Organic Leads / Sync Audit | Yes | Yes | No (403) | No (403) | No (401) |
| Trigger TeleCRM / Organic Sync | Yes | Yes | No (403) | No (403) | No (401) |
| Send Email / Send WhatsApp / Retry | Yes | Yes | No (403) | No (403) | No (401) |
| View Communication History | Yes | Yes | No (403) | No (403) | No (401) |
| View / Manage Users & Audit Logs | Yes | No (403) | No (403) | No (403) | No (401) |
| Approve / Reject / Change Role / Suspend / Restore | Yes | No (403) | No (403) | No (403) | No (401) |

---

## 9. Files to Create and Modify

### Backend — New Files
- `backend/app/models/user.py` (`User`, `UserSession`, `AuthAuditLog`, enums)
- `backend/app/schemas/auth.py` (login, register, change password, user response, admin user management & audit log schemas)
- `backend/app/core/security.py` (bcrypt hashing, password strength validation, token generation/hashing, sliding-window rate limiter)
- `backend/app/core/deps.py` (centralized RBAC dependencies + cookie/CSRF helpers)
- `backend/app/services/auth_service.py` (registration, login, logout, password change, audit logging, session management)
- `backend/app/services/admin_user_service.py` (listing/filtering/pagination, approve, reject, change role, suspend, restore, audit logs)
- `backend/app/api/routes_auth.py` (`/api/auth/*`)
- `backend/app/api/routes_admin_users.py` (`/api/admin/*`)
- `backend/app/scripts/__init__.py` & `backend/app/scripts/bootstrap_super_admin.py` (idempotent CLI bootstrap)
- `backend/alembic/versions/2026_12_26_2130-d7e8f9a0b1c2_add_rbac_auth_tables.py`
- `backend/tests/test_rbac_auth.py` (comprehensive auth, bootstrap, RBAC, security & audit tests)

### Backend — Modified Files
- `backend/requirements.txt` (add `bcrypt`, `email-validator`)
- `backend/app/core/config.py` (add auth/session/bootstrap settings)
- `backend/app/core/logging.py` (mask bootstrap password, cookie/CSRF/session tokens)
- `backend/app/models/__init__.py` (export `User`, `UserSession`, `AuthAuditLog`)
- `backend/app/main.py` (register `auth_router` and `admin_users_router`; restrict CORS `allow_headers` / `expose_headers` cleanly)
- `backend/app/api/routes_campaign.py` (add `require_dashboard_read_access`)
- `backend/app/api/routes_dashboard.py` (add `require_dashboard_read_access`, `require_admin_or_super_admin` on assignee leads)
- `backend/app/api/routes_analytics.py` (add `require_dashboard_read_access`)
- `backend/app/api/routes_reconciliation.py` (add `require_dashboard_read_access`, `require_super_admin` on debug routes)
- `backend/app/api/routes_organic.py` (add `require_dashboard_read_access`, `require_admin_or_super_admin` on leads & sync)
- `backend/app/api/routes_leads.py` (add `require_admin_or_super_admin`)
- `backend/app/api/routes_communicate.py` (add `require_admin_or_super_admin`)
- `backend/app/api/routes_sync.py` (add `require_dashboard_read_access` on status, `require_admin_or_super_admin` on run/seed)
- `backend/app/api/routes_export.py` (add `require_dashboard_read_access` on aggregate reports, `require_admin_or_super_admin` on leads/organic-leads/status-changes/sync-monitor)
- Existing API test fixtures updated to authenticate properly (never weakening security)

### Frontend — New Files
- `frontend/src/types/auth.ts`
- `frontend/src/context/AuthContext.tsx`
- `frontend/src/components/auth/LoginPage.tsx`
- `frontend/src/components/auth/RegisterPage.tsx`
- `frontend/src/components/auth/PendingApprovalPage.tsx`
- `frontend/src/components/auth/ForcePasswordChangePage.tsx`
- `frontend/src/components/admin/UserAccessManagementPage.tsx`

### Frontend — Modified Files
- `frontend/src/services/api.ts` (cookies, CSRF header, 401 handler, auth & admin API methods)
- `frontend/src/services/exportService.ts` (cookies on export fetch)
- `frontend/src/components/Navbar.tsx` (role-aware tabs, User Access Management tab for SUPER_ADMIN, user profile menu)
- `frontend/src/components/LeadDetailDrawer.tsx` (hide communication actions if not permitted)
- `frontend/src/components/OrganicLeadsPage.tsx` (disable lead drilldown & sync controls for ASSIGNEE)
- `frontend/src/App.tsx` (wrap with AuthProvider, gate dashboard rendering/queries, role-based drilldown & navigation guards)

### Configuration — Modified Files
- `.env.example`, `backend/.env.example`, `docker-compose.yml` (add non-secret placeholder env vars for auth & bootstrap super admin)

---

## 10. Database Migration Plan

- Single additive Alembic migration `d7e8f9a0b1c2` revising `c6d7e8f9a0b1`.
- Creates `users`, `user_sessions`, and `auth_audit_logs` with indexes, foreign keys, and check constraints.
- Uses `sa.inspect(conn)` idempotency checks matching the repository convention.
- Zero modifications or drops to any existing CRM table or volume.
- `downgrade()` cleanly drops `auth_audit_logs`, `user_sessions`, and `users` in reverse dependency order.

---

## 11. Security Decisions

1. **No hardcoded credentials** anywhere in source code, migrations, frontend, or Git.
2. **bcrypt (cost 12)** password hashing; plaintext passwords never stored, logged, or returned.
3. **Server-side hashed opaque sessions** (`user_sessions.token_hash`) with `HttpOnly` + `SameSite=Lax` + `Secure` (prod) cookies and instant revocation on logout/suspension/password change.
4. **Double-submit CSRF protection** on cookie-authenticated mutating requests.
5. **Strict server-side RBAC** on every route; frontend hiding is purely UX.
6. **Assignee PII isolation**: `ASSIGNEE` cannot fetch lead lists, lead details, organic lead lists, communication history, or trigger email/WhatsApp/sync/lead exports.
7. **Self-approval & super-admin protection**: No self-approval/rejection/role-change/suspension; no public API to create/promote `SUPER_ADMIN`; `SUPER_ADMIN` accounts cannot be modified/suspended via API.
8. **Mandatory first-login password change** (`must_change_password = True`) enforced server-side for the bootstrapped super admin.
9. **Audit trail** for registration, bootstrap, login success/failure, logout, password change, approval, rejection, role change, suspension, and restoration.
10. **Rate limiting** on login and registration endpoints against brute-force attacks.

---

## 12. Testing & Deployment Plan

- **Backend tests:** Run full existing `pytest` suite + new `backend/tests/test_rbac_auth.py` covering auth lifecycle, bootstrap idempotency, all three roles, pending/rejected/suspended enforcement, forced password change, direct-API RBAC bypass attempts, CSRF checks, rate limiting, and audit log generation.
- **Migration validation:** Test `alembic upgrade head`, `alembic downgrade -1`, and `alembic upgrade head` against a temporary SQLite database.
- **Frontend verification:** Run `npx tsc --noEmit` and `npm run build` in `frontend/`.
- **Deployment safety:** No automatic production deploy, no `docker compose down -v`, no overwriting `.env`. Deliver exact step-by-step build, migration, bootstrap, and rollback commands in the final report.
