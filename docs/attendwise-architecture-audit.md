# AttendWise — Comprehensive Architecture Audit & Foundation Implementation Plan

**Document Version:** 1.0.0  
**Audit Date:** November 1, 2026  
**Auditor:** Lead Software Architect, Senior Full-Stack Engineer, Database Architect & QA Lead  
**Scope:** Workstream 0 — Complete Repository & Architecture Audit  
**Target Platform:** Production Student Attendance Management & Planning Application  
**Primary Primary Branch:** `master`  
**Verified Base Commit:** `940f5d28cc5483f4415b5bcf42973d88a1e8bbf3` (`fix: prevent UUID leakage in attendance history`)

---

## 1. Current Architecture Overview

AttendWise is structured as a decoupled, multi-tier TypeScript web application comprising a modern Single-Page Application (SPA) frontend, an Express REST API backend, and a PostgreSQL database managed via Drizzle ORM.

```mermaid
flowchart TD
    subgraph Client ["Client Layer (React 19 / Vite 6)"]
        UI["UI Layer: Tailwind v4 + Base UI + Lucide"]
        Router["App Header & View Tabs (src/App.tsx)"]
        State["State Providers: AuthContext & useAttendance"]
        APIClient["Typed API Client (src/lib/api.ts with credentials: include)"]
        UI --> Router --> State --> APIClient
    end

    subgraph Server ["Server Layer (Node.js / Express 4)"]
        Middlewares["Helmet + CORS + CookieParser + AuthGuard"]
        AuthRoute["Auth Router: /api/auth (Argon2id + SHA-256 Sessions)"]
        SemestersRoute["Semesters Router: /api/semesters"]
        TimetableRoute["Timetable Router: /api/timetable (Conflict Check)"]
        AttendanceRoute["Attendance Router: /api (Subjects, Sessions, Baselines)"]
        CalcService["Attendance Service (server/services/attendance.service.ts)"]
        Middlewares --> AuthRoute
        Middlewares --> SemestersRoute
        Middlewares --> TimetableRoute
        Middlewares --> AttendanceRoute
        AttendanceRoute --> CalcService
    end

    subgraph PureCore ["Pure Calculation Engine"]
        Calculator["core/attendance/calculator.ts<br/>(Zero external dependencies, float-safe math)"]
        CalcService --> Calculator
    end

    subgraph DB ["Database Layer (PostgreSQL 16)"]
        Drizzle["Drizzle ORM (drizzle-orm / drizzle-kit)"]
        Pool["pg.Pool Connection Client (server/db/client.ts)"]
        Migrations["Migration Ledger (server/db/migrations/)"]
        Drizzle --> Pool --> Migrations
        AuthRoute --> Drizzle
        SemestersRoute --> Drizzle
        TimetableRoute --> Drizzle
        AttendanceRoute --> Drizzle
    end

    APIClient <== HTTP / JSON / Secure Cookies ==> Middlewares
```

### 1.1 Verified Technology Stack & Version Specifications
All technologies have been verified directly against `package.json`, `package-lock.json`, and runtime execution:

- **Frontend Runtime:** React `19.0.0` with React DOM `19.0.0`.
- **Language & Typings:** TypeScript `~5.8.2`, configured for `target: ES2022`, `moduleResolution: bundler`.
- **Build System & Dev Server:** Vite `6.2.0` with `@vitejs/plugin-react` `5.0.4`.
- **CSS Engine & Component System:** Tailwind CSS `4.1.14` (`@tailwindcss/vite`), `@base-ui/react` `1.3.0`, `lucide-react` `0.546.0`.
- **Charting & Visualizations:** Recharts `3.8.1`.
- **Date Utilities:** `date-fns` `4.1.0`.
- **Backend Runtime:** Node.js `>= 20.x`, Express `4.21.2`, executed via `tsx` `4.21.0`.
- **Data Validation & Schemas:** Zod `4.6.7`.
- **Database & Persistence:** PostgreSQL via `pg` `8.23.1`, Drizzle ORM `0.45.4`, Drizzle Kit `0.31.11`.
- **Authentication & Cryptography:** `@node-rs/argon2` `2.2.2`, Node.js native `crypto`.
- **Security Middleware:** `helmet` `8.3.0`, `cors` `2.8.6`, `cookie-parser` `1.4.7`, `express-rate-limit` `8.7.1`.
- **Testing Engine:** Vitest `5.0.5`, Supertest `7.3.1`.

---

## 2. Exhaustive Feature Status Inventory

Every module, component, route, and data model in the codebase has been inspected and classified into one of five rigorous status states:
- **Verified Working:** Backed by automated tests and runtime validation.
- **Partially Implemented:** Exists in code or UI but has functional gaps or lacks backend persistence.
- **Broken:** Exists but produces runtime errors, logical contradictions, or data corruption.
- **Missing:** Required for the target product vision but absent from the codebase.
- **Needs Manual Verification:** Requires live end-to-end browser runtime validation.

