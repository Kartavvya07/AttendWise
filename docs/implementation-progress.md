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
| **Workstream 2** | Attendance Engine and Data Integrity | Ready to Begin | Workstream 1 | Calculator tests, ledger tests |
| **Workstream 3** | Timetable Foundation | Not Started | Workstream 1 | Overlap tests, conflict tests |
| **Workstream 4** | Calendar and Holiday Foundation | Not Started | Workstream 2, 3 | Holiday suppression tests |
| **Workstream 5** | Planner and Calculation Foundation | Not Started | Workstream 2, 4 | Projection unit tests |
| **Workstream 6** | Certification Vault Foundation | Not Started | Workstream 3, 5 | 3-tier governance tests |
| **Workstream 7** | State Management and Cleanup | Not Started | Workstreams 1–6 | Zero mock data, full build |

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

