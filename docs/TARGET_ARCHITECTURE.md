# ATTENDWISE — TARGET ARCHITECTURE & TECHNICAL BLUEPRINT
**Document Version:** 1.0.0  
**Target Date:** October 25, 2026  
**Architect:** Antigravity Senior Full-Stack Software Architect & Technical Lead  

---

## 1. Architectural Strategy & Technology Decisions

### 1.1 Technologies Retained vs. Replaced

| Component | Existing Choice | Target Decision | Technical Rationale |
|---|---|---|---|
| **Frontend Framework** | React 19.0.0 | **RETAIN** | Latest stable React with modern hooks and fast reconciliation. Seamless compatibility with Vite. |
| **Bundler & Dev Server** | Vite 6.2.0 | **RETAIN** | Industry standard, instant HMR, fast builds via Rollup/Rolldown. |
| **Design System & Styling** | Tailwind CSS v4 + `@base-ui/react` | **RETAIN** | Modern CSS variable tokens, OKLCH color palettes, and accessible ARIA primitives. Eliminates need for heavy UI frameworks. |
| **Icons & Charts** | Lucide React + Recharts | **RETAIN** | Clean SVG icons and responsive SVG bar charts already integrated cleanly into the dashboard. |
| **Date Utilities** | `date-fns` 4.1.0 | **RETAIN** | Tree-shakeable, immutable date calculations. |
| **Backend Architecture** | None (Unused Express in package.json) | **ADD DEDICATED BACKEND** | Security, private certificate storage, deterministic attendance math, and multi-tenant authorization require a trusted server process. Express/Node or Fastify with TypeScript provides the smallest, most maintainable path with zero frontend rewrite. |
| **Persistence Layer** | Browser `localStorage` | **REPLACE with PostgreSQL + Drizzle ORM** | Relational integrity, foreign key constraints, atomic transactions, and automated versioned migrations. |
| **Authentication** | None | **ADD SECURE AUTH** | HTTP-only session cookies with Argon2id password hashing. Zero vendor lock-in, fully self-hostable, zero external paid services. |
| **File Storage** | In-memory Base64 | **ADD PRIVATE OBJECT/FILE STORAGE** | Local file system storage driver for development (`storage/certificates/<userId>/...`) abstracting to S3/Cloud Storage in production. Zero public URLs. |
| **External AI** | `@google/genai` (Gemini 3.1 Pro) | **ISOLATE / EXCLUDE FROM CORE** | Remove client-side API key and isolate conversational AI from deterministic attendance math and ledger integrity. |

---

## 2. System Architecture & Security Boundaries

AttendWise follows a clean three-tier architecture with strict authorization boundaries:

```mermaid
flowchart TD
    subgraph Client ["Client Tier (Browser SPA - React 19 + Vite)"]
        UI["UI Views (Dashboard, Ledger, Planner, Vault)"]
        State["Client Cache & Optimistic UI (React Query)"]
        APIClient["Typed API Client (Fetch + CSRF)"]
        UI --> State
        State --> APIClient
    end

    subgraph Boundary ["Network & Security Boundary"]
        Cookie["HTTP-Only, Secure, SameSite Session Cookie"]
        CORS["CORS Policy & CSRF Protection"]
    end

    subgraph Server ["Server Tier (Node.js / Express / TypeScript)"]
        AuthMiddleware["Auth & Tenant Guard (user_id Scoping)"]
        Controllers["Resource Controllers"]
        CalcEngine["Deterministic Attendance Engine"]
        StorageService["Private Storage Service (MIME/Quota Guard)"]
        
        APIClient -->|HTTPS + Session Cookie| AuthMiddleware
        AuthMiddleware --> Controllers
        Controllers --> CalcEngine
        Controllers --> StorageService
    end

    subgraph Data ["Data & Storage Tier"]
        Postgres[(PostgreSQL Database)]
        PrivateVault[("Private Certificate Storage (Disk / S3)")]
        
        Controllers -->|Drizzle ORM / SQL| Postgres
        StorageService -->|Authorized Stream| PrivateVault
    end
```

