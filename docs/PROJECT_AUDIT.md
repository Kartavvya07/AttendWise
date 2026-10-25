# ATTENDWISE — MASTER PROJECT AUDIT REPORT
**Document Version:** 1.0.0  
**Audit Date:** October 25, 2026  
**Auditor:** Antigravity Senior Full-Stack Software Architect & Technical Lead  
**Target Platform:** Mobile-responsive Web Application  
**Target Completion:** December 31, 2026  

---

## 1. Executive Summary

AttendWise is an intelligent attendance planner and private certificates vault tailored for college students. The starting codebase inspected for this audit is an early prototype exported from Google AI Studio (Application ID `0beaa9c3-f34d-456c-bbf6-add133155a1e`, archive `attendance-tracker (1).zip`).

### Current Operational State
The codebase is an **isolated client-side single-page application (SPA)** built with React 19, Vite 6, and Tailwind CSS v4. It contains **no backend server**, **no persistent database**, **no user authentication**, and **no object storage**. All application state is stored Ephemerally in browser `localStorage`. 

The existing application is essentially a high-fidelity interactive frontend mock covering only a fraction of the product vision. While the UI componentry (built on `@base-ui/react` and Tailwind v4) is clean and modern, the underlying data layer is fragile, prone to double-counting and data wiping, hardcodes institutional policies (such as an unchangeable 85% requirement), and delegates critical application workflows to an un-sandboxed Google Gemini 3.1 Pro LLM call in the browser.

---

## 2. Repository Structure & File Catalog

The repository root extracted from the AI Studio export comprises 32 files across 6 directories:

```
attendwise/
├── .env.example                  # Environment template (contains GEMINI_API_KEY, APP_URL)
├── .gitignore                    # Minimal gitignore
├── components.json               # Shadcn/ui CLI configuration
├── index.html                    # Root HTML document with viewport settings
├── metadata.json                 # Google AI Studio export metadata
├── package-lock.json             # Locked npm dependencies (518 packages)
├── package.json                  # Manifest specifying scripts and dependencies
├── README.md                     # AI Studio auto-generated documentation
├── tsconfig.json                 # TypeScript compiler configuration (ES2022 / React-JSX)
├── vite.config.ts                # Vite bundler config with Tailwind and Gemini define
├── components/
│   ├── Chatbot.tsx               # Browser-based Gemini AI assistant (with function calling)
│   ├── Dashboard.tsx             # Overview charts and per-subject attendance cards
│   ├── History.tsx               # Reverse-chronological attendance log listing with delete
│   ├── Settings.tsx              # Manual baseline input & destructive reset dialog
│   ├── Today.tsx                 # Daily class list with Present/Absent/Cancelled actions
│   └── ui/                       # Reusable UI component library (Base UI primitives + CVA)
│       ├── badge.tsx
│       ├── button.tsx
│       ├── calendar.tsx
│       ├── card.tsx
│       ├── dialog.tsx
│       ├── input.tsx
│       ├── popover.tsx
│       ├── progress.tsx
│       ├── scroll-area.tsx
│       ├── separator.tsx
│       └── tabs.tsx
├── lib/
│   ├── data.ts                   # Types and hardcoded initial subjects & timetable
│   ├── useAttendance.tsx         # React Context provider & attendance math logic
│   └── utils.ts                  # Utility for clsx + twMerge class concatenation
└── src/
    ├── App.tsx                   # Top-level view switcher (Tabs layout)
    ├── index.css                 # Tailwind v4 theme, Geist font imports, CSS variables
    └── main.tsx                  # React 19 DOM mount entry point
```

---

## 3. Detailed Stack Analysis

| Layer | Existing Technology | Evaluation & Assessment | Recommended Disposition |
|---|---|---|---|
| **Frontend Framework** | React 19.0.0 | Latest stable React version. Supports modern hooks and concurrency. | **Retain** |
| **Language** | TypeScript ~5.8.2 | Strict typed codebase, though currently missing React namespace imports in Chatbot. | **Retain & Fix** |
| **Build Tool & Bundler** | Vite 6.2.0 | Fast, standard dev server and Rolldown/Rollup bundler. | **Retain** |
| **Styling & Design System** | Tailwind CSS v4.1.14 + `@base-ui/react` | Modern CSS tokens (`oklch` color spaces), CVA styling, highly accessible primitives. | **Retain** |
| **Charting** | Recharts 3.8.1 | Capable SVG bar chart representation for overview statistics. | **Retain** |
| **Date Utilities** | `date-fns` 4.1.0 | Modern modular date utility library. | **Retain** |
| **Backend & APIs** | Express listed in `package.json`, but **zero server files exist** | Manifest contains `express: ^4.21.2` and `@types/express`, but there is no entrypoint (`server.ts`), routes, or controllers. | **Replace with Dedicated Backend** |
| **Database & ORM** | None (Browser `localStorage`) | Data is isolated to a single browser profile and lost upon cache clearing. | **Replace with PostgreSQL + Drizzle ORM** |
| **Authentication** | None | No session management, user scoping, passwords, or tokens exist. | **Implement Server-Side Auth** |
| **File Storage** | None | Prototype uses base64 data URLs in client memory for LLM prompts. | **Implement Private Object/Disk Storage** |
| **External AI** | `@google/genai` (Gemini 3.1 Pro Preview) | Client-side direct API calls with exposed API key. Violates determinism constraint. | **Remove from Core Calculations** |

---

## 4. Verification Evidence & Diagnostics

