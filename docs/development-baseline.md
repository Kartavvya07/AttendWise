# AttendWise — Development Baseline & Architecture Documentation

**Document Status:** Verified Baseline (Phase 1)  
**Last Updated:** October 27, 2026  
**Repository:** [https://github.com/Kartavvya07/AttendWise](https://github.com/Kartavvya07/AttendWise)  
**Project Board:** [https://github.com/users/Kartavvya07/projects/2](https://github.com/users/Kartavvya07/projects/2)  
**Milestone:** [Phase 1 — Repository Baseline and Application Audit](https://github.com/Kartavvya07/AttendWise/milestone/1)  
**Associated Issue:** [#1 — audit(baseline): Document verified technology stack, architecture entry points, and test execution baseline](https://github.com/Kartavvya07/AttendWise/issues/1)

---

## 1. Executive Summary & Verification Context

AttendWise is an intelligent attendance planning and certificates management application engineered to prioritize correctness, privacy, and deterministic data integrity over probabilistic heuristics.

This document establishes the verified technical baseline for the repository following the Phase 1 audit. All findings recorded herein have been verified directly against repository configuration files, active source code, and executed toolchain commands.

---

## 2. Verified Technology Stack

| Layer | Verified Technologies | Version / Specification | Role in Application |
|---|---|---|---|
| **Frontend Framework** | React | `^19.0.0` (React 19) | Primary component architecture, concurrent rendering, state hooks. |
| **Language & Typings** | TypeScript | `~5.8.2` | Static type safety across client and server codebase (`target: ES2022`). |
| **Bundler & Dev Server** | Vite | `^6.2.0` (Vite 6) | Frontend build system, HMR dev server (port 3000), backend `/api` proxy. |
| **Styling & Design System** | Tailwind CSS v4, Base UI, Lucide | Tailwind `^4.1.14` (`@tailwindcss/vite`), `@base-ui/react` `^1.3.0`, `lucide-react` `^0.546.0` | Accessible unstyled primitives, design tokens, iconography, responsive layout. |
| **Data Visualization** | Recharts | `^3.8.1` | Attendance statistics, breakdown bars, and percentage indicators. |
| **Date Manipulation** | date-fns | `^4.1.0` | ISO date formatting, day-of-week indexing, date arithmetic. |
| **Backend Runtime** | Node.js / Express | Express `^4.21.2`, `tsx` `^4.21.0` | HTTP REST API server, routing, security middleware. Engine requirement: `>= 20.x`. |
| **Input Validation** | Zod | `^4.6.7` | Runtime request body validation, query parameter parsing, environment schema. |
| **Database & ORM** | PostgreSQL with Drizzle ORM | `pg` `^8.23.1`, `drizzle-orm` `^0.45.4`, `drizzle-kit` `^0.31.11` | Relational persistence, strict foreign keys, composite unique constraints, SQL migrations. |
| **Authentication & Security** | First-Party Sessions | `@node-rs/argon2` `^2.2.2`, `crypto`, `helmet` `^8.3.0`, `cookie-parser` `^1.4.7` | Argon2id password hashing, SHA-256 session token hashing, HTTP-only `SameSite=Lax` cookies, Helmet CSP. |
| **Test Framework** | Vitest & Supertest | `vitest` `^5.0.5`, `supertest` `^7.3.1` | Unit, integration, authorization, lifecycle, and calculation engine test suites. |

---

## 3. Application Structure & Entry Points

### 3.1 Frontend Architecture

- **Root HTML:** `index.html` (defines `#root` mount point, viewport metadata, title).
- **Client Bootstrap Entry:** `src/main.tsx` (initializes React root in `StrictMode`, mounts `<App />`, imports `src/index.css`).
- **Main App Layout:** `src/App.tsx` (provides `AuthProvider` and `AttendanceProvider`, renders top-level header and tab navigation).
- **Views & UI Tabs:**
  - `components/Dashboard.tsx` — Campus-wide overview, semester selector, subject breakdown cards.
  - `components/Today.tsx` — Current date timetable schedule with class status logging (Present / Absent / Cancelled).
  - `components/Timetable.tsx` & `components/TimetableModal.tsx` — Interactive weekly timetable grid and slot editor.
  - `components/History.tsx` — Reverse-chronological attendance session ledger with human-readable subject names and deletion.
  - `components/Settings.tsx` — Subject thresholds, baseline overrides, account settings.
  - `components/Chatbot.tsx` — Integrated attendance assistant.
  - `components/AuthModal.tsx` — Student login and registration modal.
- **Client State Providers:**
  - `src/context/AuthContext.tsx` — Manages student session lifecycle (`login`, `register`, `logout`, `user` profile state).
  - `lib/useAttendance.tsx` — Synchronizes active semester, subjects, session ledger, and timetable data with backend API.
- **Client HTTP Client:** `src/lib/api.ts` — Typed fetch wrapper sending `credentials: 'include'` for session cookie propagation.

### 3.2 Backend Architecture

- **Server Bootstrap:** `server/index.ts`
  - Runs pending database migrations on startup via `runMigrations()`.
  - Starts Express listener on configured `PORT`.
  - Implements graceful shutdown listeners (`SIGTERM`, `SIGINT`) that close the server and drain the PostgreSQL connection pool (`pool.end()`).
- **Express Application & Middleware:** `server/app.ts`
  - Security headers via `helmet()`.
  - CORS with origin validation matching `CLIENT_ORIGIN` and development origins.
  - Body parser: `express.json({ limit: '1mb' })`.
  - Cookie parser: `cookieParser()`.
  - CSRF protection: Origin validation for state-changing mutations (`POST`, `PUT`, `DELETE`, `PATCH`) in production.
  - Health check endpoint: `GET /api/health`.
  - Centralized error handler returning standardized JSON errors.
- **API Routers:**
  - `server/routes/auth.ts` &rarr; `/api/auth` (`register`, `login`, `logout`, `me`).
  - `server/routes/semesters.ts` &rarr; `/api/semesters` (semester listing, active semester toggle, creation).
  - `server/routes/timetable.ts` &rarr; `/api/timetable` (weekly timetable slot CRUD, day filtering).
  - `server/routes/attendance.ts` &rarr; `/api` (subjects CRUD, baselines, session ledger, session corrections, stats overview).

### 3.3 Attendance Calculation Engine

- **Pure Calculation Engine:** `core/attendance/calculator.ts`
  - Deterministic calculation logic isolated from network and database layers.
  - Computes exact attendance percentages, bunk allowances, classes needed to reach safety targets, and baseline horizons.
  - Unit-tested via `core/attendance/calculator.test.ts`.

---

## 4. Database Schema & Migration Architecture

### 4.1 Schema Location: `server/db/schema/index.ts`

The database schema defines eight core relational entities with strict referential integrity and cascading rules:

1. **`users`**: Student accounts (`id` UUID PK, `displayName`, `email` unique, `passwordHash`, timestamps).
2. **`sessions`**: Server-side session tokens (`id` varchar(64) PK storing SHA-256 digest of high-entropy token, `userId` FK &rarr; `users.id` cascade, `expiresAt`, `lastUsedAt`).
3. **`semesters`**: Academic semesters (`id` UUID PK, `userId` FK &rarr; `users.id` cascade, `name`, `academicYear`, `startDate`, `endDate`, `status` [active, upcoming, archived]).
4. **`subjects`**: Academic subjects (`id` UUID PK, `semesterId` FK &rarr; `semesters.id` cascade, `userId` FK &rarr; `users.id` cascade, `name`, `code`, `type`, `requiredThreshold`, `personalTarget`, `unitWeight`, `isArchived`).
5. **`attendance_baselines`**: Baseline snapshots (`id` UUID PK, `subjectId` FK &rarr; `subjects.id` cascade, `userId` FK &rarr; `users.id` cascade, `baselineMethod`, `effectiveDate`, `attendedUnits`, `conductedUnits`, `reportedPercentage`).
6. **`class_sessions`**: Recorded class occurrences (`id` UUID PK, `subjectId` FK &rarr; `subjects.id` cascade, `userId` FK &rarr; `users.id` cascade, `sessionDate`, `periodNumber`, `status`, `outcome` [attended, absent, cancelled, unknown], `units`).
   - **Composite Unique Constraint:** `uq_user_subject_date_period` on `(userId, subjectId, sessionDate, periodNumber)` strictly prevents duplicate session entries for the same slot.
7. **`session_audit_logs`**: Immutable audit records for session corrections (`id` UUID PK, `classSessionId` FK, `subjectId` FK, `userId` FK, `action`, `previousOutcome`, `newOutcome`, `reason`, timestamps).
8. **`timetable_entries`**: Recurring weekly schedule (`id` UUID PK, `userId` FK &rarr; `users.id` cascade, `semesterId` FK &rarr; `semesters.id` cascade, `subjectId` FK &rarr; `subjects.id` cascade, `dayOfWeek`, `startTime`, `endTime`, `periodNumber`, `room`, `sessionType`).

### 4.2 Migration Files & Management

- **Migration Directory:** `server/db/migrations/`
  - `0000_furry_masque.sql` — Provisions `users`, `sessions`, and `semesters`.
  - `0001_empty_mojo.sql` — Provisions `subjects`, `attendance_baselines`, `class_sessions`, `session_audit_logs`.
  - `0002_special_lady_deathstrike.sql` — Provisions `timetable_entries`.
  - `meta/_journal.json` — Migration sequence ledger managed by Drizzle Kit.
- **Migration Runner:** `server/db/migrate.ts` (executes pending migrations programmatically using Drizzle ORM migrator).
- **Database Connection Pool:** `server/db/client.ts` (`pg.Pool` with parameterized configuration).
- **Tooling Config:** `drizzle.config.ts` (configured for PostgreSQL dialect, outputs to `./server/db/migrations`).

---

## 5. Authentication & Authorization Flow

- **Password Hashing:** `server/lib/auth.ts` implements Argon2id (`@node-rs/argon2`) with memory and iteration parameters protecting against GPU cracking.
- **Session Tokens:**
  - High-entropy random session tokens are generated via `crypto.randomBytes(32)`.
  - Stored in database strictly as SHA-256 digests (`crypto.createHash('sha256')`).
  - Delivered to client exclusively via HTTP-only cookie (`session_token`, `SameSite=Lax`, `Path=/`, `HttpOnly`, `Secure` in production).
- **Authentication Middleware:** `server/middleware/auth.ts` (`requireAuth`)
  - Reads `session_token` cookie from request.
  - Computes SHA-256 digest and looks up active session.
  - Verifies `expiresAt > NOW()`.
  - Slides session expiration by updating `lastUsedAt`.
  - Attaches authenticated user object (`req.user`) scoped to all downstream routes.
- **Multi-Tenant Isolation:** All data queries (`semesters`, `subjects`, `sessions`, `timetable`) filter strictly by `eq(table.userId, req.user.id)`.

---

## 6. Required Environment Variables

The application requires the following environment variables. In adherence to security protocols, only variable names and purposes are documented. **Actual secrets, connection strings, or credentials must never be committed.**

| Variable Name | Purpose | Configuration Scope | Default / Validation Rule |
|---|---|---|---|
| `PORT` | Local network port for Express backend server. | Server | Number (default: `5000`). |
| `NODE_ENV` | Runtime execution environment. | Server & Tooling | Enum: `'development'`, `'production'`, `'test'`. |
| `DATABASE_URL` | PostgreSQL connection URI (`postgresql://<user>:<pwd>@<host>:<port>/<db>`). | Database / Server | Valid PostgreSQL connection string. |
| `SESSION_SECRET` | Cryptographic secret used for session management and signing. | Server Auth | String (minimum 32 characters required by Zod schema). |
| `CLIENT_ORIGIN` | Allowed client origin for CORS headers and mutation validation. | Server Network | Valid URL (default: `http://localhost:3000`). |

- **Template Location:** `.env.example` (contains sanitized placeholder values for development setup).
- **Git Ignore Policy:** `.gitignore` strictly excludes `.env` and `.env*` (with exception `!.env.example`).

---

## 7. Verified Setup, Development & Operational Commands

All commands listed below have been verified against `package.json` scripts and executable configurations:

### 7.1 Setup & Installation

```bash
# Install dependencies according to package-lock.json
npm install

# Copy environment configuration template
cp .env.example .env
# Edit .env with your local PostgreSQL connection string and a 32+ character SESSION_SECRET

# Execute pending database migrations against target PostgreSQL database
npm run db:migrate
```

### 7.2 Development Execution

```bash
# Run both Express backend (port 5000) and Vite frontend (port 3000) concurrently
npm run dev

# Run Express backend with hot reloading via tsx watch
npm run server:dev

# Run Vite frontend dev server with backend API proxy
npm run client:dev

# Open visual Drizzle Studio database inspector
npm run db:studio
```

### 7.3 Database Schema Evolution

```bash
# Generate new SQL migration files from server/db/schema/index.ts
npm run db:generate

# Apply pending migrations to the configured database
npm run db:migrate
```

---

## 8. Verification Checks & Latest Test Results

The following checks were executed directly in the repository environment and yielded the recorded results:

### 8.1 Static Type Analysis

- **Command:** `npm run lint` (`tsc --noEmit`)
- **Execution Date:** October 27, 2026
- **Status:** **PASS** (Zero compiler or type errors across the entire repository).

### 8.2 Automated Test Suite

- **Command:** `npm test` (`vitest run`)
- **Execution Date:** October 27, 2026
- **Status:** **PASS** — **80 passed out of 80 tests** across 9 test files (Duration: 29.02s).
- **Test Breakdown by Module:**
  1. `core/attendance/calculator.test.ts` — 25 passing tests (pure attendance calculation, bunk limits, percentages).
  2. `server/test/timetable.test.ts` — 15 passing tests (timetable CRUD, validation, overlap detection, day filtering).
  3. `server/test/auth-api.test.ts` — 9 passing tests (registration, login, logout, password hashing, session rotation).
  4. `server/test/attendance-api.test.ts` — 7 passing tests (attendance ledger, session recording, threshold validation).
  5. `server/test/p1-ux-integration.test.ts` — 6 passing tests (subject creation, detail retrieval, baseline interaction).
  6. `server/test/semester-lifecycle.test.ts` — 5 passing tests (semester switching, active status isolation, date sorting).
  7. `server/test/crypto.test.ts` — 5 passing tests (Argon2id hashing, timing analysis defense, token generation).
  8. `server/test/authorization.test.ts` — 4 passing tests (user isolation, cross-account access denial, unauthorized rejections).
  9. `server/test/baselines.test.ts` — 4 passing tests (historical baselines, temporal reconciliation, double-count prevention).

### 8.3 Production Frontend Compilation

- **Command:** `npm run build` (`vite build`)
- **Execution Date:** October 27, 2026
- **Status:** **PASS** (Compiled 3,534 modules, generated production assets in `dist/`).

---

## 9. Distinction: Verified Facts vs. Items Requiring Investigation

To maintain objective engineering rigor, repository findings are categorized into confirmed facts and reported items requiring live runtime investigation:

### 9.1 Confirmed Verified Facts

1. **Architecture & Persistence:** The application is not an in-browser prototype; it possesses a functional Express backend, PostgreSQL persistence via Drizzle ORM, and first-party Argon2id session authentication.
2. **Build and Test Integrity:** The automated test suite (80 tests across 9 files), static type analysis (`tsc`), and production Vite bundling pass without failures.
3. **Security Posture:** No credentials or API keys are committed in Git history. Client bundle does not expose server secrets. HTTP-only session cookies and CSRF origin guards are implemented.
4. **Code-Level Bug Fixes Exist:** Commit `d87e128` ("fix(p2a): timetable validation, form retention, and readable history labels") introduced input parsing (`parseTimeToMinutes`) in `components/TimetableModal.tsx` and subject display formatting in `components/History.tsx`.

### 9.2 Items Requiring Investigation & Live Runtime Verification (Phase 2)

1. **Timetable Validation & Edge-Case Input:** While code-level parsing was added in `d87e128`, runtime validation under unexpected user inputs (e.g. malformed times, browser-specific time picker strings, slot conflicts) requires active end-to-end verification to confirm that generic "Validation failed" errors cannot occur. Tracked in [Issue #2](https://github.com/Kartavvya07/AttendWise/issues/2).
2. **History Display & Subject Name Resolution:** `components/History.tsx` contains `getSubjectDisplay(log)` to render subject names. Investigation is required to ensure consistent behavior across edge cases (e.g. sessions where a subject was archived, renamed, or deleted). Tracked in [Issue #3](https://github.com/Kartavvya07/AttendWise/issues/3).
3. **Cross-View Semester Synchronization:** Verify that changing semesters updates all screens (Dashboard, Timetable, Today, History) simultaneously without stale cache or state leakage. Tracked in [Issue #4](https://github.com/Kartavvya07/AttendWise/issues/4).
4. **Relational Constraints & Foreign Key Cascades:** Formal review of cascade deletions and composite index performance under high volume. Tracked in [Issue #5](https://github.com/Kartavvya07/AttendWise/issues/5).
5. **End-to-End User Journeys:** Full browser-driven verification across the complete student lifecycle. Tracked in [Issue #6](https://github.com/Kartavvya07/AttendWise/issues/6).

---

## 10. Traceability Matrix: Phase Milestones & Issues

| Milestone | Target Objective | Tracked Issues |
|---|---|---|
| **Phase 1 — Repository Baseline and Application Audit** | Complete technical baseline, document architecture, verify tests and build. | [#1](https://github.com/Kartavvya07/AttendWise/issues/1) |
| **Phase 2 — Core Functionality and Critical Bug Fixes** | Resolve timetable validation, history subject display, and semester sync. | [#2](https://github.com/Kartavvya07/AttendWise/issues/2), [#3](https://github.com/Kartavvya07/AttendWise/issues/3), [#4](https://github.com/Kartavvya07/AttendWise/issues/4) |
| **Phase 3 — Data Integrity and Backend Reliability** | Schema constraints, migration alignment, duplicate session prevention. | [#5](https://github.com/Kartavvya07/AttendWise/issues/5) |
| **Phase 4 — End-to-End Testing and User-Flow Verification** | Comprehensive integration testing across student user journeys. | [#6](https://github.com/Kartavvya07/AttendWise/issues/6) |
| **Phase 5 — User Interface Polish and Usability** | UI state feedback, responsive layouts, accessibility compliance. | To be scheduled under Milestone 5 |
| **Phase 6 — Deployment and Production Readiness** | Deployment configuration, environment isolation, smoke tests. | To be scheduled under Milestone 6 |
| **Phase 7 — MVP Acceptance and Release** | Acceptance verification, release checklist, versioned Git tag. | To be scheduled under Milestone 7 |