### 2.1 Security & Data Scoping Principles
1. **Tenant Isolation:** Every table containing user data carries an indexed `user_id` foreign key. All SQL queries executed by the backend are strictly scoped with `WHERE user_id = $session_user_id`.
2. **Private File Delivery:** Uploaded certificates are never placed in a public folder (such as `public/` or an unauthenticated S3 bucket). Files are streamed exclusively through an authenticated route (`GET /api/certificates/:id/download`) which validates ownership prior to piping bytes to the response.
3. **Deterministic Core:** Attendance percentages, threshold comparisons, needed classes, and bunk calculations are computed by a pure TypeScript engine on the server and verified by automated unit tests. Generative AI is strictly forbidden from mutating records or computing attendance numbers.

---

## 3. Entity-Relationship Data Model

The relational schema is structured to eliminate duplicate sessions, preserve historical provenance, and enforce referential integrity:

```mermaid
erDiagram
    USERS ||--o{ SEMESTERS : owns
    USERS ||--o{ CERTIFICATES : owns
    USERS ||--o{ EVENTS : organizes
    
    SEMESTERS ||--o{ SUBJECTS : contains
    SEMESTERS ||--o{ TIMETABLE_SESSIONS : defines
    SEMESTERS ||--o{ CALENDAR_EXCEPTIONS : specifies
    SEMESTERS ||--o{ ATTENDANCE_BASELINES : establishes
    SEMESTERS ||--o{ PORTAL_SNAPSHOTS : records
    
    SUBJECTS ||--o{ TIMETABLE_SESSIONS : schedules
    SUBJECTS ||--o{ CLASS_SESSIONS : conducts
    SUBJECTS ||--o{ ATTENDANCE_BASELINES : baselines
    SUBJECTS ||--o{ PORTAL_SNAPSHOT_ITEMS : captures
    
    EVENTS ||--o{ CERTIFICATES : links
    EVENTS ||--o{ ATTENDANCE_CLAIMS : supports
    
    ATTENDANCE_CLAIMS ||--o{ CLAIM_SESSIONS : includes
    CLASS_SESSIONS ||--o{ CLAIM_SESSIONS : claimed_by
    
    CLASS_SESSIONS ||--o{ SESSION_AUDIT_LOGS : audits

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string display_name
        timestamp created_at
    }

    SEMESTERS {
        uuid id PK
        uuid user_id FK
        string name
        date start_date
        date end_date
        decimal target_percentage
        boolean is_active
    }

    SUBJECTS {
        uuid id PK
        uuid semester_id FK
        uuid user_id FK
        string code
        string name
        string type
        decimal target_percentage
        integer unit_weight
    }

    TIMETABLE_SESSIONS {
        uuid id PK
        uuid semester_id FK
        uuid subject_id FK
        uuid user_id FK
        integer day_of_week
        time start_time
        time end_time
        string room
    }

    CALENDAR_EXCEPTIONS {
        uuid id PK
        uuid semester_id FK
        uuid user_id FK
        date exception_date
        string type
        string reason
    }

    CLASS_SESSIONS {
        uuid id PK
        uuid semester_id FK
        uuid subject_id FK
        uuid user_id FK
        uuid timetable_session_id FK
        date session_date
        integer period_number
        string status
        string notes
        timestamp updated_at
    }

    ATTENDANCE_BASELINES {
        uuid id PK
        uuid semester_id FK
        uuid subject_id FK
        uuid user_id FK
        string baseline_type
        date effective_date
        integer base_attended
        integer base_conducted
        decimal base_percentage
        string provenance
    }

    PORTAL_SNAPSHOTS {
        uuid id PK
        uuid semester_id FK
        uuid user_id FK
        date snapshot_date
        string notes
    }

    PORTAL_SNAPSHOT_ITEMS {
        uuid id PK
        uuid snapshot_id FK
        uuid subject_id FK
        integer attended
        integer conducted
        decimal percentage
    }

    EVENTS {
        uuid id PK
        uuid user_id FK
        string title
        string category
        date start_date
        date end_date
        string organizer
    }

    CERTIFICATES {
        uuid id PK
        uuid user_id FK
        uuid event_id FK
        string title
        string file_name
        string storage_key
        string mime_type
        integer file_size_bytes
        date issue_date
    }

    ATTENDANCE_CLAIMS {
        uuid id PK
        uuid user_id FK
        uuid event_id FK
        uuid certificate_id FK
        string status
        string institutional_decision
        text decision_notes
        timestamp submitted_at
        timestamp decided_at
    }

    CLAIM_SESSIONS {
        uuid id PK
        uuid claim_id FK
        uuid class_session_id FK
        string requested_treatment
        string approved_treatment
    }

    SESSION_AUDIT_LOGS {
        uuid id PK
        uuid class_session_id FK
        uuid user_id FK
        string previous_status
        string new_status
        string reason
        timestamp changed_at
    }
```

