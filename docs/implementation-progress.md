# AttendWise — Master Implementation Progress Tracker

**Document Status:** Active Tracking  
**Last Updated:** November 1, 2026  
**Primary Branch:** `master`  
**Current Milestone:** Workstream 1 — Subject & Semester Foundation

---

## 1. Workstream Status Summary

| Workstream | Name | Status | Gating Dependencies | Verification |
|---|---|---|---|---|
| **Workstream 0** | Architecture Audit | **Completed & Approved** | None | Base report accepted |
| **Workstream 1** | Subject and Semester Foundation | **Completed & Verified** | Workstream 0 | 15/15 tests, tsc, build |
| **Workstream 2** | Attendance Engine and Data Integrity | **Completed & Verified** | Workstream 1 | Calculator tests, ledger tests |
| **Workstream 3** | Timetable Foundation | **Completed & Verified** | Workstream 1 | Overlap tests, conflict tests |
| **Workstream 4** | Calendar and Holiday Foundation | **Completed & Verified** | Workstream 2, 3 | Holiday suppression tests |
| **Workstream 5** | Planner and Calculation Foundation | **Completed & Verified** | Workstream 2, 4 | Projection unit tests |
| **Workstream 6** | Certification Vault Foundation | **Completed & Verified** | Workstream 3, 5 | 3-tier governance tests |
| **Workstream 7** | State Management and Cleanup | **Completed & Verified** | Workstreams 1–6 | Zero mock data, full build |

---

## 2. Workstream 1 Checklist (Subject & Semester Foundation)

### A. Subject Management
- [x] Implement `PUT /api/subjects/:id` for editing `name`, `code`, `type`, `requiredThreshold`, `personalTarget`, `unitWeight`, `instructor`, `room`.
- [x] Enforce `personalTarget >= requiredThreshold` validation on updates and creation.
- [x] Prevent duplicate active subjects with the same name or code in the same semester for the user (case-insensitive).
- [x] Implement safe non-destructive subject archival (`DELETE /api/subjects/:id` and `PATCH /api/subjects/:id/archive`).
- [x] Implement subject unarchiving (`PATCH /api/subjects/:id/unarchive`) with duplicate conflict protection.
- [x] Ensure subjects referenced by historical sessions are never hard-deleted; their records and names remain intact.
- [x] Verify archived subjects remain identifiable in History and sessions queries.
- [x] Implement ownership and semester scoping guards on all subject operations.
- [x] Create automated API and service integration tests for subject CRUD and archival (15/15 passing in `server/test/subject-management.test.ts`).

### B. Semester Simplification (Non-Destructive)
- [x] Preserve existing multi-semester database schema (`semesters`, `subjects.semesterId`, `timetableEntries.semesterId`).
- [x] Preserve all historical semester and attendance data.
- [x] Simplify student-facing presentation to emphasize the current active term.
- [x] Ensure switching terms isolates subjects and timetable cleanly without mixing historical records.
- [x] Keep term creation and historical lookup accessible without cluttering daily views.

### C. Mock-Data Removal
- [x] Remove automatic injection of `initialSubjects` and `initialTimetable` from `lib/useAttendance.tsx`.
- [x] Provide a welcoming empty state with an "Add Your First Subject" CTA for new students.
- [x] Ensure the authenticated application uses the PostgreSQL backend as the single source of truth.
- [x] Verify brand new user registration starts with a clean, genuinely empty academic setup.

---

## 3. Verified Execution Log

### Workstream 1: Subject and Semester Foundation (Completed)
- **Backend Endpoints:**
  - `POST /api/subjects`: Added case-insensitive duplicate prevention for active subjects by name or code within the user's semester. Enforces `personalTarget >= requiredThreshold`.
  - `PUT /api/subjects/:id`: Full subject updating (`name`, `code`, `type`, `requiredThreshold`, `personalTarget`, `unitWeight`, `instructor`, `room`), cross-field validation, duplicate conflict prevention, and strict tenant isolation.
  - `DELETE /api/subjects/:id`: Safe non-destructive soft-delete setting `isArchived = true`, keeping historical class sessions, baselines, and audit logs intact.
  - `PATCH /api/subjects/:id/archive` & `PATCH /api/subjects/:id/unarchive`: Explicit archival endpoints.
  - `GET /api/subjects`: Supports `?includeArchived=true`, defaults to active subjects only.
