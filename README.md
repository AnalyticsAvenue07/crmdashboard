# 🚀 TeleCRM Campaign Intelligence & Historical Analytics System

A production-grade, enterprise dynamic analytics dashboard and cohort intelligence system for TeleCRM.

Strictly targets and isolates the campaign:
`AA | Lead | TN | GenAI + Data Analytics | Sep 01`

---

## 🌟 Key Architecture & Highlights

- **Created-On Cohort Engine**: Tracks lead status distribution and progression by creation date in `Asia/Kolkata` with real-time status transitions.
- **Mathematical Invariant & Conservation Law**:
  $$\sum_{\text{status}} \text{count}(\text{status}) = \text{total campaign leads}$$
  Guarantees zero double-counting and full mathematical auditability.
- **Official TeleCRM Sync API Client**:
  - Endpoint: `POST https://next.telecrm.in/autoupdate/v2/enterprise/{ENTERPRISE_ID}/lead/search`
  - Authentication: `Authorization: Bearer <TOKEN>` (strictly isolated to backend; never exposed to React or logs)
  - Exponential backoff retry on 429 and 5xx errors
  - Page-by-page streaming pagination (`skip`, `limit`)
- **Deterministic Deduplication**: Event hashes (`sha256(lead_id + prev + new + timestamp)`) prevent duplicate history or leads.
- **Enterprise React SaaS UI**:
  - 9 Status KPI Cards + 4 conversion rate cards with exact formulas
  - Dynamic Created-On Cohort Status Matrix table (every cell clickable to drill down)
  - Recharts Stacked Progression Chart with custom tooltips
  - Executive Funnel & Status Transition Flow analysis
  - Assignee Performance & Distribution analytics
  - Real-time Drill-down drawer & full chronological lead timeline
  - Automated Data Integrity verification panel

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.11+, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, APScheduler, httpx |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, Recharts, Lucide Icons |
| **Database** | PostgreSQL 17 (schema with composite indexes and constraints) |
| **DevOps** | Docker, Docker Compose, Nginx |

---

## ⚡ Quick Start (Local Development)

### 1. Backend Setup
```bash
cd backend
python -m venv venv
venv\Scripts\activate  # Windows (or source venv/bin/activate on Linux/Mac)
pip install -r requirements.txt

# Run migrations
alembic upgrade head

# Start FastAPI server
uvicorn app.main:app --reload --port 8000
```
Swagger API docs available at: `http://127.0.0.1:8000/docs`

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Dashboard UI available at: `http://localhost:5173`

---

## 🧪 Automated Tests

Run the complete pytest test suite:
```bash
cd backend
pytest -v
```
Verifies:
1. **The Exact 5-Lead Scenario** (Sep 2: 5 Fresh; Sep 4: 2 Presentation Done, 1 Call Not Picked; Sep 5: no changes; Sep 6: 1 Presentation Scheduled).
2. **Same-day Multiple Transitions** (end-of-day latest status vs discrete transition activity).
3. **Campaign Isolation** (cross-campaign segregation).
4. **Timezone Boundary Consistency** (23:30 IST date mapping).
5. **Idempotency & Duplicate Run Rejection**.
6. **Late-Arriving Historical Event Reprocessing**.
7. **Health & Readiness Probes**.

---

## 🐳 Docker Deployment

```bash
docker compose up --build -d
```
Services:
- Frontend: `http://localhost`
- Backend API: `http://localhost:8000`
- PostgreSQL: `localhost:5432`
