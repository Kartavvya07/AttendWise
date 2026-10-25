# ATTENDWISE — OPEN ARCHITECTURAL & PRODUCT DECISIONS
**Document Version:** 1.0.0  
**Target Date:** October 25, 2026  
**Audience:** Project Owner & Engineering Team  

---

## Overview

This document presents the critical architectural and product decisions identified during the codebase audit of AttendWise. Each decision includes the technical context, trade-offs between available alternatives, the **recommended default**, and the exact approval required from you before code implementation commences.

---

## Decision 1: Backend Architecture & Technology Selection

### Context
The current prototype is an isolated client-side React 19 / Vite application with `express` listed in `package.json` but no server code implemented. To fulfill requirements for multi-tenant data isolation, secure authentication, and private certificate storage, a trusted backend service is mandatory.

### Options
- **Option A (Recommended Default): Dedicated Node.js + Express (or Fastify) with TypeScript API**
  - *Structure:* Maintain the existing Vite frontend in `src/` and place the API server in `server/`. Vite dev server proxies `/api` calls to Express. Production serves Vite's static build from Express or a reverse proxy.
  - *Pros:* Zero refactoring of the existing working frontend or routing; clear separation of concerns; fast startup; minimal overhead; keeps dependencies clean.
  - *Cons:* Two dev processes (`npm run dev` running Vite + server concurrently).
- **Option B: Full-Stack Framework Migration (Next.js or TanStack Start)**
  - *Structure:* Migrate entire frontend into Next.js App Router or TanStack Start.
  - *Pros:* Single unified fullstack project; server actions and server components.
  - *Cons:* Violates the instruction *"Do not migrate technologies merely because you prefer a different stack"*; requires rewriting routing, context providers, and bundler configurations; significant regression risk.
- **Option C: Serverless / BaaS (Supabase / Firebase)**
  - *Structure:* Outsource backend and database to Supabase or Firebase.
  - *Pros:* Fast auth and database setup.
  - *Cons:* Introduces third-party external service dependencies, vendor lock-in, and violates the rule against introducing paid/unprovided cloud services.

> **Recommended Default:** **Option A (Dedicated Express + TypeScript Backend).** It provides the smallest, most maintainable path to a secure backend while preserving all existing working frontend code.

---

## Decision 2: Persistence Layer & ORM Selection

### Context
AttendWise requires strict relational constraints (unique composite keys, cascading foreign keys, atomic transactions).

### Options
- **Option A (Recommended Default): PostgreSQL with Drizzle ORM**
  - *Pros:* Extremely lightweight, SQL-like syntax, zero code-generation overhead, type-safe schema definitions, first-class migration tooling (`drizzle-kit`), excellent performance.
  - *Cons:* Requires writing explicit SQL-like joins rather than deep object graphs.
- **Option B: PostgreSQL with Prisma ORM**
  - *Pros:* Intuitive declarative schema and auto-generated client.
  - *Cons:* Heavy binary engine dependencies, slower cold starts, larger bundle footprint.
- **Option C: SQLite with Better-SQLite3 / Drizzle**
  - *Pros:* Embedded, zero external database setup required for local development.
  - *Cons:* Concurrency limitations, lacks native network connection for multi-device sync, less suitable for production multi-tenant web deployment.

> **Recommended Default:** **Option A (PostgreSQL + Drizzle ORM).** SQLite is supported as an optional zero-config local development driver if PostgreSQL is not locally installed.

---

## Decision 3: Authentication & Session Strategy

### Context
The app must protect private academic records and sensitive student certificates.

### Options
- **Option A (Recommended Default): First-Party HTTP-Only Cookie Sessions with Argon2id**
  - *Pros:* Fully self-contained, no external services or paid accounts required, immune to XSS token theft (unlike localStorage JWTs), zero vendor lock-in.
  - *Cons:* Requires managing session state in a `sessions` table in the database.
- **Option B: Stateless JWT in HTTP-Only Cookies**
  - *Pros:* No session database lookups.
  - *Cons:* Difficult to revoke immediately upon password reset or account compromise.
- **Option C: Third-Party Auth (Auth0, Clerk, Firebase Auth)**
  - *Pros:* Managed OAuth and social logins.
  - *Cons:* External dependencies, requires external API keys not provided in the environment.

> **Recommended Default:** **Option A (First-Party HTTP-Only Session Cookies).** Safest, simplest, fully private, and self-hosted.

---

## Decision 4: Private Certificate Storage Strategy

### Context
Students upload sensitive certificates (medical leaves, event participation, college letters) in PDF, PNG, and JPEG formats. These must remain strictly private.

### Options
- **Option A (Recommended Default): Local Filesystem Storage Adapter with S3-Ready Interface**
  - *Implementation:* Store files in `storage/certificates/<userId>/<fileUuid>.<ext>`. Files are accessed strictly via an authenticated streaming endpoint (`GET /api/certificates/:id/file`). The storage service exposes an abstract interface (`put`, `get`, `delete`) that allows seamless switching to AWS S3, Cloudflare R2, or Google Cloud Storage in production without changing application code.
  - *Pros:* Works out of the box locally without cloud credentials; zero external costs; 100% private.
  - *Cons:* Requires persistent disk storage on the deployment server.
