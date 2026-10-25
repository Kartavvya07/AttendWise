# ATTENDWISE — REQUIREMENTS COVERAGE MATRIX
**Audit Version:** 1.0.0  
**Audit Date:** October 25, 2026  
**Status Legend:**
- **Implemented and verified:** Functional, tested, and satisfies PRD requirements.
- **Partially implemented:** Code exists but lacks critical capabilities or edge-case handling.
- **UI only / mock implementation:** Visual elements exist but are backed by static/mock data or temporary state.
- **Missing:** Not present in the repository.
- **Broken:** Present in code but fails compilation, execution, or violates safety rules.
- **Cannot verify:** Insufficient infrastructure or credentials to verify.

---

## 1. Foundation & Core Infrastructure

| Requirement | Current Implementation | Evidence | Status | Risk | Recommended Action |
|---|---|---|---|---|---|
| **Project Setup & Build Workflow** | Vite 6 + React 19 + TypeScript + Tailwind v4 | `vite.config.ts`, `package.json` | Partially implemented | Medium: Monolithic 1.15MB bundle; build ignores TS compiler errors. | Add Vite code-splitting and hook `tsc --noEmit` into pre-build step. |
| **Authentication & Session Management** | None | No auth endpoints, JWTs, or session handlers exist. | Missing | High: Application cannot identify users or protect private data. | Implement server-side session authentication with secure HTTP-only cookies and Argon2 password hashing. |
| **User Data Scoping & Authorization** | None | Data stored globally in browser `localStorage`. | Missing | Critical: Single user per browser; no authorization barrier between accounts. | Add multi-tenant tenant isolation with `user_id` foreign keys on all persistent tables. |
| **Relational Database Persistence** | None (Browser `localStorage`) | `lib/useAttendance.tsx`: `localStorage.getItem` / `setItem` | Missing | High: Clearing browser data wipes all academic records; cannot sync across devices. | Provision PostgreSQL database schema with Drizzle ORM. |
| **Database Migrations & Safe Schema Evolution** | None | No migration scripts or ORM schemas present. | Missing | High: Future schema changes risk data loss or inconsistent state. | Implement versioned database migrations via Drizzle Kit. |
| **Environment & Secrets Management** | Client-side `loadEnv` with define | `vite.config.ts` line 11: `define: { 'process.env.GEMINI_API_KEY': JSON.stringify(...) }` | Broken | Critical: Client bundle exposes API keys to end users in browser. | Isolate all sensitive API keys to the backend process; never expose secrets in frontend build definitions. |

---

## 2. Attendance Management