| Feature / Subsystem | Code Location | Status | Implementation Details & Architectural Notes |
|---|---|---|---|
| **User Registration** | `server/routes/auth.ts`<br>`components/AuthModal.tsx` | **Verified Working** | Argon2id hashing, email deduplication, auto-provisions active semester, sets HTTP-only session cookie. Backed by `auth-api.test.ts`. |
| **User Login & Session Rotation** | `server/routes/auth.ts`<br>`server/lib/auth.ts` | **Verified Working** | Constant-time dummy verify defense against timing analysis; SHA-256 session token hashing; rate-limited (20 req / 15 min). |
| **Session Authentication Guard** | `server/middleware/auth.ts` | **Verified Working** | Multi-tenant isolation; validates token expiration and updates `lastUsedAt`; injects `req.user`. Backed by `authorization.test.ts`. |
| **Deterministic Attendance Calculator** | `core/attendance/calculator.ts` | **Verified Working** | Pure TypeScript mathematical engine; integer units; floating-point safe; handles 100% impossibility, needed classes, and bunk allowances. 25 tests passing in `calculator.test.ts`. |
| **Academic Semester Management** | `server/routes/semesters.ts`<br>`components/NewSemesterModal.tsx` | **Verified Working** | `GET /api/semesters`, `POST /api/semesters`, `PATCH /api/semesters/:id`. Active semester auto-archives others upon activation. Tested in `semester-lifecycle.test.ts`. |
| **Subject Creation** | `server/routes/attendance.ts`<br>`components/NewSubjectModal.tsx` | **Verified Working** | `POST /api/subjects` validates name, code, type, threshold, personal target, unit weight; enforces `personalTarget >= requiredThreshold`. |
| **Subject Modification (Edit/Rename)** | `server/routes/attendance.ts` | **Missing** | **Critical Defect:** Backend completely lacks `PUT /api/subjects/:id` or `PATCH /api/subjects/:id`. Students cannot edit subject names, codes, or update attendance thresholds! |
| **Subject Archival & Deletion** | `server/routes/attendance.ts` | **Missing** | **Critical Defect:** Backend lacks `DELETE /api/subjects/:id`. Schema has `is_archived: boolean`, but there is no API endpoint to soft-delete or archive an obsolete subject. |
| **Attendance Baseline Calculation** | `server/services/attendance.service.ts`<br>`components/BaselineModal.tsx` | **Verified Working** | Enforces temporal horizon rule: sessions $\le$ `effectiveDate` are historical and excluded from active tally to prevent double-counting. Backed by `baselines.test.ts`. |
| **Class Session Ledger (Create/Upsert)** | `server/routes/attendance.ts` | **Verified Working** | `POST /api/sessions` uses composite constraint `(userId, subjectId, sessionDate, periodNumber)` preventing duplicate writes. Idempotent. |
| **Session Audited Corrections** | `server/routes/attendance.ts`<br>`components/SubjectDetail.tsx` | **Partially Implemented** | Backend records audit history in `session_audit_logs`. Frontend UI forces students to fill out an administrative "Audit Reason *" text prompt for fixing simple typos. |
| **Daily Attendance Logger ("Today")** | `components/Today.tsx` | **Verified Working** | Chronological daily slot list; 1-click Present, Absent, Cancelled; bulk "Mark All Present". |
| **Attendance History View** | `components/History.tsx` | **Verified Working** | Reverse chronological logs; subject name and code resolved cleanly across archived and renamed subjects (verified by regression test `Issue #3`). |
| **Weekly Timetable Grid** | `components/Timetable.tsx` | **Verified Working** | 7-day grid (Mon-Sun); color-coded subject blocks; mobile day-by-day tab mode. |
| **Timetable Slot CRUD & Conflict Check** | `server/routes/timetable.ts`<br>`components/TimetableModal.tsx` | **Verified Working** | Schedule overlap detection formula (`S_e < E_n && E_e > S_n`); time string normalization (`09:00`, `9:00 AM`). Backed by 23 tests in `timetable.test.ts`. |
| **Academic Holidays & No-Class Days** | N/A | **Missing** | Zero database tables, routes, or frontend controls exist. The system assumes every recurring weekday is instructional, penalizing students as absent during campus breaks. |
| **Certification Vault & Claims** | N/A | **Missing** | **Flagship Differentiator is 0% Implemented.** No database tables, no file storage subsystem, no claim state machine, and no UI. |
| **Smart Planner Interactive Sandbox** | N/A | **Missing** | Basic formulas exist in `calculator.ts`, but there is no interactive calendar sandbox where students can simulate future planned absences. |
| **Mock Data Auto-Seeding** | `lib/useAttendance.tsx` (lines 301-355) | **Broken (Design Defect)** | Silently injects 10 hardcoded mock subjects and 20 timetable slots into a newly registered student's database if 0 subjects exist! |
| **AI Assistant / Chatbot Tab** | `components/Chatbot.tsx`<br>`src/App.tsx` | **Broken (Dead Code)** | Occupies 1 of 6 main navigation tabs, but renders a static card explaining that AI is disabled for security and determinism. |
| **Offline LocalStorage Dual-State Sync** | `lib/useAttendance.tsx`<br>`components/Dashboard.tsx` | **Partially Implemented** | Legacy transitional baggage from AI Studio prototype. Displays false "Offline data detected" banners to authenticated users. |
| **Session Notes System** | `server/db/schema/index.ts` | **Verified Working** | Column `notes: text` exists in `class_sessions` and `timetable_entries`; exposed in modals. |