---

## 4. Solving the High-Risk Architectural Challenges

### 4.1 Challenge 1: The Baseline Reconciliation Problem
**Problem:** How to combine historical baselines with ongoing daily logs without double-counting, and how to handle imported portal snapshots that overlap with recorded classes.

**Architectural Solution:**
1. **Temporal Horizon Rule:** Every `attendance_baselines` record has an immutable `effective_date`.
2. **Formula Decomposition:**
   $$\text{Attended Units} = \text{Baseline Attended} + \sum_{\text{date} > \text{effective\_date}} \text{Session Attended Units}$$
   $$\text{Conducted Units} = \text{Baseline Conducted} + \sum_{\text{date} > \text{effective\_date}} \text{Session Conducted Units}$$
3. Any class session recorded on or prior to `effective_date` is flagged as `historical_covered = true` and is strictly excluded from active numerator/denominator summation.
4. **Portal Snapshot Reconciler:** When a portal snapshot is imported on date $D$:
   - The system queries the calculated state on date $D$.
   - If `portal_conducted == calculated_conducted` and `portal_attended == calculated_attended`, the snapshot is reconciled with 100% confidence.
   - If discrepancies exist (e.g. college marked an unrecorded medical leave), the UI displays a side-by-side reconciliation wizard allowing the student to:
     - (a) Accept portal snapshot as a new baseline with `effective_date = D`, or
     - (b) Create audit adjustments on specific disputed past sessions.

### 4.2 Challenge 2: Duplicate Prevention in Timetable Generation
**Problem:** Recurring timetables can inadvertently spawn duplicate class records when dates are navigated, schedules are edited, or ad-hoc sessions are inserted.

**Architectural Solution:**
1. **Deterministic Session Keys:** Every physical class session has a composite uniqueness constraint enforced at the database level:
   ```sql
   ALTER TABLE class_sessions 
   ADD CONSTRAINT uq_user_subject_date_period 
   UNIQUE (user_id, subject_id, session_date, period_number);
   ```
2. **Template Expansion Strategy:** Timetable templates (`timetable_sessions`) do not eagerly generate hundreds of empty rows months in advance. Sessions are generated lazily per week, or generated on-demand when a user views a date. Existing records are preserved using an upsert (`ON CONFLICT (user_id, subject_id, session_date, period_number) DO NOTHING`).

### 4.3 Challenge 3: Handling Unknown & Incomplete Data
**Problem:** A student skips tracking for three days. How does the app calculate attendance without treating unknown sessions as absences or inventing data?

**Architectural Solution:**
1. Session status enum includes four distinct values: `'Present' | 'Absent' | 'Cancelled' | 'Unknown'`.
2. **Conservative Projection Rule:**
   - **Current Verified Percentage:** Computed strictly from resolved sessions:
     $$\%_{\text{verified}} = \frac{\text{Attended}}{\text{Attended} + \text{Absent}} \times 100$$
   - **Pessimistic Bound (Worst Case):** Assumes all `Unknown` sessions were missed:
     $$\%_{\text{worst}} = \frac{\text{Attended}}{\text{Attended} + \text{Absent} + \text{Unknown}} \times 100$$
   - **Optimistic Bound (Best Case):** Assumes all `Unknown` sessions were attended:
     $$\%_{\text{best}} = \frac{\text{Attended} + \text{Unknown}}{\text{Attended} + \text{Absent} + \text{Unknown}} \times 100$$
