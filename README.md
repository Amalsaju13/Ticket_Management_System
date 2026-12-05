# UrbanVault Facility Ticketing System

A production-minded full-stack ticket creation and 2-step handling application built with **React**, **Material UI**, **Python**, **Django**, **Django REST Framework**, **PostgreSQL**, **Redis**, and **Celery**.

---

## 1. Prerequisites

- **Docker & Docker Compose** (recommended for running the full stack: PostgreSQL, Redis, Django API, Celery worker, and React/Nginx frontend)
- For local non-Docker execution/testing:
  - Python 3.10+
  - Node.js 20+ and npm

---

## 2. Quick Start (Docker Compose)

1. Copy the safe environment template (and optionally customize passwords/secrets):

```bash
cp .env.example .env
```

2. Build and start all services (`db`, `redis`, `backend`, `celery`, `frontend`):

```bash
docker compose up --build
```

The `backend` container automatically runs:
- `python manage.py migrate --noinput`
- `python manage.py seed_data` (idempotent organizational & ticket seeding)
- `python manage.py collectstatic --noinput`
- `gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 3`

3. Access the application:
- **Frontend UI:** http://localhost:5173
- **Backend API:** http://localhost:8000/api/
- **Health Check:** http://localhost:8000/api/health/

---

## 3. Local Development Setup (Without Docker)

### Backend

```bash
cd backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Configure PostgreSQL & Redis env vars (or set USE_SQLITE=true for quick local evaluation)
python manage.py migrate
python manage.py seed_data
python manage.py runserver 0.0.0.0:8000
```

Start the Celery worker in a separate terminal:

```bash
cd backend
celery -A config worker -l info --concurrency=2
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

---

## 4. Seeded Accounts & Switching Roles

Use the **Account Switcher** in the top-right header bar to switch between seeded accounts. Every switch authenticates via standard JWT login (`POST /api/auth/login/`), and all ticket visibility and action rules are enforced strictly on the backend.

| Username | Display Label | Role | Scope |
| :--- | :--- | :--- | :--- |
| `chaitanya` | Chaitanya M (Client POC) | `CLIENT_POC` | Client: `Harness` (`Harness-1317`, floors `1F, 2F, 3F`) |
| `priya` | Priya Sharma (Client POC) | `CLIENT_POC` | Client: `Acme Tech` (`Acme-204`, single floor `4F`) |
| `rohan` | Rohan Verma (Client POC) | `CLIENT_POC` | Client: `FinStack` (`FinStack-501`, floors `5F, 6F`) |
| `chandan` | Chandan S (Facility Manager) | `FACILITY_MANAGER` | Property: `UrbanVault Indiranagar` |
| `sneha` | Sneha Rao (Facility Manager) | `FACILITY_MANAGER` | Property: `UrbanVault Koramangala` |
| `dhananjaya` | Dhananjaya Murthy (Technical Manager) | `DEPT_POC` | Department: `Technical` |
| `abdul` | Abdul Rahman (IT Manager) | `DEPT_POC` | Department: `IT` |
| `meera` | Meera Nair (Housekeeping Manager) | `DEPT_POC` | Department: `Housekeeping` |
| `prakash` | Prakash Kumar (Technician) | `WORKER` | Department: `Technical` |
| `vikram` | Vikram Singh (Senior Technician) | `WORKER` | Department: `Technical` |
| `karthik` | Karthik Raj (IT Technician) | `WORKER` | Department: `IT` |
| `suresh` | Suresh Babu (Facility Attendant) | `WORKER` | Department: `Housekeeping` |

> Demo password for seeded accounts defaults to `DemoPass@123` (configurable via `DEMO_ACCOUNT_PASSWORD` / `VITE_DEMO_PASSWORD` in `.env`).

---

## 5. Automated Test Commands

### Backend Tests (Django + DRF + Celery)

```bash
cd backend
# Against PostgreSQL (recommended) or with USE_SQLITE=true
USE_SQLITE=true python manage.py test tickets.tests -v 2
```

Covers:
1. Full 2-step ticket lifecycle (`CREATED` + `AUTO_ASSIGNED` -> `WORKER_ASSIGNED` -> `STATUS_CHANGED` -> `RESOLVED`), department forwarding validation, and invalid state transition rejection (`409 Conflict`).
2. JWT authentication, backend role isolation (Clients, Facility Managers, Department POCs, Workers), and backend action permission enforcement (`401`/`403`/`404`).
3. Celery async notification task idempotency (duplicate delivery deduplication) and retry/failure handling (`PENDING` -> `SENT` on retry, `FAILED` after exhausting `max_retries`).
4. Pagination, filtering, sorting, and N+1 query avoidance (`assertNumQueries(4)`).

### Frontend Tests (Vitest + React Testing Library)

```bash
cd frontend
npm test
```

Covers:
1. Paginated ticket list rendering and role-aware `Create New Ticket` visibility.
2. `CreateTicketDialog` Quick Issues autofill, multi-floor validation, and single-submit enforcement.
3. `ActionRequiredPanel` CTA rendering for Department POC (`Assign Worker`, `Change Department`) and Assigned Worker (`Submit Assessment` with all 3 options).

---

## 6. API Endpoints

All endpoints (except `health`, `login`, `token/refresh`, and `demo-accounts`) require `Authorization: Bearer <access_token>`.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health/` | Service liveness check |
| `POST` | `/api/auth/login/` | Authenticate with username/password, returns JWT access/refresh + user |
| `POST` | `/api/auth/token/refresh/` | Refresh JWT access token |
| `GET` | `/api/auth/me/` | Current authenticated user profile & `can_create_ticket` |
| `GET` | `/api/auth/demo-accounts/` | List seeded demo accounts (no credentials exposed) |
| `GET` | `/api/tickets/meta/` | Form options, quick issues by client history, departments, workers, filters |
| `GET` | `/api/tickets/` | Paginated listing (`tab`, `page`, `search`, `client_id`, `department_id`, `facility_manager_id`, `status`, `sort`) |
| `POST` | `/api/tickets/` | Create ticket (Client POC, Facility Manager, Dept POC only; auto-assigns Dept POC) |
| `GET` | `/api/tickets/{id}/` | Ticket detail + activity timeline + `available_actions` + async notification log |
| `POST` | `/api/tickets/{id}/assign-worker/` | Dept POC assigns worker (`PENDING_ASSIGNMENT` -> `PENDING_ASSESSMENT`) |
| `POST` | `/api/tickets/{id}/change-department/` | Dept POC forwards ticket to another department with mandatory note |
| `POST` | `/api/tickets/{id}/submit-assessment/` | Assigned Worker submits assessment (`PENDING_ASSESSMENT` -> `PENDING_POC_REVIEW`) |
| `POST` | `/api/tickets/{id}/resolve/` | Client POC marks ticket resolved (`-> RESOLVED`, moves to Closed tab) |
| `POST` | `/api/tickets/{id}/comments/` | Post comment to ticket activity timeline |

### Consistent Error Response Format

All 4xx/5xx API errors return a unified structure via `tickets.exceptions.custom_exception_handler`:

```json
{
  "error": {
    "code": "invalid_state_transition",
    "message": "Cannot assign a worker when ticket status is 'Pending Department POC Review'.",
    "details": {}
  }
}
```

---

## 7. Data Model & Database Design

