# ATTENDWISE — IMPLEMENTATION ROADMAP & MILESTONE BLUEPRINT
**Document Version:** 1.0.0  
**Target Date:** October 25, 2026  
**Final Production Target:** December 31, 2026  
**Technical Lead:** Antigravity Full-Stack Software Architect  

---

## Roadmap Overview

The implementation roadmap is broken into 7 sequential, independently verifiable milestones designed to transition AttendWise from an unverified prototype into a robust, production-grade application.

```mermaid
gantt
    title AttendWise Engineering Milestones
    dateFormat  YYYY-MM-DD
    section Milestones
    M0 - Repository Audit & Architecture        :done, m0, 2026-10-25, 2026-10-26
    M1 - Foundation, Database & Auth            :active, m1, 2026-10-27, 2026-11-08
    M2 - Attendance Core & Deterministic Engine :m2, 2026-11-09, 2026-11-21
    M3 - Timetable & Portal Reconciliation     :m3, 2026-11-22, 2026-12-05
    M4 - Certificates Vault & Claims Workflow   :m4, 2026-12-06, 2026-12-18
    M5 - Attendance Planner & Projections       :m5, 2026-12-19, 2026-12-26
    M6 - Pilot Hardening & Production Launch   :m6, 2026-12-27, 2026-12-31
```

---

## Milestone 0 — Repository Audit & Baseline Verification
*Status: COMPLETED (October 25, 2026)*

- **Deliverables:**
  - `docs/PROJECT_AUDIT.md`: Complete stack inspection, build verification, and flaw analysis.
  - `docs/REQUIREMENTS_MATRIX.md`: 36-point PRD coverage matrix with risk ratings.
  - `docs/TARGET_ARCHITECTURE.md`: ER data model, data isolation, and baseline reconciliation design.
  - `docs/IMPLEMENTATION_ROADMAP.md`: Granular milestone execution plan.
  - `docs/OPEN_DECISIONS.md`: Strategic trade-offs requiring user review and sign-off.
- **Key Findings:** Identified 2 compilation errors in `Chatbot.tsx`, fatal double-counting bug during manual sync, complete absence of server/DB/auth, and insecure client-side API key injection.

---

## Milestone 1 — Foundation: Project Structure, Database & Authentication
*Estimated Window: October 27 – November 8, 2026*

### Prerequisites
- Completion and user approval of Milestone 0 audit and architectural decisions.
- PostgreSQL database provisioned locally or in development container.

### Files & Modules to Create / Modify
- `server/index.ts`: Backend entrypoint (Node/Express with TypeScript).
- `server/db/schema.ts`: Drizzle ORM schema definitions (Users, Sessions, Semesters).
- `server/db/migrations/`: Automated versioned migration scripts via Drizzle Kit.
- `server/middleware/auth.ts`: Session cookie validation and user context injection.
- `server/routes/auth.ts`: Register, login, logout, and `/api/auth/me` endpoints.
- `src/lib/api.ts`: Typed fetch client with error interceptors and CSRF handling.
- `src/context/AuthContext.tsx`: Client-side user session provider.
- `vite.config.ts`: Proxy `/api` requests to backend server during development.

### Implementation Tasks
1. Set up a lightweight, robust Express TypeScript server in `server/` with CORS and security headers (`helmet`).
2. Define Drizzle ORM schema for `users`, `sessions`, and `semesters`.
3. Implement Argon2id password hashing and secure, HTTP-only cookie session management.
4. Build authentication API endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
5. Integrate `AuthContext` into frontend with protected route wrappers.
6. Configure Vitest test runner for backend integration testing.

### Automated Tests
- Unit tests for password hashing and verification (`server/utils/auth.test.ts`).
- Integration tests for registration, authentication cookies, and session invalidation (`server/routes/auth.test.ts`).
- Middleware authorization tests: verify unauthenticated requests to protected endpoints return 401.

### Manual Verification Steps
1. Start dev environment (`npm run dev`) and verify Vite server proxies `/api` calls.
2. Register a new user account through a registration form.
3. Inspect DevTools cookies: confirm `session_id` is set with `HttpOnly`, `Secure`, and `SameSite=Lax`.
4. Refresh browser: verify user session persists without re-authenticating.
5. Log out: verify cookie is cleared and user is redirected to login screen.