---

## 3. Duplicate Implementations & Redundancies

The audit revealed three prominent areas of duplicated logic between client and server:

### 3.1 Attendance Calculation Engine Duplication
- **Authoritative Implementation:** `core/attendance/calculator.ts` + `server/services/attendance.service.ts`. Evaluates exact counts, needed classes, bunk allowances, and temporal baseline horizons deterministically.
- **Duplicate Frontend Implementation:** `lib/useAttendance.tsx` (lines 875-921, `getSubjectStats`). When unauthenticated or during initial load, `useAttendance.tsx` executes an independent inline math routine:
  ```ts
  // Redundant calculation in useAttendance.tsx:
  const needed = Math.max(0, Math.ceil((targetPercentage * total - 100 * attended) / (100 - targetPercentage)));
  const canMiss = Math.max(0, Math.floor((100 * attended - targetPercentage * total) / targetPercentage));
  ```
- **Consequence:** If the backend algorithm evolves or refines edge-case handling (e.g. 100% impossibility), the frontend fallback diverges, leading to contradictory figures between views.

### 3.2 Dual-Entry Class Session Logging
- **Primary Logging View:** `components/Today.tsx` allows 1-click marking of Present, Absent, and Cancelled classes for any selected date.
- **Duplicate Logging View:** `components/SubjectDetail.tsx` (lines 526-615) embeds a redundant "Record Class Session" form requiring manual entry of Date, Period Number, Units, Outcome, and Notes.
- **Consequence:** Fragmented user experience. Students are unsure whether to log classes in "Today" or drill down into "SubjectDetail".

### 3.3 Fragmented Baseline Configuration
- **Location 1:** `components/Settings.tsx` (lines 81-211) provides an inline form for every subject to update attended/total counts or percentage baselines.
- **Location 2:** `components/SubjectDetail.tsx` (lines 485-505) contains a "Set Historical Baseline" button opening `components/BaselineModal.tsx`.
- **Location 3:** Auto-created baselines in `useAttendance.tsx` during mock auto-seeding.
- **Consequence:** Multiple competing interfaces for the same baseline data contract.

---

## 4. Unnecessary Complexity & Removal Candidates

### 4.1 Mock Data Auto-Seeding (`lib/useAttendance.tsx`)
In `lib/useAttendance.tsx` (lines 301-355), if an authenticated user has zero subjects on the server, the client executes a sequential loop of `POST /api/subjects`, `POST /api/subjects/:id/baselines`, and `POST /api/timetable` calls using hardcoded constants (`initialSubjects` and `initialTimetable` from `lib/data.ts`).
- **Verdict:** **Remove immediately.** A personal attendance tracker must never secretly create 10 fictional computer science subjects in a student's real database. Newly registered students should land on a welcoming empty state with an "Add Your First Subject" CTA.

### 4.2 Top-Level "Assistant" Tab (`components/Chatbot.tsx`)
In `src/App.tsx`, the tab bar allocates 1 of its 6 triggers to `<TabsTrigger value="assistant">`. The rendered component (`Chatbot.tsx`) is a static warning banner explaining that client-side Gemini calls have been removed for security.
- **Verdict:** **Remove from primary navigation.** Retain the file in an archive/experimental directory if needed for future server-side OCR research, but remove all dead navigation links.

### 4.3 Mandatory Audit Reason Prompt in Everyday Corrections
When a student taps "Correct" in `SubjectDetail.tsx` (line 720), the modal requires entering an `Audit Reason *` (`<input type="text" required>`). If the student does not type a memo, submission is blocked.
- **Verdict:** **Simplify.** In an enterprise compliance tool, mandatory audit memos make sense; in a student app, fixing a tap from "Absent" to "Present" should not feel like filing a regulatory deposition. Retain the database audit ledger (`session_audit_logs`), but make the frontend reason optional or auto-populated.