- **`User` (custom `AbstractUser`)**: Stores `role` (`CLIENT_POC`, `FACILITY_MANAGER`, `DEPT_POC`, `WORKER`), `display_title`, optional `department` FK, and optional `client` FK.
- **`Department`**: Organizational unit (`Technical`, `IT`, `Housekeeping`) with a designated `poc` (`User`).
- **`Property`**: Managed building (`UrbanVault Indiranagar`, `UrbanVault Koramangala`) with `facility_manager` (`User`).
- **`Client` & `ClientOffice`**: Maps a client company to a `Property` and `floors` JSON list; enforces `UniqueConstraint(fields=["client", "name"])`.
- **`IssueType`**: Maps standardized issue titles to their owning `Department` and marks default quick issues.
- **`Ticket`**: Core entity linking `client_office`, `concerned_department`, `concerned_facility_manager`, `assigned_dept_poc`, `assigned_worker`, and `created_by`.
  - **Constraints**: `chk_ticket_valid_status` (`status` in enum values) and `chk_ticket_resolved_timestamp` (`RESOLVED` requires non-null `resolved_at`).
  - **Justified Indexes**:
    - `idx_ticket_status_created (status, -created_at)`: Accelerates `Open Tickets` / `Closed Tickets` tab queries and default newest-first pagination.
    - `idx_ticket_dept_status (concerned_department, status)`: Accelerates Department POC scoped inbox queries.
    - `idx_ticket_fm_status (concerned_facility_manager, status)`: Accelerates Facility Manager scoped views.
    - `idx_ticket_worker_status (assigned_worker, status)`: Accelerates Worker assigned-ticket queries.
    - `idx_ticket_office_created (client_office, -created_at)`: Accelerates Client visibility and Quick Issues history lookups.
- **`TicketActivity`**: Immutable audit trail for both workflow actions (`CREATED`, `AUTO_ASSIGNED`, `WORKER_ASSIGNED`, `DEPARTMENT_CHANGED`, `STATUS_CHANGED`, `RESOLVED`) and `COMMENT` events, enabling the `All | Actions | Comments` filter tabs.
- **`NotificationDelivery`**: Tracks Celery async notification/audit tasks with a unique `idempotency_key`, `attempts`, `status`, and `last_error`.

---

## 8. Engineering Depth Choices

All four depth dimensions were implemented cleanly:

1. **Audit History (`TicketActivity`)**: Every state transition, department handoff, technician assignment, and comment appends a structured `TicketActivity` snapshot (`actor_label`, `from_value`, `to_value`, `note`, `metadata`, `created_at`).
2. **Atomic Database Transactions (`transaction.atomic` + `transaction.on_commit`)**: Ticket creation and every state transition acquire row locks (`select_for_update()`) inside `transaction.atomic()` so Ticket updates and `TicketActivity` inserts commit or roll back together. Celery tasks are queued only inside `transaction.on_commit()` so workers never read uncommitted rows.
3. **Query Optimization**: `get_visible_tickets_queryset()` eagerly joins all related FKs via `select_related(...)`, and `TicketViewSet.retrieve` prefetches `activities` (with `actor`) and `notifications` via `prefetch_related(Prefetch(...))`. Verified with `assertNumQueries(4)` for an entire paginated list response (open count, closed count, page count, and 1 joined SELECT).
4. **Structured Logging**: `tickets.services`, `tickets.views`, and `tickets.tasks` log operational metadata (`ticket_code`, `actor_id`, `role`, `dept`, `idempotency_key`, `attempts`) without logging passwords, tokens, or sensitive payload fields.

---

## 9. Celery & Redis Design (Retry, Failure Handling & Idempotency)

- **Operation**: `process_ticket_event_task` dispatches simulated downstream notifications/audit processing on ticket creation, worker assignment, department handoff, assessment submission, and resolution.
- **Retry & Failure Handling**: Configured with `acks_late=True`, `CELERY_TASK_REJECT_ON_WORKER_LOST=True`, and `max_retries=3`. Transient exceptions trigger exponential backoff (`2^(retries+1)` seconds). If retries are exhausted, `NotificationDelivery.status` is marked `FAILED` with `last_error` persisted for inspection/re-drive.
- **Duplicate Execution / Idempotency**: Each event passes a deterministic `idempotency_key` (`ticket:<id>:activity:<id>:<event_type>`), backed by a database `UNIQUE` constraint on `NotificationDelivery.idempotency_key` and `select_for_update()`. If Celery redelivers an already-`SENT` task (e.g., worker crash after dispatch before ack), the task detects `status == SENT` and safely returns `skipped_duplicate` without re-sending.

---

## 10. Architecture Decisions, Assumptions & Limitations