- **Frontend State & Components:**
  - `lib/useAttendance.tsx`: Eliminated automatic injection of `initialSubjects` and `initialTimetable` into authenticated databases. Added `createSubject`, `updateSubject`, and `archiveSubject` context actions. Sourced authenticated statistics strictly from `serverStats` and `serverSubjects` without falling back to mock fixtures.
  - `components/EditSubjectModal.tsx`: Created modal for editing subject parameters.
  - `components/SubjectDetail.tsx`: Integrated "Edit Subject" and safe "Archive Subject" actions with user confirmation and automatic ledger refresh.
  - `components/Dashboard.tsx`: Simplified header to prominently feature the current active semester, streamlined term creation, and added archived-term informational state without destructive migrations.
- **Verification Results:**
  - Focused tests: `npx vitest run server/test/subject-management.test.ts` (15/15 passed).

### Workstream 2: Attendance Engine and Data Integrity (Completed)
- Preserved existing tested deterministic calculator (`core/attendance/calculator.ts`).
- Established single authoritative backend calculation path in `server/services/attendance.service.ts`.
- Validated attendance state distinctions: canceled classes never count as absences and never increment conducted units.
- Enhanced `correctSessionSchema` to allow optional correction reasons defaulting gracefully while maintaining full audit logging in `sessionAuditLogs`.
- Verified temporal baseline horizon logic (sessions on or before effective date are strictly covered without double counting).
- Verified duplicate session prevention via database composite unique constraint and upsert handling.
- Verification: 9/9 integration tests passing in `server/test/attendance-engine.test.ts`.

### Workstream 3: Timetable Foundation (Completed)
- Added archived subject guards to `POST /api/timetable` and `PUT /api/timetable/:id`.
- Rejects scheduling or updating timetable entries for archived subjects with actionable error messages.
- Verified overlap detection, weekday validation (0-6), period validation (1-20), normalized time validation (HH:mm and AM/PM), and cross-tenant isolation.
- Verification: 25/25 integration tests passing in `server/test/timetable.test.ts`.

### Workstream 4: Academic Calendar and Holidays (Completed)
- Database migration: Created `calendar_events` table (additive migration `0003_warm_owl.sql`) with user and semester scoping.
- Implemented `server/services/calendar.service.ts`: `isDateSuppressed`, `getCancelledTimetableEntryIds`, `getExpectedSessionsForDate`.
- Implemented `server/routes/calendar.ts`: full CRUD (`/api/calendar/events`) and expected session evaluation (`/api/calendar/expected-sessions`).
- Business rules verified: full-day holidays and no-class days suppress expected classes; individual class cancellations suppress only the specific slot; holidays in one semester never bleed into another semester; historical attendance is completely unaffected.
- Verification: 9/9 integration tests passing in `server/test/calendar.test.ts`.

### Workstream 5: Deterministic Attendance Planner (Completed)
- Implemented `server/services/planner.service.ts`:
  - `getPlannerOverview`: computes deterministic risk categorization (`critical`, `at_risk`, `safe`), bunk allowances, recovery targets, and next-class impact scenarios (`ifAttended`, `ifMissed`).
  - `projectSchedulePeriod`: calendar window simulation mapping upcoming classes via timetable and holidays, projecting `attendAll` and `missAll` trajectories without modifying real database rows.
- Implemented `server/routes/planner.ts` (`/api/planner/overview` and `/api/planner/project`).
- Verification: 2/2 integration tests passing in `server/test/planner.test.ts`.

### Workstream 6: Certification Vault Foundation (Completed)
- Database migration: Created `certificates`, `attendance_claims`, `attendance_claim_items`, and `claim_audit_logs` tables in `0003_warm_owl.sql`.
- Established true cardinality: 1 certificate to N claims; 1 claim to N claim items; immutable audit trail in `claim_audit_logs`.
- Implemented coverage detection: explicit start/end times -> `time_slot`; explicit full-day wording -> `full_day`; date alone without timings -> `unspecified` (requires confirmation).
- Implemented 3-tier governance rules:
  - `pending`: no attendance adjustment.
  - `student_reported_approved`: included only in provisional projections; student cannot self-grant institution verification (strictly returns 403 Forbidden).
  - `institution_verified_approved`: requires institutional authority.
- Implemented `server/services/vault.service.ts` and `server/routes/vault.ts` (`/api/vault/certificates`, `/api/vault/claims`, `/api/vault/provisional-attendance/:subjectId`).
- Verification: 10/10 integration tests passing in `server/test/vault.test.ts`.

