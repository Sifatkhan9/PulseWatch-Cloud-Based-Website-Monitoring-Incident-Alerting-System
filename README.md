<div align="center">

# PulseWatch

### Cloud-Based Website Monitoring, Incident Management & Alerting Platform

A full-stack, production-oriented SaaS observability platform built with **Node.js, Express, React, MongoDB, Redis, and BullMQ** — engineered for continuous uptime monitoring, automated incident detection, asynchronous alerting, SSL/Keyword/API checks, real-time analytics, and public status pages.

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7.0-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-7.4-DC382D?style=for-the-badge&logo=redis&logoColor=white)](https://redis.io/)
[![BullMQ](https://img.shields.io/badge/BullMQ-5.x-FF5733?style=for-the-badge)](https://docs.bullmq.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

[Overview](#overview) • [Key Features](#key-features) • [Architecture](#system-architecture) • [Security & Engineering](#engineering--security-highlights) • [Tech Stack](#tech-stack) • [Getting Started](#getting-started) • [API Reference](#api-reference)

</div>

---

## Overview

Modern engineering teams depend on dozens of web applications, APIs, and microservices. When an endpoint degrades or goes offline, delayed detection leads to customer impact and SLA breaches.

**PulseWatch** solves this with a decoupled **three-tier monorepo architecture** (`frontend`, `backend`, `worker`) that separates user-facing dashboards, REST API orchestration, and distributed background health-check execution so each layer scales independently.

### Why This Project Stands Out
- **Distributed, Crash-Resilient Scheduling**: Uses **Redis + BullMQ** with atomic MongoDB lease claiming so multiple worker instances can scale horizontally without duplicate checks.
- **Defense-in-Depth Security**: Built-in **SSRF & DNS-rebinding protection** (pinned-IP connections), **AES-256-GCM encryption at rest** for API secrets, **JWT refresh-token rotation with reuse detection**, and **zero-`eval` JSON path assertions**.
- **Reliable Event-Driven Alerting**: Implements the **Transactional Outbox pattern** on top of a dedicated email queue supporting both **Resend** and **SMTP (Nodemailer)**.
- **Accurate Observability Math**: Calculates **time-based availability** (never miscounting paused/unobserved gaps as uptime) and runs MongoDB aggregation pipelines for percentiles, latency distributions, and window-clamped incident metrics.
- **Automated Test Coverage**: Includes **11 automated backend and worker integration/unit test suites** covering authentication, SSRF defense, scheduling, incidents, notifications, analytics, status pages, and advanced monitors.

---

## Key Features

### 1. Automated Uptime & Health Check Engine
- Continuous HTTP/HTTPS monitoring with configurable intervals (`30s`, `60s`, `120s`, `300s`, `600s`), custom timeouts (`1s–30s`), and custom expected HTTP status codes.
- Monotonic `performance.now()` latency measurement, `AbortController` timeouts, 64 KB bounded body reads, and redirect-chain validation (up to 5 hops with loop detection).
- On-demand **Check Now** trigger with rate limiting and historical latency visualization.

### 2. Distributed Background Monitoring (Redis + BullMQ)
- Independent worker process (`apps/worker`) decoupled from the API server.
- Distributed due-check dispatcher with atomic MongoDB leases (`monitoringLeaseId` + expiration) to prevent duplicate execution and recover automatically from worker crashes.
- Idempotent check persistence using unique partial indexes on `jobId` and exponential backoff retries for transient infrastructure errors.

### 3. Automated Incident Detection & Lifecycle Management
- Consecutive failure/recovery threshold policy (`INCIDENT_FAILURE_THRESHOLD`, `INCIDENT_RECOVERY_THRESHOLD`) to eliminate false positives from transient network blips.
- Automatic severity assignment (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), downtime duration tracking, and chronological `IncidentEvent` timelines (`INCIDENT_OPENED`, `FAILURE_CONTINUED`, `RECOVERY_DETECTED`, `INCIDENT_RESOLVED`).
- MongoDB **partial unique index** (`{ websiteId: 1 }` where `status: "OPEN"`) guarantees at most one open incident per monitor under concurrent load.

### 4. Asynchronous Email Alerting (Outbox Pattern)
- Dedicated `email-notifications` BullMQ queue isolated from health-check workers so email latency never affects monitoring cadence.
- Dual provider abstraction supporting **Resend** (default) and **SMTP via Nodemailer**, with XSS-escaped HTML + plain-text templates.
- Per-user notification preferences, delivery history logs, cooldown deduplication, and a rate-limited test-email endpoint.

### 5. Advanced Monitoring (SSL, Keyword & API)
- **SSL Certificate Monitoring**: Strict TLS verification (`rejectUnauthorized: true`), issuer/hostname/expiry inspection, and early warning alerts at **30, 14, and 7 days** before expiration.
- **Keyword Monitoring**: Size-bounded HTTP response inspection (`KEYWORD_EXISTS` / `KEYWORD_MISSING`) with optional HTML tag stripping and case sensitivity.
- **Multi-Method API Monitoring**: Supports `GET`, `POST`, `PUT`, `PATCH`, and `DELETE` with **AES-256-GCM encrypted headers/bodies**, `Content-Type` validation, latency thresholds, and safe JSON path assertions (`equals`, `notEquals`, `exists`, `notExists`, `contains`, `greaterThan`, `lessThan`).

### 6. Real-Time Analytics & CSV Export
- Time-based availability calculation (`24h`, `7d`, `30d`, `90d`, or custom UTC ranges up to 366 days) that explicitly tracks `unknownSeconds` for paused or unobserved windows.
- MongoDB aggregation pipelines (`$dateTrunc`) for average/min/max/median response times, latency bucket distributions (`<200ms`, `200–500ms`, `500–1000ms`, `>1000ms`), and side-by-side website comparison.
- Streaming CSV export with **spreadsheet formula-injection sanitization**.

### 7. Public Status Pages & Custom Domains
- Unauthenticated public status pages (`/status/:slug`) with strict DTO sanitization (zero internal URLs, user IDs, or raw stack traces exposed).
- Freshness-aware status aggregation (`OPERATIONAL`, `DEGRADED`, `PARTIAL_OUTAGE`, `MAJOR_OUTAGE`, `UNDER_MAINTENANCE`, `UNKNOWN`).
- **Redis 30s response caching** with event-driven cache invalidation on check completion, maintenance updates, or page edits.
- Scheduled maintenance windows and live **DNS TXT custom domain verification** (`_pulsewatch-verify.<domain>`).

### 8. Modern Glassmorphism SaaS Dashboard
- Built with **React 18, Vite, Tailwind CSS, Recharts, and Lucide Icons**.
- Responsive Glassmorphism UI with Light, Dark, and System theme support, protected/guest routing, interactive charts, and full CRUD workflows across 13 pages.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 18 + Vite)"]
        UI["Glassmorphism Dashboard\n& Public Status Pages"]
    end

    subgraph API["Backend API (Express.js)"]
        REST["REST API (/api/v1)\nAuth • Websites • Incidents\nAnalytics • Status Pages • Advanced"]
        SSRF["SSRF-Hardened\nHTTP / TLS Engine"]
    end

    subgraph Data["Data & Messaging Layer"]
        MONGO[("MongoDB 7.0\nUsers • Websites • Checks\nIncidents • StatusPages")]
        REDIS[("Redis 7.4\nBullMQ Queues +\nStatus Page Cache")]
    end

    subgraph Worker["Background Worker (Node.js + BullMQ)"]
        W1["Health Check Processor\n(website-health-checks)"]
        W2["Advanced Monitor Processor\n(SSL • Keyword • API)"]
        W3["Email Notification Processor\n(email-notifications)"]
    end

    subgraph External["External Services"]
        TARGETS["Monitored Websites,\nAPIs & TLS Endpoints"]
        MAIL["Resend API / SMTP"]
    end

    UI <-->|"Axios + In-Memory JWT\n+ HttpOnly Refresh Cookie"| REST
    REST <--> MONGO
    REST <--> REDIS
    REST -->|"Manual Check"| SSRF
    SSRF --> TARGETS

    REDIS <--> W1
    REDIS <--> W2
    REDIS <--> W3
    W1 <--> MONGO
    W2 <--> MONGO
    W3 <--> MONGO

    W1 -->|"Pinned-IP HTTP(S)"| TARGETS
    W2 -->|"TLS / Keyword / API"| TARGETS
    W3 -->|"Alert Emails"| MAIL
```

---

## Engineering & Security Highlights

| Domain | Implementation Detail |
| :--- | :--- |
| **Authentication** | Short-lived in-memory JWT access tokens (`15m`) + `HttpOnly` rotating refresh cookies (`7d`) stored as SHA-256 hashes in MongoDB. Presenting a revoked refresh token triggers **token family reuse detection** and revokes all sessions in that family. |
| **Authorization & CSRF** | Role-based access control (`user` / `admin`), strict per-user `userId` ownership isolation on all resources, `Origin`/`Referer` validation on cookie endpoints, `Helmet`, and `express-rate-limit`. |
| **SSRF & DNS Rebinding Defense** | Resolves all DNS records (`dns.lookup(..., { all: true })`), fails closed on private/loopback/link-local/cloud-metadata IPs (`169.254.169.254`, `10.0.0.0/8`, `127.0.0.0/8`, `::1`, `fc00::/7`), and connects via a **pinned-IP `lookup` callback** while preserving TLS SNI. |
| **Secrets Encryption** | Sensitive API monitor headers (`Authorization`, `Cookie`, `X-API-Key`) and request bodies are encrypted at rest with **AES-256-GCM** (`MONITORING_ENCRYPTION_KEY`) and never returned in API responses or logs. |
| **Safe JSON Assertions** | Custom dot/bracket path evaluator that explicitly blocks `__proto__`, `constructor`, and `prototype` — zero `eval` or `Function` execution. |
| **Concurrency Safety** | Atomic MongoDB lease claiming for scheduled checks, partial unique indexes preventing duplicate open incidents and duplicate outbox notifications, and stale/paused atomic write guards. |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, React Router v6, Tailwind CSS 3, Recharts, Axios, Lucide React |
| **Backend API** | Node.js 20+ (ESM), Express.js 4, Mongoose 8, Zod, JSON Web Tokens, bcryptjs, Helmet, Morgan, express-rate-limit |
| **Background Worker** | Node.js 20+ (ESM), BullMQ 5, ioredis, Nodemailer, Resend API |
| **Data & Infra** | MongoDB 7.0, Redis 7.4, Docker Compose, npm Workspaces |
| **Testing** | Node.js native test runner (`node --test`), Supertest |

---

## Project Structure

```text
PulseWatch/
├── apps/
│   ├── backend/                     # Express REST API server (@pulsewatch/backend)
│   │   ├── src/
│   │   │   ├── config/              # Env validation (Zod), MongoDB & Redis clients
│   │   │   ├── middleware/          # Auth, RBAC, rate limiter, CSRF origin check, error handler
│   │   │   ├── modules/
│   │   │   │   ├── auth/            # Registration, login, JWT rotation, sessions
│   │   │   │   ├── websites/        # Website CRUD, stats, pause/resume
│   │   │   │   ├── monitoring/      # SSRF-safe health check engine & check history
│   │   │   │   ├── incidents/       # Outage/recovery state machine & timelines
│   │   │   │   ├── notifications/   # Outbox pattern, Resend/SMTP, preferences
│   │   │   │   ├── analytics/       # MongoDB aggregations, availability math, CSV export
│   │   │   │   ├── status-pages/    # Public status pages, Redis cache, DNS TXT verification
│   │   │   │   ├── advanced-monitoring/ # SSL, Keyword & API monitors + AES-256-GCM
│   │   │   │   └── health/          # Live MongoDB & Redis readiness probe
│   │   │   └── utils/               # URL safety, SSRF IP validator, response timing
│   │   └── tests/                   # 9 automated integration & unit test suites
│   │
│   ├── frontend/                    # React + Vite SaaS dashboard (@pulsewatch/frontend)
│   │   └── src/
│   │       ├── components/          # Glassmorphism UI primitives, charts, modals, layouts
│   │       ├── context/             # AuthContext (silent refresh), ThemeContext
│   │       ├── pages/               # 13 pages (Dashboard, Websites, Incidents, Analytics, Status Pages, Advanced Monitoring, Settings, Auth)
│   │       └── services/            # Axios client with queued 401 refresh & domain services
│   │
│   └── worker/                      # Distributed BullMQ worker (@pulsewatch/worker)
│       ├── src/
│       │   ├── jobs/                # BullMQ queue definitions & job schedulers
│       │   ├── processors/          # Health check, advanced monitor & email processors
│       │   └── worker.js            # Graceful shutdown & worker bootstrap
│       └── tests/                   # 2 worker integration test suites
│
├── docker-compose.yml               # MongoDB 7.0 + Redis 7.4 with healthchecks
├── .env.example                     # Complete environment variable template
├── package.json                     # npm workspaces root scripts
└── recording.mp4                    # Application demo walkthrough recording
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 20.0.0` and **npm** `>= 10.0.0`
- **Docker Desktop** (recommended for MongoDB & Redis) — or local MongoDB 7+ and Redis 7+ instances

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Sifatkhan9/PulseWatch-Cloud-Based-Website-Monitoring-Incident-Alerting-System.git
cd PulseWatch-Cloud-Based-Website-Monitoring-Incident-Alerting-System
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and update the secrets for your environment:

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

> **Tip:** Generate strong random secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and a 64-character hex `MONITORING_ENCRYPTION_KEY` (32 bytes for AES-256-GCM):
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

### 3. Start MongoDB & Redis
```bash
docker compose up -d
```

### 4. Run All Three Services
Open three terminals from the project root:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend Dashboard (http://localhost:5173)
npm run dev:frontend

# Terminal 3 — Background BullMQ Worker
npm run dev:worker
```

Verify the API and database/Redis connectivity:
```bash
curl http://localhost:5000/api/v1/health
```

---

## Environment Variables

<details>
<summary><strong>Click to view full environment variable reference</strong></summary>

| Category | Variable | Default | Description |
| :--- | :--- | :--- | :--- |
| **App** | `NODE_ENV` | `development` | `development`, `test`, or `production` |
| | `PORT` | `5000` | Express API server port |
| | `FRONTEND_URL` | `http://localhost:5173` | Allowed CORS & CSRF origin |
| | `VITE_API_BASE_URL` | `http://localhost:5000/api/v1` | API base URL used by Vite frontend |
| **Data** | `MONGODB_URI` | `mongodb://127.0.0.1:27017/pulsewatch` | MongoDB connection string |
| | `REDIS_HOST` / `REDIS_PORT` | `127.0.0.1` / `6379` | Redis server connection |
| | `REDIS_PASSWORD` | *(empty)* | Optional Redis password |
| **Auth** | `JWT_ACCESS_SECRET` | *(required, 32+ chars)* | Secret for signing access tokens |
| | `JWT_REFRESH_SECRET` | *(required, distinct 32+ chars)* | Separate secret for refresh tokens |
| | `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` | `15m` / `7d` | Token lifetimes |
| | `COOKIE_SECURE` / `COOKIE_SAME_SITE` | `false` / `lax` | Refresh cookie security flags |
| | `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX` | `900000` / `20` | Auth rate limiting |
| **Workers** | `MONITORING_WORKER_CONCURRENCY` | `5` | Concurrent health-check jobs per worker |
| | `MONITORING_DISPATCH_INTERVAL` | `15000` | Due-check dispatcher interval (ms) |
| | `MONITORING_JOB_ATTEMPTS` / `MONITORING_JOB_BACKOFF_MS` | `3` / `5000` | Retry count & exponential backoff |
| **Incidents** | `INCIDENT_FAILURE_THRESHOLD` | `2` | Consecutive `DOWN` checks to open incident |
| | `INCIDENT_RECOVERY_THRESHOLD` | `2` | Consecutive `UP` checks to resolve incident |
| **Email** | `EMAIL_PROVIDER` | `resend` | `resend` or `smtp` |
| | `RESEND_API_KEY` | *(empty)* | Resend API key |
| | `EMAIL_FROM` / `EMAIL_FROM_NAME` | `alerts@pulsewatch.example.com` / `PulseWatch` | Sender address and name |
| | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | `587`, `false` | SMTP configuration when `EMAIL_PROVIDER=smtp` |
| **Advanced** | `MONITORING_ENCRYPTION_KEY` | *(64-char hex)* | 32-byte AES-256-GCM key for API secrets at rest |
| | `NOTIFICATION_COOLDOWN_MS` | `3600000` | Cooldown window for ongoing advanced alerts (ms) |

</details>

---

## API Reference

All API endpoints return a standardized JSON envelope:
```json
{
  "success": true,
  "message": "Operation successful",
  "timestamp": "2026-12-06T12:30:32.412Z",
  "data": {}
}
```

<details>
<summary><strong>Health & Authentication Endpoints</strong></summary>

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Live MongoDB & Redis health check (`200` / `503`) |
| `POST` | `/api/v1/auth/register` | Public | Register account, return access token & refresh cookie |
| `POST` | `/api/v1/auth/login` | Public | Authenticate credentials & create refresh session family |
| `POST` | `/api/v1/auth/refresh` | Refresh Cookie | Rotate refresh token (with reuse detection) & issue new access token |
| `POST` | `/api/v1/auth/logout` | Refresh Cookie | Revoke current refresh session & clear cookie |
| `POST` | `/api/v1/auth/logout-all` | Bearer Token | Revoke all active refresh sessions for user |
| `GET` | `/api/v1/auth/me` | Bearer Token | Retrieve authenticated user profile |
| `PATCH` | `/api/v1/auth/change-password` | Bearer Token | Update password & revoke all active sessions |
| `GET` | `/api/v1/auth/admin-check` | Admin Role | RBAC verification endpoint |

</details>

<details>
<summary><strong>Websites, Health Checks & Monitoring Status</strong></summary>

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` / `GET` | `/api/v1/websites` | Create monitor or list paginated/filtered websites |
| `GET` | `/api/v1/websites/stats` | Live DB counts (`total`, `active`, `paused`, `up`, `down`, `unknown`) |
| `GET` / `PATCH` / `DELETE` | `/api/v1/websites/:id` | Get, update, or delete an owned website |
| `PATCH` | `/api/v1/websites/:id/pause` & `/resume` | Pause or resume automated monitoring |
| `POST` | `/api/v1/websites/:id/check` | Trigger immediate SSRF-hardened health check |
| `GET` | `/api/v1/websites/:id/checks` & `/checks/latest` | Paginated check history or latest check result |
| `GET` | `/api/v1/monitoring/status` | Live monitoring summary (plus queue metrics for admins) |

</details>

<details>
<summary><strong>Incidents, Notifications & Analytics</strong></summary>

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/incidents` | Filterable, paginated incident list |
| `GET` | `/api/v1/incidents/active` & `/stats` | Currently open incidents and aggregate downtime metrics |
| `GET` | `/api/v1/incidents/:id` | Incident details with chronological timeline & checks |
| `GET` / `PATCH` | `/api/v1/notifications/preferences` | View or update email alert preferences |
| `GET` | `/api/v1/notifications` & `/:id` | Delivery history & provider status |
| `POST` | `/api/v1/notifications/test-email` | Queue a test alert email (`5 / 15m` rate limit) |
| `GET` | `/api/v1/analytics/overview` | User-wide availability, latency & incident overview |
| `GET` | `/api/v1/analytics/websites/:id[/uptime\|/response-times\|/incidents]` | Detailed per-website analytics |
| `GET` | `/api/v1/analytics/compare` | Side-by-side comparison across websites |
| `GET` | `/api/v1/analytics/export` | Streaming formula-injection-safe CSV export |

</details>

<details>
<summary><strong>Public Status Pages & Advanced Monitoring (SSL / Keyword / API)</strong></summary>

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/public/status/:slug` | Unauthenticated published status page (Redis-cached) |
| `GET` | `/api/v1/public/status/:slug/incidents` & `/uptime` | Public incident feed & 30-day daily uptime bars |
| `GET` | `/api/v1/public/status/by-host` | Verified custom-domain `Host` header resolution |
| `CRUD` | `/api/v1/status-pages[/:id]` | Manage status pages, branding, websites, publish/unpublish |
| `POST` | `/api/v1/status-pages/:id/verify-domain` | Live DNS TXT verification (`_pulsewatch-verify.<domain>`) |
| `CRUD` | `/api/v1/status-pages/:id/maintenances[/:maintenanceId]` | Schedule and manage maintenance windows |
| `CRUD` | `/api/v1/ssl-monitors[/:id]` | SSL certificate expiry & hostname monitoring |
| `CRUD` | `/api/v1/keyword-monitors[/:id]` | Bounded HTTP body keyword presence/absence checks |
| `CRUD` | `/api/v1/api-monitors[/:id]` | Multi-method API checks with encrypted headers & JSON assertions |
| `POST` / `GET` | `/api/v1/{ssl\|keyword\|api}-monitors/:id/check[s]` | Run immediate check or fetch check history |
| `GET` | `/api/v1/analytics/advanced` | Type-separated SSL, Keyword, and API analytics |

</details>

---

## Testing & Verification

Run the automated test suites and verify the frontend production build:

```bash
# Run all 9 backend test suites (Auth, Websites, Monitoring, Scheduler, Incidents, Notifications, Analytics, Status Pages, Advanced Monitoring)
npm run test:backend

# Run BullMQ worker integration tests (Monitoring & Email workers)
npm run test:worker

# Build production frontend bundle
npm run build:frontend
```

---

## Demo Walkthrough

A walkthrough recording of PulseWatch is included in the repository: [`recording.mp4`](./recording.mp4).

---

## Author

**Sifat Khan**
- GitHub: [@Sifatkhan9](https://github.com/Sifatkhan9)