### Assumptions
- **Issue-to-Department Mapping**: Each `IssueType` maps to one `Department`. Custom free-text issues fall back to a user-selected department (or `Technical` by default) so auto-assignment always succeeds.
- **Worker Creation Restriction**: Following the wireframe (where Worker views lack `Create New Ticket`), `WORKER` accounts are prevented from creating tickets on both backend (`403`) and frontend.
- **Department Forwarding Visibility**: When a Department POC executes `Change Department`, ownership transfers immediately to the new Department POC; the previous Department POC stops seeing the ticket in their scoped inbox.
- **2-Step Scope**: Per the wireframe note, the handling flow stops at `Pending Department POC Review` after technician assessment (with Client still able to click `Mark Resolved` at any open stage).

### Limitations & Future Improvements
- **Real Notification Channels & Outbox Poller**: Replace `simulate_notification_dispatch` with SES/Slack/WebPush adapters and add a periodic Celery Beat outbox sweeper to recover tasks if Redis was unreachable during `transaction.on_commit`.
- **Multi-Issue Tickets**: Currently stores one primary issue per ticket (`issue_title`); supporting multiple issues across departments could split into sub-tickets.
- **Real-time Updates**: Add WebSockets (Django Channels) or short-polling on ticket detail so assignees see live activity updates without refreshing.
- **Actual Time Spent**: ~3.5 hours (architecture & relational modeling, DRF APIs + Celery tasks, React + MUI frontend, Docker Compose, automated tests, and documentation).

---

## 11. AWS Production Deployment Note

- **Compute (API & Celery Workers)**:
  - Run the Django/Gunicorn API container on **AWS ECS (Fargate)** behind an **Application Load Balancer (ALB)** with HTTPS termination via **ACM**.
  - Run the Celery worker (`celery -A config worker`) as a separate **ECS Fargate service** using the same container image, isolated from HTTP traffic.
- **Database & Cache/Broker**:
  - **Amazon RDS for PostgreSQL** (Multi-AZ for automatic failover, automated snapshots, encrypted at rest with KMS).
  - **Amazon ElastiCache for Redis** (Replication Group with Multi-AZ failover) as the Celery broker and result backend.
- **Configuration & Secrets Management**:
  - Non-sensitive configuration (`DJANGO_ALLOWED_HOSTS`, `CELERY_BROKER_URL`, `LOG_LEVEL`) via ECS Task Definition environment variables / SSM Parameter Store.
  - Sensitive credentials (`DJANGO_SECRET_KEY`, RDS password, JWT signing keys) stored in **AWS Secrets Manager** and injected securely into ECS task definitions via IAM execution roles (`secrets` block).
- **Static & Media Handling**:
  - Host the built React SPA on **Amazon S3** served globally via **Amazon CloudFront** (routing `/api/*` to the ALB origin and `/*` to S3 with SPA fallback).
  - Serve Django admin static assets via **WhiteNoise** or S3 + CloudFront, and store any future user attachments in a private **S3 bucket** accessed via short-lived pre-signed URLs.
- **Scaling**:
  - **API ECS Service**: Target-tracking auto-scaling on ALB `RequestCountPerTarget` and CPU/Memory utilization.
  - **Celery Worker Service**: Auto-scale ECS tasks based on a custom CloudWatch metric publishing Redis queue depth (`LLEN celery`).
- **Monitoring & Failure Recovery**:
  - Ship structured JSON logs to **Amazon CloudWatch Logs** with metric filters/alarms on 5xx spikes and `FAILED` notification logs.
  - Enable **RDS Multi-AZ** + PITR backups, **ALB health checks** (`/api/health/`), **ECS deployment circuit breakers** for automatic bad-deploy rollback, and a **Celery Dead-Letter / Failed Delivery alert** (SNS -> Slack/PagerDuty) backed by `NotificationDelivery(status=FAILED)`.

---

## 12. AI-Assisted Development Disclosure

- **Tools Used**: Google Antigravity AI coding assistant.
- **How It Supported the Work**: Assisted with scaffolding the Django/DRF project layout, relational model constraints/indexes, React + Material UI wireframe implementation, Docker Compose setup, and drafting/running automated backend and frontend unit tests. All architecture decisions, state transition rules, permission checks, and test assertions were reviewed and verified directly against the assignment brief and wireframe.