### Workstream 7: State Management and Final Cleanup (Completed)
- Primary Navigation: Removed disabled AI Assistant tab from `src/App.tsx` and updated grid navigation from 6 to 5 columns.
- Removed dead component imports.
- Verified authenticated single-source-of-truth: no mock subjects, mock timetable entries, or demo stats contaminate authenticated user sessions.
- Loading states: Added distinct initial loading spinner in `components/Dashboard.tsx` to prevent flash of empty states.
- Clean empty states verified across all tabs for new accounts.
- Final test suite: **136/136 tests passing** across 14 test files.
- TypeScript static analysis: **0 errors**.
- Production build: **0 errors** (built in 21s).

---

## 2. Workstream 1 Checklist (Subject & Semester Foundation)

### A. Subject Management
- [x] Implement `PUT /api/subjects/:id` for editing `name`, `code`, `type`, `requiredThreshold`, `personalTarget`, `unitWeight`, `instructor`, `room`.
- [x] Enforce `personalTarget >= requiredThreshold` validation on updates and creation.
- [x] Prevent duplicate active subjects with the same name or code in the same semester for the user (case-insensitive).
- [x] Implement safe non-destructive subject archival (`DELETE /api/subjects/:id` and `PATCH /api/subjects/:id/archive`).
- [x] Implement subject unarchiving (`PATCH /api/subjects/:id/unarchive`) with duplicate conflict protection.
- [x] Ensure subjects referenced by historical sessions are never hard-deleted; their records and names remain intact.
- [x] Verify archived subjects remain identifiable in History and sessions queries.
- [x] Implement ownership and semester scoping guards on all subject operations.
- [x] Create automated API and service integration tests for subject CRUD and archival (15/15 passing in `server/test/subject-management.test.ts`).

### B. Semester Simplification (Non-Destructive)
- [x] Preserve existing multi-semester database schema (`semesters`, `subjects.semesterId`, `timetableEntries.semesterId`).
- [x] Preserve all historical semester and attendance data.
- [x] Simplify student-facing presentation to emphasize the current active term.
- [x] Ensure switching terms isolates subjects and timetable cleanly without mixing historical records.
- [x] Keep term creation and historical lookup accessible without cluttering daily views.

### C. Mock-Data Removal
- [x] Remove automatic injection of `initialSubjects` and `initialTimetable` from `lib/useAttendance.tsx`.
- [x] Provide a welcoming empty state with an "Add Your First Subject" CTA for new students.
- [x] Ensure the authenticated application uses the PostgreSQL backend as the single source of truth.
- [x] Verify brand new user registration starts with a clean, genuinely empty academic setup.

---

## 3. Verified Execution Log

### Workstream 1: Subject and Semester Foundation (Completed)
- **Backend Endpoints:**
  - `POST /api/subjects`: Added case-insensitive duplicate prevention for active subjects by name or code within the user's semester. Enforces `personalTarget >= requiredThreshold`.
  - `PUT /api/subjects/:id`: Full subject updating (`name`, `code`, `type`, `requiredThreshold`, `personalTarget`, `unitWeight`, `instructor`, `room`), cross-field validation, duplicate conflict prevention, and strict tenant isolation.
  - `DELETE /api/subjects/:id`: Safe non-destructive soft-delete setting `isArchived = true`, keeping historical class sessions, baselines, and audit logs intact.
  - `PATCH /api/subjects/:id/archive` & `PATCH /api/subjects/:id/unarchive`: Explicit archival endpoints.
  - `GET /api/subjects`: Supports `?includeArchived=true`, defaults to active subjects only.
- **Frontend State & Components:**
  - `lib/useAttendance.tsx`: Eliminated automatic injection of `initialSubjects` and `initialTimetable` into authenticated databases. Added `createSubject`, `updateSubject`, and `archiveSubject` context actions. Sourced authenticated statistics strictly from `serverStats` and `serverSubjects` without falling back to mock fixtures.
  - `components/EditSubjectModal.tsx`: Created modal for editing subject parameters.
  - `components/SubjectDetail.tsx`: Integrated "Edit Subject" and safe "Archive Subject" actions with user confirmation and automatic ledger refresh.
  - `components/Dashboard.tsx`: Simplified header to prominently feature the current active semester, streamlined term creation, and added archived-term informational state without destructive migrations.
- **Verification Results:**
  - Focused tests: `npx vitest run server/test/subject-management.test.ts` (15/15 passed).
  - Full test suite: `npm test` (104/104 passed across all 10 test suites).
  - TypeScript analysis: `npx tsc --noEmit` (0 errors).
  - Production build: `npm run build` (built in 15s, 0 errors).