### 4.4 Dashboard Semester Lifecycle Clutter
`components/Dashboard.tsx` exposes semester status badges (`Active Term` vs `Archived Term`), an "Archive Semester" button, a semester dropdown switcher, and a "New Semester" button directly on the primary dashboard header.
- **Verdict:** **Simplify.** Students attend one semester at a time. The dashboard should prominently display the **Current Academic Term**. Semester switching and archiving should be cleanly located in Settings or a dedicated term drawer.

---

## 5. Security & Data-Integrity Analysis

### 5.1 Verified Security Controls
1. **Password Storage:** Argon2id (`@node-rs/argon2`) with memory and iteration cost parameters resistant to GPU attacks.
2. **Session Token Security:** High-entropy 256-bit random tokens delivered via `HttpOnly`, `SameSite=Lax` cookies; stored hashed in PostgreSQL via SHA-256 digests.
3. **Multi-Tenant Authorization:** Enforced via `requireAuth` middleware and explicit `eq(table.userId, req.user.id)` scoping across all database operations.
4. **Idempotent Writes:** Unique composite constraint `(userId, subjectId, sessionDate, periodNumber)` prevents duplicate session records.
5. **Cross-Origin Mutation Guard:** Helmet enabled; origin headers verified for mutating requests in production.

### 5.2 Identified Security & Data Integrity Gaps
1. **Absence of Rate Limiting on General APIs:** While `/api/auth` utilizes an IP rate limiter (20 requests per 15 minutes), the session ledger (`/api/sessions`) and timetable endpoints have no rate limiting, creating vulnerability to spam mutations.
2. **Missing Input Bounds on Subject Weights:** In `createSubjectSchema`, `unitWeight` defaults to 1, but is not bound to a reasonable maximum (e.g., 10), allowing potential arithmetic overflow if unchecked.
3. **Unvalidated Time Ordering in Timetable Update:** In `server/routes/timetable.ts` (lines 124-135), if a PUT request updates `startTime` without providing `endTime`, the validation only checks `if (data.startTime && data.endTime)`. An update changing start time past the existing end time can bypass schema validation unless reconciled against existing database state.

---

## 6. Complete Database Relational Architecture