### Definition of Done
- Database migrations execute cleanly via `npm run db:migrate`.
- User can sign up, log in, persist session across page reloads, and log out.
- Server rejects unauthorized requests with typed 401/403 responses.

---

## Milestone 2 — Attendance Core & Deterministic Calculation Engine
*Estimated Window: November 9 – November 21, 2026*

### Prerequisites
- Milestone 1 completed (authenticated user context and database connectivity).

### Files & Modules to Create / Modify
- `core/attendance/calculator.ts`: Pure, deterministic calculation engine.
- `core/attendance/calculator.test.ts`: Exhaustive test suite covering all edge cases.
- `server/db/schema.ts`: Add `subjects`, `attendance_baselines`, `class_sessions`, `session_audit_logs`.
- `server/routes/attendance.ts`: Subject CRUD, baseline configuration, and daily logging endpoints.
- `src/lib/useAttendance.tsx`: Refactor from `localStorage` to backend API queries via React Query.
- `src/components/Today.tsx`: Connect day views to verified server ledger.
- `src/components/Dashboard.tsx`: Bind stats cards to unrounded calculation output.

### Implementation Tasks
1. Write pure calculation functions in `core/attendance/calculator.ts`:
   - Exact percentage calculation: unrounded floating point with safe zero-division guard.
   - Configurable target `T` (e.g. 75%, 85%) for "Classes Needed" and "Maximum Bunks Allowed".
   - Bounded percentage ranges for datasets containing `Unknown` sessions.
2. Build baseline setup module supporting:
   - Method 1: Exact-Count with immutable `effective_date`.
   - Method 2: Percentage-Only with confidence flag and estimation guards.
   - Method 3: Historical Reconstruction from Day 1.
   - Method 4: Starting from Today.
3. Build class-session ledger endpoints:
   - `POST /api/sessions/log`: Record Present, Absent, Cancelled, Unknown.
   - Enforce database uniqueness constraint on `(user_id, subject_id, session_date, period_number)`.
4. Implement audit history: any update to a past session creates an append-only log in `session_audit_logs`.
5. Migrate `useAttendance` React hook to fetch and mutate server state.

### Automated Tests
- Unit tests for `calculator.ts`: 100% test coverage including:
  - 0 total classes.
  - Perfect attendance (100%).
  - Zero attendance (0%).
  - Fractional percentages (e.g. 74.99% vs 75.00% threshold).
  - High target calculations where target exceeds current trajectory.
- API integration tests:
  - Record attendance -> recalculate stats -> assert exact numbers.
  - Attempt logging duplicate session -> verify atomic conflict handling.
  - Audit logging verification on session update.

### Manual Verification Steps
1. Create a subject (e.g., Mathematics, target 75%).
2. Set an exact baseline: 15 attended, 20 conducted through Oct 1.
3. Log 3 Present and 1 Absent after Oct 1: verify dashboard displays $18 / 24 = 75.0\%$.
4. Edit a logged session from Absent to Present: check audit log table in database.

### Definition of Done
- No attendance calculation logic exists in raw UI components.
- Zero double-counting between baseline and subsequent daily logs.
- Math engine passes 100% of unit tests without floating-point rounding errors.

---

## Milestone 3 — Timetable & Portal Reconciliation
*Estimated Window: November 22 – December 5, 2026*

### Prerequisites
- Milestone 2 completed (subjects and class-session ledger functional).

### Files & Modules to Create / Modify
- `server/db/schema.ts`: Add `timetable_sessions`, `portal_snapshots`, `portal_snapshot_items`.
- `server/routes/timetable.ts`: Timetable template management and on-demand session expander.
- `server/routes/reconciliation.ts`: Snapshot import and discrepancy detection.
- `src/components/TimetableEditor.tsx`: Responsive weekly schedule builder.
- `src/components/ReconciliationWizard.tsx`: Side-by-side portal discrepancy resolution screen.
- `src/components/Today.tsx`: Populate daily view directly from expanded timetable sessions.