| Requirement | Current Implementation | Evidence | Status | Risk | Recommended Action |
|---|---|---|---|---|---|
| **Semester Management** | None | No concept of semester start/end dates, academic year, or active semester. | Missing | High: Cannot delineate academic terms or retire past attendance records. | Create `semesters` entity with date ranges and an `is_active` status flag. |
| **Subject Management** | Static subject list with name and Theory/Lab type | `lib/data.ts`: `initialSubjects` array; `lib/useAttendance.tsx` | Partially implemented | Medium: Subjects lack code identifiers (e.g. CS101), credit weights, and threshold configuration. | Build full CRUD for subjects scoped to active semester with configurable attendance threshold (default 75%). |
| **Baseline Method 1: Exact-Count Baseline** | Baseline attended and total counts per subject | `lib/data.ts`: `baseAttended`, `baseTotal` | Partially implemented | High: Lacks temporal boundary (`effective_date`), causing subsequent logs to double count. | Store baselines with an exact `effective_date`. Compute metrics using baseline + only logs after that date. |
| **Baseline Method 2: Percentage-Only Baseline** | None | App assumes integer attended & total counts; crashes/misbehaves on percentage only. | Missing | High: Fabricates synthetic conducted/attended numbers if forced into integer base. | Model percentage-only baselines with an explicit confidence flag. Display warning and forbid synthetic fraction invention. |
| **Baseline Method 3: Historical Reconstruction** | None | Cannot backfill historical ledger from Day 1 of semester. | Missing | Medium: Students joining mid-term cannot enter their historical log. | Allow zero-baseline semesters where total attendance is derived 100% from the session ledger. |
| **Baseline Method 4: Starting From Today** | Partial via "Reset All Data" dialog | `components/Settings.tsx`: `resetAllData` | UI only / mock implementation | High: "Reset" erases all historical logs permanently instead of initializing a fresh start point. | Implement zero-history initialization without destroying existing setup or subject mappings. |
| **Baseline Provenance & Confidence Level** | None | No timestamp, import source, or confidence tier tracked. | Missing | Medium: Cannot audit whether numbers came from official portal or student estimate. | Add metadata fields: `source` ('manual', 'portal_import', 'estimate'), `effective_date`, `verified`. |
| **Class-Session Ledger** | Flat array of daily logs | `lib/data.ts`: `AttendanceLog` | Partially implemented | High: Logs are decoupled from semester and timetable session entities; wiping setup erases logs. | Implement `class_sessions` table with foreign keys to `subjects` and `semesters`, with date and period number. |
| **Session Outcomes: Present, Absent, Cancelled** | Supported in UI and state | `lib/data.ts`: `AttendanceStatus` | Implemented and verified | Low: Present/Absent correctly updates formulas; Cancelled does not alter attendance. | Maintain outcome logic; ensure Cancelled sessions are strictly excluded from calculations. |
| **Session Outcome: Unknown / Unmarked** | None | Only Present, Absent, Cancelled exist. | Missing | High: Past untracked classes are either silently omitted or forced into an inaccurate state. | Add `'Unknown'` status. Display prominent reminder to resolve unresolved past classes. |
| **Record Correction & Audit History** | Delete single log; overwrite baseline | `components/History.tsx`: `deleteLog`; `components/Settings.tsx` | Broken | High: Deleting a log silently alters past numbers without tracking what changed or why. | Implement append-only `session_correction_audits` tracking original status, new status, timestamp, and reason. |
| **Deterministic Attendance Math** | Basic percentage: `(attended / total) * 100` | `lib/useAttendance.tsx`: line 165 | Implemented and verified | Low: Correct basic division, handles 0 total. | Retain unrounded floating point calculation; format only at presentation layer. |
| **Target Classes Calculation ("Needed")** | Formula: `ceil((0.85 * total - attended) / 0.15)` | `lib/useAttendance.tsx`: line 166 | Broken | High: Hardcodes 85%; produces division-by-zero or negative results if target is 100%. | Generalize formula to: `ceil((target * total - attended) / (1 - target))` with configurable target threshold `T`. |
| **Bunk Calculator ("Can Miss")** | Formula: `floor((attended - 0.85 * total) / 0.85)` | `lib/useAttendance.tsx`: line 167 | Broken | High: Hardcodes 85%; does not account for future scheduled classes before semester end. | Generalize formula to: `floor((attended - target * total) / target)` and cap by remaining classes in term. |
| **Percentage-Only Baseline Restrictions** | None | Not handled. | Missing | High: Without integer counts, calculating exact classes to attend is mathematically invalid. | Flag percentage-only subjects and explain why "classes needed" cannot be computed without conducted count. |

---

## 3. Timetable & Reconciliation

| Requirement | Current Implementation | Evidence | Status | Risk | Recommended Action |
|---|---|---|---|---|---|
| **Recurring Weekly Timetable** | Static Mon-Fri schedule in code | `lib/data.ts`: `timetable` array | Partially implemented | Medium: Hardcoded in source code; cannot be customized per user without LLM overwrite. | Implement `timetable_sessions` entity with day-of-week (0-6), start/end time, subject, and room. |
| **Multiple Classes Per Day Per Subject** | Supported by timetable array | `lib/data.ts`: `tue-1` & `tue-3` are PHY | Implemented and verified | Low: Works properly in current daily UI. | Preserve multi-slot capability in schema. |
| **One-Off Schedule Exceptions & Cancellations** | "Did Not Happen" button on daily card | `components/Today.tsx`: line 145 | Partially implemented | Medium: Exception is stored as an individual log rather than a calendar override. | Support both ad-hoc extra classes and master schedule exceptions. |
| **Official Portal Snapshots** | Manual input fields in Settings | `components/Settings.tsx`: `updateSubjectBase` | Broken | Critical: Overwriting base numbers causes double-counting against existing daily logs. | Create `portal_snapshots` entity with capture date; reconcile against session ledger cleanly. |
| **Manual Discrepancy Resolution** | None | No reconciliation interface between portal snapshot and logged classes. | Missing | High: Students cannot explain why portal numbers disagree with their daily tracking. | Provide a reconciliation screen highlighting discrepancy count and offering guided resolution. |
| **Protection Against Duplicate Sessions** | Compound key in log state `(scheduleId, date)` | `lib/useAttendance.tsx`: lines 90-92 | Partially implemented | High: If schedule changes, `scheduleId` changes and duplicates can be introduced. | Enforce database UNIQUE constraint on `(user_id, subject_id, session_date, period_number)`. |

---

## 4. Certificates Vault