The following diagnostic commands were executed directly against the local repository in a controlled environment (Node v24.12.0, npm 11.6.2):

### 4.1 Dependency Audit (`npm ci`)
- **Command:** `npm ci`
- **Result:** **Exited with code 0** (completed in 3m).
- **Details:** 518 packages installed from `package-lock.json`. 
- **Security Notice:** npm audit reported 25 vulnerabilities (2 low, 6 moderate, 15 high, 2 critical) primarily in transitive build tools and legacy dependencies inherited from the template.

### 4.2 Type Checking & Static Analysis (`npm run lint`)
- **Command:** `npm run lint` (`tsc --noEmit`)
- **Result:** **Verified Failure (Exit code 1)**.
- **Error Diagnostic:**
  ```
  components/Chatbot.tsx(135,33): error TS2503: Cannot find namespace 'React'.
  components/Chatbot.tsx(146,33): error TS2503: Cannot find namespace 'React'.
  ```
- **Root Cause:** `Chatbot.tsx` uses `React.ChangeEvent<HTMLInputElement>` and `React.FormEvent` without importing `React` as a namespace.

### 4.3 Production Build (`npm run build`)
- **Command:** `npm run build` (`vite build`)
- **Result:** **Exited with code 0** (completed in 22.52s).
- **Details:** Vite transpiles TypeScript using esbuild without running `tsc` typechecking, allowing the build to succeed despite the verified static type errors.
- **Bundle Metrics:**
  - `dist/assets/index-B8cECu9g.js`: **1,150.09 kB** (gzip: 323.32 kB) — Large bundle warning triggered due to bundling `@google/genai`, `recharts`, and UI libraries in a single monolithic chunk.

### 4.4 Automated Test Suite
- **Inspection:** Inspected `package.json` for test scripts.
- **Result:** **No test runner configured**. `npm test` does not exist. No unit, integration, or end-to-end tests exist anywhere in the repository.

---

## 5. Critical Code Flaws & Architectural Vulnerabilities

### Flaw 1: Critical Client-Side API Key & Secret Exposure
- **Location:** `vite.config.ts` (lines 10-12), `components/Chatbot.tsx` (line 161)
- **Code:**
  ```ts
  define: {
    'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
  }
  ...
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  ```
- **Impact:** Any user opening DevTools can extract the production Gemini API key directly from the compiled JavaScript bundle. Furthermore, direct AI calls from the browser bypass rate-limiting, authorization, and cost controls.

### Flaw 2: The Double-Counting Baseline Synchronization Bug
- **Location:** `lib/useAttendance.tsx` (lines 150-163), `components/Settings.tsx` (lines 60-86)
- **Code:**
  ```ts
  // In useAttendance.tsx:
  let attended = subject.baseAttended;
  let total = subject.baseTotal;
  subjectLogs.forEach((log) => {
    if (log.status === 'Present') { attended += 1; total += 1; }
    else if (log.status === 'Absent') { total += 1; }
  });
  ```
- **Impact:** `baseAttended` and `baseTotal` have no temporal boundary or effective date. When a student logs attendance for 5 classes over a week and subsequently updates their "base" counts to match their college portal, the app adds those 5 recorded sessions *on top of* the updated base counts, corrupting their attendance record.

### Flaw 3: Catastrophic Data Erasure on Timetable or Subject Mutation
- **Location:** `lib/useAttendance.tsx` (lines 143-147)
- **Code:**
  ```ts
  const overwriteSetup = (newSubjects: Subject[], newTimetable: ClassSchedule[]) => {
    setSubjects(newSubjects);
    setTimetable(newTimetable);
    setLogs([]); // Reset logs because schedule IDs and subject IDs will change
  };
  ```
- **Impact:** If a student modifies their subject list or adjusts a single class timing using the setup assistant or chatbot, `overwriteSetup` automatically deletes their entire historical attendance ledger (`setLogs([])`).

### Flaw 4: Mathematical Rigidities & Non-Configurable Policies
- **Location:** `lib/useAttendance.tsx` (lines 165-172), `components/Dashboard.tsx` (line 40)
- **Code:**
  ```ts
  const needed = Math.max(0, Math.ceil((0.85 * total - attended) / 0.15));
  const canMiss = Math.max(0, Math.floor((attended - 0.85 * total) / 0.85));
  if (percentage < 75) status = 'danger';
  else if (percentage < 85) status = 'risk';
  ```
- **Impact:** The formula strictly hardcodes an 85% requirement. For universities enforcing 75% or 80%, all calculations for `needed` and `canMiss` are completely incorrect. Furthermore, threshold comparisons use floating-point math without rounding safeguards or institutional grace rules.

### Flaw 5: Complete Omission of Multi-Period/Credit Weighting
- **Location:** `lib/useAttendance.tsx` (lines 156-162), `lib/data.ts` (lines 28-39)
- **Impact:** In `lib/data.ts`, subjects are tagged as `'Theory'` or `'Lab'`. The sample timetable shows lab sessions lasting 1 hour 50 minutes (2 academic periods), while theory sessions last 55 minutes. However, the calculation engine increments `attended` and `total` by exactly `1` for all sessions regardless of duration or institutional unit weighting.

### Flaw 6: Total Absence of Core Milestone 4 & 5 Modules
- **Impact:** The prototype contains **0% implementation** for the Certificates Vault, file validation, secure certificate viewing, event association, attendance claim generation, claim reconciliation, calendar holidays, and projected attendance planning.
