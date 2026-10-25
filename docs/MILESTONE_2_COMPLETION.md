# AttendWise — Milestone 2 Completion Report
## Deterministic Attendance Engine, Historical Baselines & Persistent Class Ledger

### 1. Executive Summary
Milestone 2 establishes AttendWise's verified, deterministic attendance foundation. The architecture transitions the platform from a client-side localStorage prototype to an enterprise-grade, multi-tenant persistence layer with zero-dependency calculation determinism, historical snapshot baselines, and a persistent class ledger with audit history.

All 53 unit and integration tests are passing, type-checking passes cleanly with 0 errors, and the production client bundle compiles successfully.

---

### 2. Architecture & Deliverables

#### 2.1 Pure Deterministic Attendance Engine (`core/attendance/calculator.ts`)
- **Zero runtime dependencies**: Pure TypeScript module free of React, Express, database, network, or storage dependencies.
- **Mathematical Formulations**:
  - Exact Percentage: `(attendedUnits / conductedUnits) * 100` (float with integer base).
  - Target Threshold Analysis:
    - Minimum needed classes: `smallest non-negative integer x` where `(A + x) / (C + x) >= r`.
    - Maximum bunk allowance: `largest non-negative integer k` where `A / (C + k) >= r`.
  - Edge cases handled:
    - Target of 100% when attendance is already imperfect (`Infinity` needed, `0` bunk allowance).
    - Already satisfied target: `0` classes needed.
    - Zero conducted units: Returns clean `0%` without `NaN` division.
    - Multi-unit lab sessions: Respects unit weighting (e.g. 2 units or 3 units per block).
    - Status outcomes: Attended (`+A, +C`), Absent (`+C`), Cancelled (`+0, +0`), Unknown (`+0, +0` in exact, bounded range `[min, max]` in projections).
- **Unit Test Suite**: 25 tests in `core/attendance/calculator.test.ts` verifying all required cases including floating-point comparison limits.

#### 2.2 Data Model & PostgreSQL Persistence
- Versioned Drizzle ORM migration `0001_empty_mojo.sql` introduces 4 new tables:
  1. `subjects`: UUID primary key, `semester_id`, `user_id`, `name`, `code`, `required_threshold` (numeric decimal, e.g. `75.00`), `personal_safety_target`, `counting_unit`, `instructor`, `room`.
  2. `attendance_baselines`: UUID pk, `subject_id`, `user_id`, `method` (`exact_counts`, `percentage_only`, `historical_reconstruction`, `start_from_today`), `effective_date`, `attended_units`, `conducted_units`, `reported_percentage`, `source_type`, `confidence`, `notes`.
  3. `class_sessions`: UUID pk, `subject_id`, `user_id`, `session_date`, `period_number`, `scheduled_start_time`, `scheduled_end_time`, `status` (`scheduled`, `completed`, `cancelled`), `attendance_outcome` (`attended`, `absent`, `cancelled`, `unknown`), `attendance_units`, `source_type`, `notes`.
     - **Unique Composite Constraint**: `(user_id, subject_id, session_date, period_number)` safely guarantees idempotency and prevents duplicates while allowing multiple periods on the same day for a subject.
  4. `session_audit_logs`: UUID pk, `session_id`, `user_id`, `previous_outcome`, `new_outcome`, `reason`, `metadata`, `created_at`.
- Strict user ownership foreign keys and indexing on `(user_id, subject_id, session_date)`.

#### 2.3 Baseline Temporal Horizon & Reconciliation
- **Horizon Rule**: A baseline's `effective_date` establishes an authoritative historical snapshot.
- All session records on or prior to `effective_date` are considered part of the historical baseline horizon.
- In `computeSubjectAttendance()` (`server/services/attendance.service.ts`), sessions are partitioned into:
  - `historicalSessions` (`sessionDate <= effectiveDate`): Kept for display and audit trail, but strictly excluded from ledger summation to guarantee zero double-counting.
  - `activeSessions` (`sessionDate > effectiveDate`): Summed with the baseline snapshot.
- **Percentage-Only Baselines**: When an exact count is unknown, the engine sets `exactCountsAvailable = false` and refuses to invent fake counts, providing safe bounded estimates rather than misleading student planning.

#### 2.4 Server API & User Authorization
Mounted at `/api`:
- `GET /api/subjects`: Lists user's subjects with their active baseline and aggregate stats.
- `POST /api/subjects`: Creates subject with threshold validation (e.g. `safetyTarget >= requiredThreshold`).
- `PUT /api/subjects/:id`: Updates subject details and thresholds.
- `GET /api/subjects/:id/baselines`: Lists subject historical baselines.
- `POST /api/subjects/:id/baselines`: Sets a new baseline, superseding previous snapshots from its effective date.
- `GET /api/sessions`: Lists sessions filtered by `subjectId` or date range `[startDate, endDate]`.
- `POST /api/sessions`: Records or upserts class sessions, honoring the unique composite period constraint.
- `POST /api/sessions/:id/correct`: Corrects session outcomes with mandatory auditable change logs.
- `GET /api/subjects/:id/stats`: Computes authoritative deterministic attendance metrics.
- `GET /api/attendance/overview`: Returns aggregated student statistics across all active subjects.

**Multi-Tenant Authorization**: All database queries enforce `eq(table.userId, authUserId)` to prevent cross-student data leakage (verified by automated tests).

#### 2.5 Frontend Integration & Safe Storage Migration
- `lib/useAttendance.tsx` refactored:
  - Authoritative data fetched from `/api/subjects`, `/api/sessions`, and `/api/attendance/overview`.
  - Non-destructive migration modal/alert (`LocalSyncBanner`) in `components/Dashboard.tsx` detects legacy `localStorage` records.
  - One-click `migrateLocalDataToServer()` migrates valid legacy logs to the backend ledger without data loss.
  - Settings component (`components/Settings.tsx`) provides baseline configuration (exact counts, percentage-only, effective date, and "Start from Today" safe resets).

---

### 3. Verification & Test Execution Results

All automated suites executed cleanly:
```bash
$ npm test
✓ core/attendance/calculator.test.ts (25 tests)
✓ server/test/crypto.test.ts (5 tests)
✓ server/test/baselines.test.ts (4 tests)
✓ server/test/attendance-api.test.ts (6 tests)
✓ server/test/auth-api.test.ts (9 tests)
✓ server/test/authorization.test.ts (4 tests)

Test Files  6 passed (6)
Tests  53 passed (53)
Duration  2.02s
```

Type checks and build:
- `npm run lint` (`tsc --noEmit`): 0 errors.
- `npm run build` (`vite build`): Built in 10.71s with 0 errors.