### Implementation Tasks
1. Implement recurring weekly timetable editor (Monday–Sunday) with multi-slot support and period numbers.
2. Build lazy template session expander: automatically generates day records for active timetable slots without duplicate risk.
3. Implement `portal_snapshots` module:
   - Allow students to enter official portal numbers (attended & conducted) with a capture date.
4. Implement automated discrepancy detector:
   - Compares snapshot against calculated state on that date.
   - Highlights exact discrepancies (e.g., "Portal shows 2 more absences than AttendWise").
5. Build guided reconciliation interface:
   - One-click option to establish the snapshot as a new verified baseline.
   - Option to mark specific past sessions as disputed or corrected.

### Automated Tests
- Schedule expander tests: test recurring generation across 30 days; assert exact number of sessions generated.
- Unique constraint verification: assert duplicate insert triggers `DO NOTHING` or returns existing record.
- Snapshot discrepancy tests: verify correct delta calculation across matching and mismatched counts.

### Manual Verification Steps
1. Enter weekly timetable with 4 classes on Tuesday and 3 on Wednesday.
2. Open Today view for Tuesday: confirm all 4 slots render with correct start and end times.
3. Log a portal snapshot with higher conducted count: confirm discrepancy wizard flags the mismatch.
4. Apply snapshot as new baseline: confirm subsequent dashboard stats accurately reflect the new baseline.

### Definition of Done
- User can configure a recurring timetable and see classes automatically populate daily views.
- No duplicate class sessions can be generated under any navigation sequence.
- Portal snapshots can be imported and reconciled without corrupting existing logs.

---

## Milestone 4 — Certificates Vault & Attendance Claims
*Estimated Window: December 6 – December 18, 2026*

### Prerequisites
- Milestones 1 & 2 completed (authenticated user and persistent class sessions).

### Files & Modules to Create / Modify
- `server/services/storage.ts`: Disk / S3 file storage adapter with MIME validation.
- `server/db/schema.ts`: Add `certificates`, `events`, `attendance_claims`, `claim_sessions`.
- `server/routes/certificates.ts`: Secure multipart upload, metadata search, and file streaming.
- `server/routes/claims.ts`: Claim preparation, class matching, and decision tracking.
- `src/components/CertificatesVault.tsx`: Certificate library with preview, tags, and search.
- `src/components/ClaimBuilder.tsx`: Claim creation modal linking event dates to missed classes.

### Implementation Tasks
1. Implement private storage service with strict file inspection (validates magic bytes for PDF, PNG, JPEG; rejects files >10MB).
2. Build certificate upload and metadata management:
   - Store physical file in `storage/certificates/<userId>/<uuid>.<ext>`.
   - Store metadata (title, category, issue_date, event_id) in `certificates` table.
3. Build secure streaming endpoint: `GET /api/certificates/:id/file` ensuring caller owns the file.
4. Implement Events entity (e.g. Hackathon, Sports Meet) and associate certificates.
5. Implement Claim Preparation Engine:
   - Given an event date range $[D_{\text{start}}, D_{\text{end}}]$, automatically identify all timetable sessions during that window.
   - Prompt student to select which sessions were missed due to the event.
6. Build Claim Lifecycle Manager:
   - Status transitions: `Draft -> Submitted -> Approved | Rejected`.
   - On approval: calculate and store institutional exemption units without altering physical absence log.

### Automated Tests
- File upload validation tests: assert `.exe` renamed to `.png` is rejected via MIME check.
- Authorization isolation tests: assert User B receives 404 when attempting to download User A's certificate.
- Claim matching test: verify event over Friday matches Friday's scheduled classes and none from Thursday.
- Dual-metric test: verify approved claim updates Institutional % while leaving Physical % unchanged.

### Manual Verification Steps
1. Upload a sample PDF certificate; verify upload progress and metadata display.
2. Click to view certificate: verify file streams inline in browser preview.
3. Attempt to fetch file URL directly from an unauthenticated session: verify request is blocked.
4. Create an event "Tech Symposium" (Friday Oct 30) and link certificate.
5. Generate claim: confirm Friday's missed classes are detected and added to claim.
6. Mark claim approved: confirm "On-Duty Adjusted Attendance" metric updates on Dashboard.