- **Option B: Direct Cloud Object Storage (AWS S3 / Google Cloud Storage)**
  - *Pros:* Scalable across multiple server nodes.
  - *Cons:* Requires cloud credentials and external payment configuration.

> **Recommended Default:** **Option A (Abstract Storage Service with Local Disk Driver in Development).**

---

## Decision 5: Disposition of the AI Studio Chatbot & Google GenAI SDK

### Context
The existing prototype contains `components/Chatbot.tsx` using `@google/genai` (Gemini 3.1 Pro Preview). The prompt specifies:
- *"The product must prioritize correctness, transparency, privacy, and data integrity over visual complexity or unnecessary AI features."*
- *"Keep attendance calculations deterministic and independent of generative AI."*
- *"Avoid adding LLMs, vector databases, OCR, geolocation, or other complex infrastructure to the first release unless a later, explicitly approved requirement justifies them."*

### Options
- **Option A (Recommended Default): Remove Chatbot from V1 Navigation & Retain Code in Experimental Sandbox**
  - *Action:* Remove the "Assistant" tab from the main navigation in `App.tsx` and disable client-side Gemini calls. Archive `Chatbot.tsx` in a sandbox directory for potential future OCR/timetable ingestion after V1 launch.
  - *Pros:* Eliminates security vulnerabilities (exposed API key), eliminates non-deterministic bugs, complies strictly with PRD constraints, drops bundle size by ~400kB.
  - *Cons:* Users do not have conversational timetable extraction in V1.
- **Option B: Move Gemini Integration to Backend for Timetable Image Extraction Only**
  - *Action:* Create a backend endpoint `POST /api/timetable/extract-from-image` using a server-side Gemini key solely as a setup helper to parse timetable photos into JSON, while keeping attendance logging and math 100% deterministic.
  - *Pros:* Preserves timetable image-parsing convenience.
  - *Cons:* Requires a valid `GEMINI_API_KEY` configured in the backend environment; subject to LLM hallucination on non-standard timetable layouts.
- **Option C: Keep Chatbot in Client Bundle**
  - *Cons:* Strictly rejected due to API key leakage and violation of core product rules.

> **Recommended Default:** **Option A (Remove from V1 release, isolate code for future non-core evaluation).**

---

## Decision 6: Attendance Unit Representation (Period vs. Hour vs. Subject Unit)

### Context
Different universities calculate attendance differently:
- Some colleges count by **calendar sessions** (1 session = 1 class, regardless of duration).
- Some colleges count by **academic periods** (a 2-hour lab counts as 2 units).
- Some colleges track fractional hours.

In `lib/data.ts`, subjects are tagged `'Theory'` or `'Lab'`, and labs occupy two 55-minute blocks on the timetable, but the existing code increments by `1` for all classes.

### Options
- **Option A (Recommended Default): Configurable Unit Weight per Subject (Default: 1 Unit)**
  - *Implementation:* Every subject has a `unit_weight` (e.g. Theory = 1, Lab = 2). When a class session is marked Present, both attended and conducted are incremented by `unit_weight`.
  - *Pros:* Naturally supports 2-period lab blocks and 1-period lectures without altering the core formula.
  - *Cons:* Requires a one-time configuration field during subject onboarding.
- **Option B: Strictly 1 Class = 1 Unit**
  - *Implementation:* Every session on the timetable increments attended/conducted by exactly 1.
  - *Pros:* Simpler UI.
  - *Cons:* Fails for universities where missing a 2-hour lab counts as 2 missed classes on the official portal.

> **Recommended Default:** **Option A (Configurable Unit Weight per Subject, defaulting to 1 for Theory and 2 for Lab).**

---

## Decision 7: Re-Baselining vs. Session Ledger Precedence

### Context
When a student imports a new portal snapshot mid-semester (e.g. halfway through the term), how should historical session records prior to that date be treated?

### Options
- **Option A (Recommended Default): Effective Date Horizon**
  - *Behavior:* When a snapshot is approved as the new baseline on date $D$, it supersedes all session records on or before date $D$. Historical session records prior to $D$ are marked as archived/covered, preserving their visual audit history but excluding them from active math. Future attendance is calculated as:
    $$\text{Total Attended} = \text{Snapshot Attended} + \sum_{\text{date} > D} \text{Session Attended}$$
  - *Pros:* Mathematically impossible to double-count; allows student to keep past notes while syncing perfectly with official portal records.
- **Option B: Delta Adjustment Ledger**
  - *Behavior:* Never set a new baseline; instead, compute the difference between the portal and local ledger, and insert a synthetic "Adjustment" session.
  - *Cons:* Confusing to students; litters the ledger with artificial adjustment entries.

> **Recommended Default:** **Option A (Effective Date Horizon).** Clean, mathematically sound, and auditable.

---

## Approval Request

Please review the recommended defaults above. You may approve the recommended defaults in full or specify modifications for any individual decision. Upon your approval, we will proceed immediately to **Milestone 1 (Foundation, Database & Auth)**.
