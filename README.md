# PgaStream — Scalable OTT & Live Streaming Platform

**PgaStream** is a JioHotstar-inspired OTT & Live Streaming system design project engineered with a decoupled **Next.js 16** frontend and a **Fastify + TypeScript** backend. It focuses on real-world distributed system patterns including **Argon2id** password security, **mandatory 2-step Email OTP verification**, **JWT refresh-token rotation**, and **Redis-backed concurrent device limits**.

---

## Table of Contents

- [Platform Features & System Design Map](#platform-features--system-design-map)
- [High-Level Architecture](#high-level-architecture)
- [Functional Requirements](#functional-requirements)
- [Non-Functional Requirements](#non-functional-requirements)
- [Tech Stack & Service Ports](#tech-stack--service-ports)
- [API Endpoints Reference](#api-endpoints-reference)
- [Repository Structure](#repository-structure)
- [Environment Configuration](#environment-configuration)
- [Getting Started](#getting-started)
- [AI Agent Governance](#ai-agent-governance)

---

## Platform Features & System Design Map

### Available Now (Built & Integrated)

| Feature | What It Does | System Design Concept |
| :--- | :--- | :--- |
| **Argon2id Authentication** | Memory-hard password hashing (`64MB` RAM, `3` iterations) with rate-limited login (`5 attempts / 60s`) | CPU/Memory-Hard Security & Brute-Force Protection |
| **Pending Signup in Redis** | Unverified signups stay in Redis (`5 min` TTL) and write to MongoDB only after OTP verification | DB Pollution Prevention & TTL State |
| **L1 Email Bloom Filter** | Hybrid Redis BitMap (`128 KB`, `3` SHA-256 hashes) hydrated from MongoDB on startup with write-through sync | O(1) Cache Penetration Shield + Startup Hydration |
| **Mandatory 2-Step Email OTP** | 6-digit OTP on both Signup & Login via Nodemailer (`5 min` TTL, `30s` cooldown, max `5` attempts) | Two-Factor Auth, Timing-Safe Comparison & Redis TTL State |
| **Strict Google OAuth 2.0** | Server-side OAuth code exchange + CSRF state + one-time ticket; blocks email/password accounts from Google login | Strict Provider Isolation (No Auto-Merge) |
| **JWT + Refresh Token Rotation** | Short-lived `15m` Access JWT + single-use rotated `7d` Refresh Tokens + `jti` logout blacklisting | Stateless Auth + Revocation List |
| **Plan-Based Device Limits** | Caps active logins (`FREE: 1`, `VIP: 2`, `PREMIUM: 4`) and evicts the oldest session automatically | Redis Sorted Sets (`ZSET`) & LRU Eviction |
| **Multi-Profile Support** | Up to `5` profiles per account with `isKids` mode support (`POST /api/v1/auth/profiles`) | Tenant / Profile Isolation |
| **OTT Web Experience & Guard** | JioHotstar-inspired Hero Billboard, `3:4` portrait rails, VesperGlass + SplitOTP, Sonner toasts & reverse auth guard | Client State Sync & Protected Routing |

### Upcoming Features (PgaStream Roadmap)

| Feature | What Will Be Built | System Design Concept Covered |
| :--- | :--- | :--- |
| **Adaptive Bitrate Video Player** | Multi-quality playback (`480p` / `720p` / `1080p` / `4K`) using `.m3u8` HLS/DASH manifests + signed URLs | CDN Edge Caching, Chunked Streaming & Signed Media URLs |
| **Live Sports & Mega-Scale Sync** | Live Cricket/Football streams, live concurrent viewer counters & ball-by-ball scorecards | Redis `HyperLogLog` / Sharded Counters, WebSockets / SSE |
| **Content Catalog & Fast Search** | Browse Movies, Series & Live Sports with genre filters, Top 10 rankings & instant autocomplete | MongoDB Indexing & Full-Text Search / Caching |
| **Continue Watching & Heartbeat** | Save playback timestamp periodically and resume seamlessly across web/TV/mobile | Write-Behind Redis Buffering + Batch DB Persistence |
| **Cloud Watchlist & My Space** | Sync `+ Watchlist`, viewing history, and a Device Manager UI to kick out specific logged-in devices | Distributed Session Control & User State Sync |
| **Subscription Billing & Upgrades** | Upgrade flows (`FREE` -> `VIP ₹149` -> `PREMIUM ₹299`) with instant JWT/Redis device-limit sync | Idempotent Payment Webhooks & Event-Driven Plan Updates |
| **Video Upload & Transcoding** | Upload raw video files and split into adaptive HLS segments (`FFmpeg`) asynchronously | Background Job Queues & Worker Pipelines |
| **Horizontal Scaling & Gateway** | Load-balanced multiple Fastify instances behind Nginx with distributed Redis rate limiting | Stateless Horizontal Scaling, Reverse Proxy & Circuit Breakers |

---

## High-Level Architecture

```text
┌──────────────────────────────────┐
│     Next.js Frontend (:3001)     │
│  Landing Page  │  VesperGlass    │
│  Portrait UI   │  Split-Field OTP│
└────────────────┬─────────────────┘
                 │ HTTP / JSON + Bearer JWT
                 ▼
┌──────────────────────────────────┐
│   Nginx Reverse Proxy (:80)      │
└────────────────┬─────────────────┘
                 │
                 ▼
┌──────────────────────────────────┐
│   Fastify API Server (:3000)     │
│  Swagger (/docs) │ /health       │
│  Auth Module     │ Argon2id      │
└───┬──────────────────────────┬───┘
    │                          │
    ▼                          ▼
┌───────────────────┐  ┌───────────────────────┐
│   Redis (:6379)   │  │   Nodemailer & Google │
│ - Bloom Filter    │  │ - 6-Digit Email OTP   │
│ - Pending Signup  │  │ - Google OAuth 2.0    │
│ - OTP + 30s Limit │  └───────────────────────┘
│ - Refresh Tokens  │
│ - Device ZSET LRU │  ┌───────────────────────┐
│ - JTI Blacklist   │  │   MongoDB (:27017)    │
└───────────────────┘  │ - users (Unique Email)│
                       │ - In-Memory Fallback  │
                       └───────────────────────┘
```

### Mandatory 2-Step Login + OTP Sequence

```text
User                  Frontend (/login)               Fastify (/api/v1/auth)              Redis / Mail
 │                           │                                  │                              │
 │── Email + Password ──────▶│── POST /login ──────────────────▶│── Check Login Rate Limit ───▶│
 │                           │                                  │── Argon2id Verify Password   │
 │                           │                                  │── Generate 6-digit OTP ─────▶│
 │                           │◀─ { otpRequired: true } ─────────│── Send Email / otpPreview ──▶│
 │                           │                                  │                              │
 │── 6-Digit OTP ───────────▶│── POST /verify-otp ─────────────▶│── Timing-Safe SHA-256 Check ▶│
 │                           │                                  │── Enforce Plan Device Cap ──▶│
 │                           │◀─ { accessToken, refreshToken } ─│── Store Refresh Token ──────▶│
 │                           │                                  │                              │
 │◀─ Redirect to (/) + Toast─│                                  │                              │
```

---

## Functional Requirements

### Implemented Core Modules

#### FR-1: Pending Signup, MongoDB Storage & Multi-Profile Support
- **FR-1.1:** Users can register with `email`, `password` (`8-128` chars), and optional `name` (`2-50` chars) via `POST /api/v1/auth/register`. Unverified signups remain ONLY in Redis (`5 min` TTL) and are promoted to MongoDB only after OTP verification.
- **FR-1.2:** Verified accounts are stored in Docker MongoDB (`pgastream.users` with a `unique` index on `email`) and synced write-through to the L1 Redis Bloom Filter (`pgastream:bf:emails`).
- **FR-1.3:** Every new account starts on the **`FREE`** subscription plan with a default `Main` profile, and users can create up to **5 profiles** per account (`isKids: true` supported) using `POST /api/v1/auth/profiles`.

#### FR-2: Mandatory 2-Step Email OTP & Strict Google OAuth 2.0
- **FR-2.1:** Passwords are hashed and verified using **Argon2id** (`memoryCost: 65536` KB, `timeCost: 3`, `parallelism: 1`) for resistance against GPU/ASIC cracking without blocking 2-core Node.js event loops.
- **FR-2.2:** Both **Signup** and **Login** require 6-digit Email OTP verification before session tokens are issued (`otpRequired: true` enforced server-side on `POST /api/v1/auth/login`).
- **FR-2.3:** OTP security controls:
  - Generated via `crypto.randomInt(100000, 1000000)` and stored as a SHA-256 hash (`email:otp`) with a **5-minute TTL** (`300s`).
  - Verified using `crypto.timingSafeEqual` with a **maximum of 5 attempts** and single-use deletion upon verification.
  - Resend requests enforce a **30-second cooldown** (`1 req / 30s` on `POST /api/v1/auth/send-otp`).
  - Delivered via **Nodemailer** SMTP when configured, or returned as `otpPreview` in local `development` mode.
- **FR-2.4:** **Strict Google Login (`GET /api/v1/auth/google`):** Uses Redis CSRF `state` and one-time `60s` exchange `ticket`. If an email already exists with `authProvider: "local"`, Google Sign-In is blocked (`409` / redirect error); new or existing `google` emails authenticate and receive JWT + Refresh tokens with device limits enforced.

#### FR-3: Session Lifecycle, JWT Rotation & Device Concurrency Limits
- **FR-3.1:** Successful OTP verification issues a short-lived **JWT Access Token** (`15m` default) and an opaque **Refresh Token** (`7d` default).
- **FR-3.2:** Refresh tokens support single-use **token rotation** via `POST /api/v1/auth/refresh`.
- **FR-3.3:** Concurrent device limits per subscription tier are enforced in Redis Sorted Sets (`pgastream:devices:<userId>`) with automatic **LRU eviction** of the oldest device:
  - **`FREE`:** 1 concurrent device
  - **`VIP`:** 2 concurrent devices
  - **`PREMIUM`:** 4 concurrent devices
- **FR-3.4:** `POST /api/v1/auth/logout` blacklists the active Access Token `jti` for its remaining TTL and removes the current `deviceId` from active sessions.

#### FR-4: Web Frontend & Route Protection
- **FR-4.1:** OTT Landing Page (`/`) featuring a collapsible glass Sidebar, Hero Billboard carousel, Portrait `3:4` content rails (`Top Picks For You`, `New on PgaStream`), Subscription Plans strip, and Footer.
- **FR-4.2:** Frosted-glass authentication screens (`/login`, `/signup`, `/auth`) powered by `VesperGlassAuth` and `SplitOtpInput` gooey 6-digit OTP verification.
- **FR-4.3:** Real-time **Sonner** toast notifications for OTP delivery, verification feedback, errors, and logout actions, paired with automatic redirect to `/` after authentication.
- **FR-4.4:** **Reverse Auth Guard** prevents already-authenticated users from accessing `/login`, `/signup`, or `/auth` (redirecting back to `/` until explicit logout).

---

### Planned OTT Roadmap (Next Modules)

#### FR-5: Content Catalog, Playback & Monetization
- **FR-5.1:** Content catalog service for movies, series, and live sports metadata with search and genre filtering.
- **FR-5.2:** Adaptive Bitrate Streaming (HLS/DASH `.m3u8`) with signed playback URLs and CDN edge caching.
- **FR-5.3:** Subscription plan checkout & upgrades (`FREE` -> `VIP` ₹149 -> `PREMIUM` ₹299) and cross-device watchlist/continue-watching sync.
- **FR-5.4:** Live sports concurrent viewer counters and real-time match score telemetry.

---

## Non-Functional Requirements

| Category | Implementation / Target |
| :--- | :--- |
| **Security** | Argon2id password hashing, Helmet HTTP headers, strict CORS, timing-safe OTP comparison, login brute-force rate limiting (`5 attempts / 60s`), JWT `jti` revocation blacklist |
| **Resilience** | Graceful hybrid **Redis + In-Memory** fallback so local development continues cleanly even when Redis is offline |
| **Scalability** | Stateless Fastify API nodes designed to sit behind the Nginx reverse proxy (`docker/nginx`) |
| **Observability** | Structured Pino JSON/pretty logging, `GET /health` liveness probe, interactive OpenAPI docs at `GET /docs` |
| **Performance** | `parallelism: 1` Argon2id tuning and async non-blocking Redis operations tailored for multi-core efficiency |

---

## Tech Stack & Service Ports

| Layer | Technology | Default Port / URL |
| :--- | :--- | :--- |
| **Frontend Web App** | Next.js 16.5, React 19, Tailwind CSS v4, shadcn/ui, Motion, Sonner | `http://localhost:3001` |
| **Backend API** | Fastify 4, TypeScript 5, Argon2id, `@fastify/jwt`, Nodemailer | `http://localhost:3000` |
| **API Documentation** | `@fastify/swagger` + `@fastify/swagger-ui` | `http://localhost:3000/docs` |
| **Reverse Proxy** | Nginx (`nginx:alpine`) | `http://localhost:80` |
| **Cache / Session Store** | Redis 7 (`ioredis` + In-Memory fallback) | `127.0.0.1:6379` |
| **Document Database** | MongoDB 7 (`mongo:7-jammy` + official `mongodb` driver + In-Memory fallback) | `127.0.0.1:27017` |

---

## API Endpoints Reference

### System Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Returns `{ status: "UP", timestamp, uptimeSeconds }` |
| `GET` | `/docs` | Public | Interactive Swagger / OpenAPI UI |

### Auth Endpoints (`/api/v1/auth`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Hash password via Argon2id, stage pending signup in Redis (`5 min` TTL), send OTP |
| `POST` | `/api/v1/auth/send-otp` | Public | Generate 6-digit OTP (`5 min` TTL, `30s` cooldown) and send email |
| `POST` | `/api/v1/auth/verify-otp` | Public | Verify OTP, promote pending signup to MongoDB + Bloom Filter, enforce device limit, issue tokens |
| `POST` | `/api/v1/auth/login` | Public | Rate-limited Argon2id + L1 Bloom Filter login; sends mandatory 2-step login OTP |
| `GET` | `/api/v1/auth/google` | Public | Redirects to Google OAuth 2.0 consent screen with Redis CSRF `state` |
| `GET` | `/api/v1/auth/google/callback` | Public | Validates Google profile, enforces strict email isolation, issues one-time Redis ticket |
| `POST` | `/api/v1/auth/google/exchange` | Public | Exchanges one-time Redis `ticket` for Access JWT + Refresh token |
| `POST` | `/api/v1/auth/refresh` | Public | Rotate refresh token and issue a fresh Access + Refresh token pair |
| `GET` | `/api/v1/auth/me` | Bearer JWT | Fetch current user profile and active device IDs |
| `POST` | `/api/v1/auth/profiles` | Bearer JWT | Add a new viewing profile (max 5 per user) |
| `POST` | `/api/v1/auth/logout` | Bearer JWT | Blacklist current Access Token `jti` and remove active device |

---

## Repository Structure

```text
system-design/
├── AGENTS.md                        # Strict human-controlled AI engineering rules
├── README.md                        # Project & functional requirements documentation
├── package.json                     # Backend scripts & dependencies
├── docker-compose.yml               # Master Compose orchestrator (infra + app + gateway)
├── docker/
│   ├── compose/                     # Modular Compose files (infra, app, gateway)
│   ├── nginx/                       # Nginx gateway configuration
│   └── redis/                       # Redis configuration
├── src/
│   ├── app.ts                       # Fastify app factory & global error handler
│   ├── server.ts                    # Server bootstrap & graceful shutdown
│   ├── config/env.ts                # Typed environment configuration
│   ├── bootstrap/                   # Logger, Helmet, CORS, Swagger, JWT, DB, Redis, Telemetry
│   ├── core/                        # Infrastructure clients (Redis)
│   ├── integrations/mail/           # Nodemailer SMTP / local preview mail adapter
│   ├── modules/auth/                # Auth routes, controller, service, schema, repository
│   └── shared/                      # Auth guard middleware, AppError hierarchy, response helpers
└── frontend/
    ├── package.json                 # Next.js 16 frontend dependencies & scripts (port 3001)
    ├── app/                         # App Router pages (/, /login, /signup, /auth) & layout
    ├── components/
    │   ├── auth/                    # PgaStreamAuthScreen (VesperGlass + SplitOTP + Sonner)
    │   └── ui/                      # Hero billboard, portrait rails, sidebar, footer, auth UI
    ├── lib/auth-client.ts           # Shared client session state & reverse auth guard helpers
    └── public/images/               # Generated 16:9 billboard & 3:4 portrait OTT posters
```

---

## Environment Configuration

Create a `.env` file in the repository root for backend configuration (all values fall back cleanly for local development):

```env
NODE_ENV=development
PORT=3000
HOST=0.0.0.0
FRONTEND_URL=http://localhost:3001

# MongoDB (Docker container pgastream-mongodb; falls back to In-Memory when offline)
MONGO_URI=mongodb://127.0.0.1:27017/pgastream
MONGO_DB_NAME=pgastream

# Redis
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=

# JWT
JWT_SECRET=super-secret-system-design-key
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# Google OAuth 2.0 (Strict Email Isolation)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3000/api/v1/auth/google/callback

# Nodemailer SMTP (optional in development; uses local otpPreview when omitted)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=no-reply@pgastream.local
```

For the frontend (`frontend/.env.local`), optionally configure:

```env
NEXT_PUBLIC_API_URL=http://localhost:3000
```

---

## Getting Started

### Option A: Local Development (Backend + Frontend)

1. **Install dependencies & start Backend (`:3000`):**
   ```powershell
   pnpm install --ignore-scripts
   pnpm dev
   ```
   - Backend API: `http://localhost:3000`
   - Health Check: `http://localhost:3000/health`
   - Swagger Docs: `http://localhost:3000/docs`

2. **Install dependencies & start Frontend (`:3001`):**
   ```powershell
   pnpm --dir frontend install --ignore-scripts
   pnpm --dir frontend dev
   ```
   - Web App: `http://localhost:3001`

3. **TypeScript & Linting Checks:**
   ```powershell
   # Backend checks
   pnpm build
   pnpm lint

   # Frontend TypeScript check
   cd frontend; .\node_modules\.bin\tsc.cmd --noEmit
   ```

### Option B: Docker Infrastructure & Full Stack

```powershell
# Start Redis & MongoDB only (recommended when running Node apps locally)
pnpm run docker:infra

# Start full Docker stack (Redis, MongoDB, Backend App, Nginx Gateway)
pnpm run docker:all

# Stop all Docker containers
pnpm run docker:down
```

---

## AI Agent Governance

All AI-assisted engineering workflows in this repository strictly follow [AGENTS.md](./AGENTS.md):
- Architecture-first planning and explanation before implementation.
- Explicit user approval required before modifying files, installing packages, or executing commands.
- Zero unauthorized destructive file, Git, or database operations.
#   p g a s t r e a m  
 