### 6.1 Entity-Relationship Model
The PostgreSQL database (managed via Drizzle ORM in `server/db/schema/index.ts`) currently defines 8 relational tables.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "authenticates"
    USERS ||--o{ SEMESTERS : "owns"
    USERS ||--o{ SUBJECTS : "manages"
    USERS ||--o{ ATTENDANCE_BASELINES : "records"
    USERS ||--o{ CLASS_SESSIONS : "logs"
    USERS ||--o{ SESSION_AUDIT_LOGS : "audits"
    USERS ||--o{ TIMETABLE_ENTRIES : "schedules"

    SEMESTERS ||--o{ SUBJECTS : "contains"
    SEMESTERS ||--o{ TIMETABLE_ENTRIES : "schedules"

    SUBJECTS ||--o{ ATTENDANCE_BASELINES : "baselines"
    SUBJECTS ||--o{ CLASS_SESSIONS : "conducts"
    SUBJECTS ||--o{ TIMETABLE_ENTRIES : "slots"
    SUBJECTS ||--o{ SESSION_AUDIT_LOGS : "logs"

    CLASS_SESSIONS ||--o{ SESSION_AUDIT_LOGS : "tracks_changes"

    USERS {
        uuid id PK
        varchar display_name
        varchar email UK
        text password_hash
        timestamp created_at
        timestamp updated_at
    }

    SESSIONS {
        varchar id PK "SHA-256 token hash"
        uuid user_id FK
        timestamp expires_at
        timestamp last_used_at
    }

    SEMESTERS {
        uuid id PK
        uuid user_id FK
        varchar name
        varchar academic_year
        date start_date
        date end_date
        varchar status "active | upcoming | archived"
    }

    SUBJECTS {
        uuid id PK
        uuid semester_id FK
        uuid user_id FK
        varchar name
        varchar code
        varchar type "Theory | Lab | Seminar | Tutorial"
        numeric required_threshold
        numeric personal_target
        integer unit_weight
        boolean is_archived
    }

    ATTENDANCE_BASELINES {
        uuid id PK
        uuid subject_id FK
        uuid user_id FK
        varchar baseline_method
        date effective_date
        integer attended_units
        integer conducted_units
        numeric reported_percentage
    }

    CLASS_SESSIONS {
        uuid id PK
        uuid subject_id FK
        uuid user_id FK
        date session_date
        integer period_number
        varchar status "conducted | cancelled | scheduled"
        varchar outcome "attended | absent | cancelled | unknown"
        integer units
    }

    SESSION_AUDIT_LOGS {
        uuid id PK
        uuid class_session_id FK
        uuid subject_id FK
        uuid user_id FK
        varchar action
        varchar previous_outcome
        varchar new_outcome
        text reason
    }

    TIMETABLE_ENTRIES {
        uuid id PK
        uuid user_id FK
        uuid semester_id FK
        uuid subject_id FK
        integer day_of_week
        varchar start_time
        varchar end_time
        integer period_number
        varchar session_type
    }
```

### 6.2 Schema Evaluation & Required Additions
The current schema is clean, well-indexed, and enforces cascading deletions when a user or semester is removed. To support the upcoming Workstreams without breaking existing relationships:

1. **Required Schema Addition 1: Academic Holidays (`academic_holidays`)**
   - Must be linked to `user_id` and `semester_id`.
   - Distinct holiday scopes: Full-day holidays (applies to whole date across all subjects in that semester), Individual class cancellations (handled via existing `class_sessions.status = 'cancelled'`), and No-class days (e.g. sports day, study break).
   - Suppression must apply only to the relevant user's semester and timetable.
   - Fields: `id` (UUID PK), `userId` (FK), `semesterId` (FK), `name` (varchar), `holidayDate` (date), `holidayType` (varchar: 'holiday', 'break', 'exam_prep'), `notes` (text).
   - Unique constraint: `(userId, semesterId, holidayDate)` to prevent duplicate holiday entries.
2. **Required Schema Addition 2: Certification Vault (`certificates`, `attendance_claims`, `claim_items`)**
   - **Cardinality Analysis:**
     - One **Certificate** may substantiate multiple **Attendance Claims** (e.g., a single 3-day hackathon certificate can support distinct claims across different academic subjects or dates).
     - One **Attendance Claim** may cover multiple **Claim Items** (e.g., claiming Period 1 and Period 2 on a single event date).
     - Each **Claim Item** maps to a candidate timetable slot and links to a `class_sessions` record upon resolution.
   - Avoid redundant relationships and duplicated data by ensuring claims strictly reference their parent certificate without copying metadata.
   - Enforce the 3-tier status enum: `'submitted'`, `'student_reported_approved'`, `'institution_verified_approved'`, `'rejected'`.
3. **Preservation Guarantee:** None of the 8 existing tables will be dropped or modified destructively. All additions are purely additive forward migrations.

---

## 7. Comprehensive Backend API Inventory

The following table catalogs every API endpoint currently mounted on Express:

| HTTP Method | Route | Authentication | Validation Schema / Parameters | Status |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | None | **Verified Working** |
| `POST` | `/api/auth/register` | Public (Rate-limited) | `displayName` (2-100), `email` (valid email), `password` (8-100) | **Verified Working** |
| `POST` | `/api/auth/login` | Public (Rate-limited) | `email`, `password` | **Verified Working** |
| `GET` | `/api/auth/me` | Authenticated | Cookie `session_token` | **Verified Working** |
| `POST` | `/api/auth/logout` | Authenticated | Clears `session_token` | **Verified Working** |
| `GET` | `/api/semesters` | Authenticated | Scoped to `req.user.id` | **Verified Working** |
| `POST` | `/api/semesters` | Authenticated | `name`, `academicYear`, `startDate`, `endDate`, `status` | **Verified Working** |
| `PATCH` | `/api/semesters/:id` | Authenticated | Partial semester fields; verifies ownership | **Verified Working** |
| `GET` | `/api/semesters/:id` | Authenticated | Verifies ownership | **Verified Working** |
| `GET` | `/api/subjects` | Authenticated | Query: `semesterId` (optional) | **Verified Working** |
| `POST` | `/api/subjects` | Authenticated | `semesterId`, `name`, `code`, `type`, `threshold`, `unitWeight` | **Verified Working** |
| `GET` | `/api/subjects/:id` | Authenticated | Verifies ownership | **Verified Working** |
| `PUT` | `/api/subjects/:id` | Authenticated | Target: Update name, code, threshold, target, unitWeight | **MISSING (Blocker)** |
| `DELETE` | `/api/subjects/:id` | Authenticated | Target: Soft-delete / Archive subject | **MISSING (Blocker)** |
| `POST` | `/api/subjects/:id/baselines` | Authenticated | `baselineMethod`, `effectiveDate`, `attendedUnits`, `conductedUnits` | **Verified Working** |
| `GET` | `/api/sessions` | Authenticated | Query: `subjectId`, `date`, `startDate`, `endDate` | **Verified Working** |
| `POST` | `/api/sessions` | Authenticated | `subjectId`, `sessionDate`, `periodNumber`, `status`, `outcome` | **Verified Working** |
| `DELETE` | `/api/sessions/:id` | Authenticated | Removes session; recalculates stats | **Verified Working** |
| `POST` | `/api/sessions/:id/correct` | Authenticated | `outcome`, `status`, `reason` (min 3 chars) | **Verified Working** |
| `GET` | `/api/subjects/:id/stats` | Authenticated | Computes deterministic subject stats | **Verified Working** |
| `GET` | `/api/attendance/overview` | Authenticated | Query: `semesterId` (optional); batch computes stats | **Verified Working** |
| `GET` | `/api/timetable` | Authenticated | Query: `semesterId` (optional); joined with subjects | **Verified Working** |
| `POST` | `/api/timetable` | Authenticated | Slot schema + conflict check (`startTime < E && endTime > S`) | **Verified Working** |
| `PUT` | `/api/timetable/:id` | Authenticated | Slot update schema + conflict check | **Verified Working** |
| `DELETE` | `/api/timetable/:id` | Authenticated | Verifies ownership; deletes slot | **Verified Working** |
| `GET` | `/api/holidays` | Authenticated | Query: `semesterId` | **MISSING (Workstream 4)** |
| `POST` | `/api/holidays` | Authenticated | `semesterId`, `name`, `holidayDate`, `holidayType` | **MISSING (Workstream 4)** |
| `DELETE` | `/api/holidays/:id` | Authenticated | Verifies ownership; removes holiday | **MISSING (Workstream 4)** |
| `POST` | `/api/certificates` | Authenticated | Document upload & metadata storage | **MISSING (Workstream 5)** |
| `POST` | `/api/claims` | Authenticated | Attendance claim filing | **MISSING (Workstream 5)** |
| `PATCH` | `/api/claims/:id/status`| Authenticated | 3-tier status resolution | **MISSING (Workstream 5)** |

---

## 8. Preserved Assets vs. Obsolete Code

To maintain engineering discipline and prevent accidental regressions:

### 8.1 Assets that MUST be Strictly Preserved
1. **`core/attendance/calculator.ts`:** Completely preserve. The pure mathematical functions (`calculatePercentage`, `calculateNeededClasses`, `calculateBunkAllowance`, `calculateAttendanceSummary`) are 100% correct, float-safe, and thoroughly unit-tested.
2. **`server/services/attendance.service.ts`:** Preserve baseline temporal horizon partitioning (`sessionDate <= effectiveDate` vs `sessionDate > effectiveDate`).
3. **Existing Relational Schema:** Strictly preserve `users`, `sessions`, `semesters`, `subjects`, `attendance_baselines`, `class_sessions`, `session_audit_logs`, and `timetable_entries`.
4. **Historical Session Query Join:** Preserve the left join in `server/routes/attendance.ts` (`GET /api/sessions`) and UUID fallback protection in `components/History.tsx` (Issue #3 regression fix).
5. **Timetable Collision Detection:** Preserve the overlap algorithm in `server/routes/timetable.ts`.
6. **Authentication & Session Tokens:** Preserve Argon2id password hashing and SHA-256 session management.

### 8.2 Code to be Safely Deprecated or Removed
1. **Mock Auto-Seeding (`lib/useAttendance.tsx` lines 301-355):** Delete the block that automatically populates fictional computer science subjects into empty databases.
2. **"Assistant" Tab in Navigation (`src/App.tsx`):** Remove `<TabsTrigger value="assistant">` and `<TabsContent value="assistant">`.
3. **Legacy LocalStorage Fallback Dual-State:** Remove automatic sync banners for authenticated users where no actual local storage logs exist.
4. **Compulsory Audit Reason Text Prompts (`components/SubjectDetail.tsx`):** Make the reason field optional or auto-filled for routine typo fixes.

---

## 9. Conflict Analysis: Product Decisions vs. Current Codebase

| Topic | Agreed Product Decision | Current Codebase Implementation | Conflict Severity | Resolution Strategy |
|---|---|---|---|---|
| **Subject Mutations & Archival** | Non-destructive subject deletion. Historical attendance references must remain valid. Prefer explicit archive or DELETE that performs safe archival. Never hard-delete a subject with historical sessions. | API only has `POST /api/subjects`. No `PUT` or `DELETE` endpoints exist. | **High (Blocking Core Flow)** | Implement `PUT /api/subjects/:id` and safe-archive `DELETE /api/subjects/:id` in `attendance.ts` with ownership checks. |
| **Claim Approval Governance** | Strict separation: official attendance vs projections vs provisional certificate adjustments. Students cannot grant themselves verified credit. Only institution-verified alters official attendance. | Zero certificate code exists. Previous UI text suggested student could mark claim "approved" to boost attendance. | **High (Integrity Risk)** | Build 3-tier state machine in schema and services. `student_reported_approved` updates provisional view only. |
| **Coverage Detection** | Explicit timings $\rightarrow$ slot; explicit full-day text $\rightarrow$ full-day; date-only $\rightarrow$ `unspecified` requiring student confirmation. Never assume full-day. | Feature is completely unbuilt. | **Medium (Architecture Policy)** | Encode these exact coverage evaluation rules into the backend claim reconciliation service. |
| **Calendar & Holidays** | Distinguish full-day holidays, individual class cancellations, and no-class days. Suppression applies to user's semester/timetable. Holidays/cancellations must never become absences. | No holiday table or routes. Timetable generates classes on every weekday, penalizing holidays. | **High (Calculation Error)** | Add `academic_holidays` table and check holiday dates before displaying expected classes in "Today". |
| **Correction Audit Trail** | Simplifying attendance correction UI must preserve backend accountability: original value, corrected value, timestamp, user in audit trail. | UI has compulsory text field; backend stores in `session_audit_logs`. | **Low (UX Polish)** | Make UI reason optional/auto-filled while preserving full auditable ledger in backend. |
| **Semester Experience** | Emphasize current term; hide lifecycle complexity (`upcoming`/`archived`) from dashboard; preserve historical schema and attendance. | Dashboard header displays raw lifecycle badges, archive buttons, and switcher directly on main page. | **Medium (UX Complexity)** | Streamline Dashboard header to show Current Term. Move multi-semester switcher to Settings/Profile menu. |
| **OCR Strategy** | Vault must work manual-first. OCR is an optional pre-fill accelerator. Zero disruption if AI is offline. | Previous discussions assumed Gemini Vision was required upfront for the vault. | **Medium (Operational Reliability)** | Build manual document upload and claim workflow first in Workstream 6. Defer OCR to an optional accelerator. |

---

## 10. Recommended Implementation Sequence & Execution Plan

Execution must proceed sequentially across seven distinct workstreams. Each workstream is gated by rigorous acceptance criteria, automated tests, and git checkpoints.

```mermaid
flowchart TD
    W0["Workstream 0: Complete Architecture Audit<br/>(docs/attendwise-architecture-audit.md)"]
    W1["Workstream 1: Subject & Semester Foundation<br/>(PUT/DELETE API, Non-destructive Term Simplification, Auto-seed Removal)"]
    W2["Workstream 2: Attendance Engine & Data Integrity<br/>(Authoritative Single Calculation Path, Session Validation, Audit Accountability)"]
    W3["Workstream 3: Timetable Foundation<br/>(Edge-case input hardening, Archived Subject Handling)"]
    W4["Workstream 4: Calendar & Holiday Foundation<br/>(Full-day Holidays, Class Cancellations, No-class Days)"]
    W5["Workstream 5: Planner & Calculation Foundation<br/>(Deterministic 'What-if' Simulation Sandbox)"]
    W6["Workstream 6: Certification Vault Foundation<br/>(Manual-First Upload, 3-Tier Governance, Slot Reconciliation)"]
    W7["Workstream 7: State Management & Cleanup<br/>(Remove Chatbot tab, Eliminate Dual-State Divergence, Build Pass)"]

    W0 --> W1 --> W2 --> W3 --> W4 --> W5 --> W6 --> W7
```

### Detailed Phase Breakdown

#### Workstream 1: Subject and Semester Foundation (P0 — Blocker)
- **Scope:**
  - Implement `PUT /api/subjects/:id` (update name, code, type, threshold, personalTarget, unitWeight, instructor, room).
  - Implement non-destructive `DELETE /api/subjects/:id` and safe archival (`isArchived: true`); disallow hard-deleting subjects with historical sessions.
  - Enforce duplicate active subject validation in the same semester.
  - Eliminate mock subject auto-seeding in `lib/useAttendance.tsx`.
  - Simplify dashboard semester presentation to focus on Current Term while preserving historical relations.
- **Dependencies:** Existing `subjects` and `semesters` tables.
- **Verification Gate:** Integration tests for subject update/archive, foreign-key safety, duplicate prevention, and 0-subject onboarding empty state.

#### Workstream 2: Attendance Engine and Data Integrity (P0 — Blocker)
- **Scope:**
  - Standardize on single authoritative backend calculation path (`computeSubjectAttendance`).
  - Eliminate duplicated inline math in `useAttendance.tsx`.
  - Simplify student correction UI while strictly preserving backend audit trail accountability (original value, corrected value, timestamp, responsible user).
  - Add edge-case unit/integration tests (zero conducted, 100% boundary, impossible target warning, canceled classes).
- **Dependencies:** Workstream 1.
- **Verification Gate:** 100% test pass rate across `calculator.test.ts` and `attendance-api.test.ts`.

#### Workstream 3: Timetable Foundation (P1 — High)
- **Scope:**
  - Harden time parsing and overlap validation during slot updates (`PUT /api/timetable/:id`).
  - Ensure timetable queries cleanly handle archived subjects without leaking UUIDs.
  - Prevent frontend mock slugs from ever being submitted to the backend.
- **Dependencies:** Workstream 1.
- **Verification Gate:** 23 passing tests in `timetable.test.ts` plus regression tests for partial-time updates.

#### Workstream 4: Calendar and Holiday Foundation (P1 — High)
- **Scope:**
  - Create forward migration for `academic_holidays` table.
  - Distinguish full-day holidays, individual class cancellations, and no-class days.
  - Build endpoints: `GET /api/holidays`, `POST /api/holidays`, `DELETE /api/holidays/:id`.
  - Reconcile with daily logger (`components/Today.tsx`): holidays suppress expected class generation and are excluded from absence tallies for the user's semester.
- **Dependencies:** Workstreams 1 & 2.
- **Verification Gate:** Automated test verifying that classes on a designated holiday do not count as absences or degrade percentage.

#### Workstream 5: Planner and Calculation Foundation (P1 — High)
- **Scope:**
  - Build deterministic simulation engine for future absences and recovery scenarios.
  - Factor in timetable slots, scheduled holidays, and canceled classes.
  - Build interactive "What-if" sandbox component.
  - Maintain strict separation: official actual attendance vs future projections vs provisional adjustments.
- **Dependencies:** Workstreams 2, 4.
- **Verification Gate:** Pure unit tests verifying multi-week projection accuracy.

#### Workstream 6: Certification Vault Foundation (Manual-First) (P0 — Blocker)
- **Scope:**
  - Create forward migration for `certificates`, `attendance_claims`, and `claim_items` respecting established cardinality (1 cert $\rightarrow$ many claims; 1 claim $\rightarrow$ many session items).
  - Add disk storage adapter (`storage/certificates/<userId>/...`) with streaming download route.
  - Build manual claim submission workflow: file upload, manual metadata entry, timetable slot matching.
  - Implement 3-tier claim governance: `pending`, `student_reported_approved`, `institution_verified_approved`.
  - Ensure student-reported approval only affects provisional views; only institution-verified approval alters official attendance calculations.
- **Dependencies:** Workstreams 1, 2, 3, 5.
- **Verification Gate:** End-to-end integration test verifying that student-reported approval updates provisional metrics only, and verified approval updates official attendance.

#### Workstream 7: State Management and Final Cleanup (P1 — High)
- **Scope:**
  - Remove dead "Assistant" tab from `src/App.tsx`.
  - Clean up legacy localStorage fallback dual-state in `useAttendance.tsx`.
  - Verify that no credentials, secrets, or mock fallbacks pollute production builds.
  - Run full test suite, TypeScript check (`tsc --noEmit`), and production bundle (`vite build`).
- **Dependencies:** Workstreams 1–6.
- **Verification Gate:** Zero lint errors, zero test failures, zero dead navigation references.

---

## 11. Realistic Effort & Complexity Estimation

Based on actual codebase metrics (8 database tables, 24 API routes, 3,534 compiled frontend modules, 89 existing passing tests), the implementation effort is estimated as follows:

| Workstream | Primary Deliverables | Relative Complexity | Estimated Engineering Days | Risk Level |
|---|---|---|---|---|
| **Workstream 0** | Comprehensive Architecture Audit | Low | **Completed** | Low |
| **Workstream 1** | Subject PUT/DELETE API, Non-Destructive Safe Archival, Auto-seed Removal, Term Simplification | Medium | **1.5 Days** | Low |
| **Workstream 2** | Authoritative Calc Unification, Audit Accountability, Simplified Correction UI | Medium | **1.5 Days** | Low (Regression risk mitigated by existing test suite) |
| **Workstream 3** | Timetable Validation Hardening & Archived Subject Safety | Low-Medium | **1.0 Day** | Low |
| **Workstream 4** | Academic Holidays Schema (Full-day/Breaks/Cancellations), API & Session Suppression | Medium | **1.5 Days** | Medium (Calendar/session interaction) |
| **Workstream 5** | Deterministic Planner Simulator & Projection Math | Medium | **2.0 Days** | Low (Pure mathematical logic) |
| **Workstream 6** | Certification Vault Schema, Storage, Manual Claim Flow & 3-Tier Governance | High | **3.0 Days** | Medium-High (New subsystem, strict governance) |
| **Workstream 7** | Dead Code Removal (Assistant tab), Dual-State Cleanup & Build Verification | Low-Medium | **1.5 Days** | Low |
| **Total Foundation Milestone** | | | **12.0 Engineering Days** | |

---

*End of Workstream 0 Architecture Audit & Clarifications.*