### Definition of Done
- Certificates are stored securely and inaccessible to unauthorized users.
- Claims link verified events to specific class sessions.
- Physical absence records remain intact and untampered when institutional claims are approved.

---

## Milestone 5 — Attendance Planner & Predictive Projections
*Estimated Window: December 19 – December 26, 2026*

### Prerequisites
- Milestones 2, 3, and 4 completed (active semester, timetable, and ledger).

### Files & Modules to Create / Modify
- `core/planner/projection.ts`: Future attendance simulator.
- `server/routes/planner.ts`: Calendar exceptions, planned absence, and projection endpoints.
- `src/components/Planner.tsx`: Calendar view with future projections and candidate day-off insights.
- `src/components/Dashboard.tsx`: Add proactive projection alerts and risk warnings.

### Implementation Tasks
1. Implement `calendar_exceptions` CRUD for university holidays and study breaks.
2. Build future projection engine:
   - Counts total scheduled classes from current date to `semester.end_date` minus holidays.
   - Simulates attendance trajectory under three scenarios:
     1. Attend all remaining classes (Maximum Possible).
     2. Maintain current pace.
     3. Take planned absences into account.
3. Build "Candidate Day-Off" algorithm:
   - Analyzes upcoming days of the week.
   - Evaluates impact of missing a specific day across all subjects scheduled that day.
   - Surfaces responsible recommendations: *"Taking next Monday off keeps all subjects above 75%, but your Physics margin drops to 1 class."*
4. Implement uncertainty and safety warnings for subjects near the danger threshold.

### Automated Tests
- Projection engine tests: verify projection counts correctly skip holidays and semester end dates.
- Candidate day-off tests: verify algorithm correctly flags a day off that would breach attendance minimum.

### Manual Verification Steps
1. Add a semester holiday for next Wednesday.
2. Open Planner: verify Wednesday shows no scheduled classes and projections exclude it.
3. Mark a planned absence for next Thursday: observe real-time projected percentage shift.
4. Verify candidate day-off card provides explainable rationale.

### Definition of Done
- Projections accurately reflect calendar constraints and remaining scheduled periods.
- Students receive explainable, safe advice on absence consequences without hallucinations.

---

## Milestone 6 — Pilot Readiness & Production Hardening
*Estimated Window: December 27 – December 31, 2026*

### Prerequisites
- All functional milestones (M1–M5) implemented and verified.

### Files & Modules to Create / Modify
- `playwright.config.ts`: End-to-end browser test configuration.
- `e2e/attendance-flow.spec.ts`: E2E test covering full student workflow.
- `server/utils/backup.ts`: Database export and automated backup script.
- `docs/DEPLOYMENT.md`: Production deployment guide (Docker, PostgreSQL, environment variables).
- `docs/LIMITATIONS.md`: Documented system boundaries and pilot constraints.

### Implementation Tasks
1. Execute end-to-end test suite simulating complete student lifecycle:
   - Registration -> Onboarding Baseline -> Timetable Entry -> Daily Logging -> Certificate Upload -> Claim Creation -> Planner Simulation.
2. Security audit:
   - Run automated security scanners (OWASP dependency check, npm audit).
   - Test for parameter tampering, SQL injection, and path traversal in file uploads.
3. Accessibility & Responsive audit:
   - Test keyboard navigation across all modals and dialogs.
   - Verify mobile layout rendering on standard viewport sizes (375px to 1440px).
4. Implement single-click JSON data export and secure account deletion.
5. Create production containerization (`Dockerfile`, `docker-compose.yml`) and backup verification.

### Automated Tests
- Playwright E2E test passing on Chromium, Firefox, and WebKit.
- Zero high or critical security vulnerabilities in production dependencies.

### Manual Verification Steps
1. Perform fresh setup on clean database using Docker compose.
2. Run data export: inspect resulting JSON payload for completeness.
3. Execute account deletion: verify all associated rows and physical certificate files are purged.

### Definition of Done
- AttendWise is stable, secure, fully tested, documented, and ready for deployment to student pilot users prior to December 31, 2026.