3. If `Unknown > 0`, the dashboard displays a prominent banner: *"3 unconfirmed classes. Your attendance is between 78.4% and 82.1%. Confirm them to lock in your numbers."*

### 4.4 Challenge 4: Attendance Claims vs. Physical Reality
**Problem:** When a student attends an extracurricular conference and obtains an official On-Duty (OD) approval, how does the system represent this without falsifying the historical reality that they were physically absent from the classroom?

**Architectural Solution:**
1. **Two Separate Dimensions:**
   - **Physical Reality:** The `class_sessions` record remains `status = 'Absent'`.
   - **Institutional Treatment:** The `claim_sessions` link records `approved_treatment = 'Excused_Exempt'` or `'Count_As_Present'`.
2. **Dual Metric Reporting:**
   - **Physical Attendance %:** Reflects actual classroom presence: $\frac{\text{Attended}}{\text{Conducted}} \times 100$.
   - **Official / Exam Eligibility %:** Incorporates institutional exemptions:
     $$\%_{\text{official}} = \frac{\text{Attended} + \text{Approved\_OD\_Units}}{\text{Conducted}} \times 100$$
   *(or if the college policy subtracts excused classes from the denominator: $\frac{\text{Attended}}{\text{Conducted} - \text{Approved\_OD\_Units}} \times 100$).*
3. The claim system never silently mutates physical session logs.

### 4.5 Challenge 5: Secure Certificate Upload & Download Flow
**Problem:** Ensuring no user can view or tamper with another student's uploaded medical certificates, event certificates, or ID documents.

**Architectural Solution:**
1. **File Storage Structure:**
   Files are stored on disk or private cloud storage with a non-guessable UUID key:
   `storage/certificates/{user_id}/{certificate_uuid}.{ext}`
2. **Download Flow:**
   - Client requests `GET /api/certificates/:id/file`.
   - Backend queries `certificates` table: `WHERE id = :id AND user_id = :session_user_id`.
   - If not found or owned by another user: returns `404 Not Found` (to avoid leaking file existence).
   - Backend sets `Content-Type`, `Content-Disposition: inline; filename="..."`, and streams the file directly from storage.

---

## 5. Operations Requiring Database Transactions

To guarantee data integrity, the following operations must execute inside strict ACID database transactions (`BEGIN ... COMMIT`):

1. **Semester Reset / Archive:**
   Creating a new active semester, archiving existing active semester, and initializing baselines.
2. **Claim Approval & Reconcile:**
   Updating `attendance_claims.status` to `'Approved'` and creating corresponding entries in `claim_sessions`.
3. **Portal Snapshot Re-baselining:**
   Creating a `portal_snapshots` record, updating `attendance_baselines` with the new effective date, and updating affected `class_sessions` flags.
4. **Account Data Purge:**
   Cascading deletion of all records, files, audit entries, and session tokens belonging to a user.

---

## 6. Server-Side Validation Rules

All client inputs must be validated on the server using Zod schemas before hitting business logic or database queries:

1. **File Uploads:**
   - Size limit: $\le 10\text{ MB}$.
   - MIME validation: Strictly verified via magic byte inspection (`pdf`, `image/jpeg`, `image/png`). File extensions alone are never trusted.
2. **Attendance Inputs:**
   - `attended <= conducted`.
   - `base_attended >= 0`, `base_conducted >= 0`.
   - `target_percentage`: Must be a rational number between $1.00$ and $100.00$.
3. **Session Dates:**
   - `session_date` must fall within `semester.start_date` and `semester.end_date`.
   - `session_date` cannot be more than 14 days in the future for logging actual attendance.