| Requirement | Current Implementation | Evidence | Status | Risk | Recommended Action |
|---|---|---|---|---|---|
| **Private File Uploads (PDF, JPG, PNG)** | Base64 file reader for LLM prompt | `components/Chatbot.tsx`: line 135 | UI only / mock implementation | Critical: Files are not stored; uploaded images are only sent to Gemini in browser memory. | Implement multipart upload to private file storage with strict MIME type and size (<=10MB) validation. |
| **Certificate Metadata & Tagging** | None | No title, issuer, issuance date, or category tags. | Missing | Medium: Certificates cannot be organized or searched. | Create `certificates` table storing `title`, `issued_date`, `category`, `storage_path`, and `user_id`. |
| **Metadata Search & Filtering** | None | No search component or filter controls. | Missing | Low: Difficult to locate past certificates as collection grows. | Implement client/server search across title, category, and date range. |
| **File Access Authorization** | None | No storage or file serving mechanism exists. | Missing | Critical: Public URL exposure would violate student privacy. | Serve certificate files exclusively through authenticated endpoints checking `owner_id == user_id`. |
| **Extracurricular Event Association** | None | No event entity or linking. | Missing | High: Certificates cannot be tied to campus events or absences. | Create `events` entity (name, start_date, end_date) and relate certificates to events. |
| **Attendance Claim Preparation** | None | No claim drafting or class selection. | Missing | High: Students cannot generate attendance justification claims. | Build claim preparation wizard matching event date range with timetable sessions. |
| **Claim Status Tracking** | None | No workflow status (Draft, Submitted, Approved, Rejected). | Missing | Medium: Students cannot track the institutional review process. | Implement claim lifecycle tracking with timestamps and review notes. |
| **Separation of Physical vs Institutional Attendance** | None | Physical logs are the only data structure. | Missing | Critical: Approving a claim must not falsify raw physical absence. | Calculate dual metrics: `Physical Attendance %` and `Institutional (On-Duty Approved) %`. |

---

## 5. Timetable & Attendance Planning

| Requirement | Current Implementation | Evidence | Status | Risk | Recommended Action |
|---|---|---|---|---|---|
| **Academic Calendar & Holidays** | None | No holiday calendar or term break support. | Missing | High: Projections assume classes happen every Monday-Friday without holidays. | Create `calendar_exceptions` entity to record holidays, exam periods, and non-instructional days. |
| **Planned Absences** | None | Cannot schedule future absences. | Missing | Medium: Students cannot simulate taking tomorrow or next week off. | Allow students to mark future dates as "Planned Absence" and view projected attendance. |
| **Per-Subject Future Projections** | None | Only shows current historical percentage. | Missing | High: Student cannot determine if they can safely skip a specific class next week. | Project attendance to end of semester using remaining timetable sessions minus holidays. |
| **Candidate Days-Off Recommendations** | None | No recommendation algorithm. | Missing | Medium: Core product promise ("understand your options") is unfulfilled. | Implement algorithm calculating impact of taking a full day off across all subjects that day. |
| **Safety Margins & Uncertainty Warnings** | Hardcoded visual badges (Safe / Risk / Danger) | `components/Dashboard.tsx`: lines 80-108 | Partially implemented | Medium: Based entirely on current historical total; ignores future volatility. | Display confidence warnings when remaining classes are few or when untracked sessions exist. |

---

## 6. Quality, Accessibility & Architecture

| Requirement | Current Implementation | Evidence | Status | Risk | Recommended Action |
|---|---|---|---|---|---|
| **Automated Testing Suite** | None | `package.json` contains no test script or test files. | Missing | High: Refactoring or feature addition risks silent regressions. | Configure Vitest for unit tests (100% coverage on math engine) and Playwright for e2e tests. |
| **Mobile-Responsive UI** | Responsive grid and Tailwind containers | `src/App.tsx`, `components/Dashboard.tsx` | Implemented and verified | Low: Header, tabs, and cards adapt cleanly across small and large viewports. | Retain mobile-first layout principles. |
| **Accessibility (WCAG 2.1 AA)** | Base UI primitives provide ARIA roles | `components/ui/` | Implemented and verified | Low: Dialogs, popovers, and tabs manage focus and ARIA attributes natively. | Ensure color contrast ratios on progress bars and badge indicators meet AA standard. |
| **Data Export & Account Deletion** | "Reset All Data" destructive button | `components/Settings.tsx`: lines 31-48 | Broken | High: Wipes data without backup or export option; irreversible. | Provide full JSON data export and require confirmation password for complete account purge. |
