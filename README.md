# AttendWise — Intelligent Attendance Planner & Certificates Vault

AttendWise is a student-centric attendance planning and certificates management application engineered to prioritize correctness, privacy, and data integrity over probabilistic heuristics.

---

## 1. Architecture Overview

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, `@base-ui/react`, Lucide Icons, Recharts.
- **Backend:** Node.js, Express, TypeScript, Zod validation, Helmet security headers, rate limiting.
- **Persistence:** PostgreSQL 18 with Drizzle ORM and versioned Drizzle Kit migrations.
- **Authentication:** First-party server-managed sessions with Argon2id password hashing, SHA-256 session token hashing in DB, and secure HTTP-only cookies (`SameSite=Lax`, `Path=/`).

---

## 2. Quickstart & Local Setup

### Prerequisites
- Node.js >= 20.x
- PostgreSQL server running locally or accessible via network (e.g. port 5432)

### 1. Configure Environment
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Ensure `DATABASE_URL` matches your local PostgreSQL connection credentials:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/attendwise"
PORT=5000
NODE_ENV=development
CLIENT_ORIGIN="http://localhost:3000"
SESSION_SECRET="attendwise-local-development-session-secret-change-in-production"
```

### 2. Run Database Migrations
Apply versioned migrations to the target database:
```bash
npm run db:migrate
```

### 3. Start Development Servers
Start both the Express backend API (port 5000) and the Vite frontend (port 3000) concurrently:
```bash
npm run dev
```
Open your browser at `http://localhost:3000`.

---

## 3. Project Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Starts backend server and Vite client concurrently |
| `npm run server:dev` | Starts backend with hot-reload via `tsx watch` |
| `npm run client:dev` | Starts Vite dev server with proxy to backend `/api` |
| `npm test` | Runs automated test suite via Vitest |
| `npm run lint` | Runs TypeScript static type analysis (`tsc --noEmit`) |
| `npm run build` | Compiles frontend assets for production |
| `npm run db:generate`| Generates new migration SQL from Drizzle schema |
| `npm run db:migrate` | Executes pending migrations on target database |
| `npm run db:studio`  | Opens Drizzle Studio GUI for visual database inspection |

---

## 4. API Endpoints (Milestone 1)

### Authentication (`/api/auth`)
- `POST /api/auth/register`: Creates student account, provisions initial active semester, and sets session cookie.
- `POST /api/auth/login`: Authenticates student credentials via Argon2id, rotates session, and sets cookie.
- `GET /api/auth/me`: Retrieves current authenticated profile (requires active session).
- `POST /api/auth/logout`: Invalidates session record and clears session cookie.

### Attendance Ledger & Subjects (`/api/subjects`, `/api/sessions`, `/api/attendance`)
- `GET /api/subjects`: Lists all subjects for current semester with baselines and attendance metrics.
- `POST /api/subjects`: Creates a subject with custom attendance threshold and personal safety target.
- `PUT /api/subjects/:id`: Updates subject configurations.
- `GET /api/subjects/:id/baselines`: Lists subject baseline snapshots.
- `POST /api/subjects/:id/baselines`: Creates or updates attendance baseline (Exact counts, Percentage-only, Historical reconstruction, Start from today).
- `GET /api/sessions`: Returns class session ledger records with date range filtering.
- `POST /api/sessions`: Creates/upserts a class session with composite unique deduplication (`(userId, subjectId, sessionDate, periodNumber)`).
- `POST /api/sessions/:id/correct`: Corrects session outcome with an immutable audit log entry.
- `GET /api/subjects/:id/stats`: Computes authoritative attendance summary, bunk allowance, and classes needed.
- `GET /api/attendance/overview`: Returns campus-wide aggregated attendance overview across all subjects.

---

## 5. Security & Isolation Notes

- **Zero Client-Side Secrets:** Gemini API keys and server configuration are completely removed from the frontend bundle.
- **Deterministic Calculation Engine:** Pure attendance engine (`core/attendance/calculator.ts`) strictly guarantees mathematical precision and handles edge cases without rounding drift.
- **Baseline Horizon Reconciliation:** Baselines with effective dates partition sessions to guarantee historical classes are never double-counted.
- **Session Tokens:** Never stored in plaintext in the database. Only SHA-256 digests are stored, while high-entropy raw tokens are held strictly in HTTP-only cookies.
- **Session Tokens:** Never stored in plaintext in the database. Only SHA-256 digests are stored, while high-entropy raw tokens are held strictly in HTTP-only cookies.
