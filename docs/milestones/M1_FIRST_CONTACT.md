# Milestone 1: First Contact — Architecture & Completion Report

**Branch:** `milestone-1/first-contact`  
**Base Commit:** `dbe529b` (Milestone 0.1 — The Dance)  
**Target Deployment:** GitHub Pages (`/amalgamate/`) + Supabase (PostgreSQL + Auth + RLS)

---

## Workstream Summary

### Workstream A — The Living Canvas (Visual Presentation Fix)
- **Root-Cause Audit of Deployed M0.1:** Inspecting the live Milestone 0.1 deployment revealed two visual defects: (1) `.animate-dance-membrane` only applied organic `border-radius` inside `@keyframes`, so reduced-motion or static mode stripped `border-radius` back to `0px` sharp rectangles, while Split mode explicitly rendered `rounded-2xl` boxes; (2) CSS drift moved only `±12–14px` over 26–33 seconds (~1 px/sec), leaving entities looking effectively pinned in place.
- **Implementation:** Created `src/modules/dance/livingCanvas.ts` and upgraded `src/components/OrbitalStage.tsx`:
  - Multi-harmonic Catmull-Rom closed cubic-Bezier SVG plasma membranes render organic, luminous conceptual orbs (never perfect circles or sharp rectangles) in both Dance and Split orbital views.
  - Continuous `requestAnimationFrame` choreography drives visible, slow, contemplative elliptical orbits with approach/separation radial breathing, harmonic contour morphing, and luminous proximity filaments that brighten as entities approach.
  - Scales cleanly from 2 to 6+ entities via accretion while maintaining collision-safe separation and crisp upright concept titles + optional discipline labels.
  - Preserves peripheral drawers (`Investigate` / `Evaluate`), touch swipe gestures, keyboard navigation, `Stacked` text-card mode, and OS `prefers-reduced-motion` + explicit `Living / Static` toggles (which freeze bodies into organic asymmetric silhouettes rather than rectangles).

### Workstream B — Supabase Authentication & 3 Participation States
- Implemented `src/modules/supabase/client.ts`, `src/modules/supabase/service.ts`, `src/contexts/AuthUniverseContext.tsx`, and `src/components/AuthModal.tsx`.
- Supports all three participation states without requiring registration to explore:
  1. **Local Exploration (No Account):** Default experience using browser `localStorage`.
  2. **Anonymous Authenticated Guest (`signInAnonymously`):** Temporary authenticated identity capable of joining invited universes.
  3. **Registered Participant:** Email/password registration, sign-in, session restoration, password recovery, sign-out, and seamless **Anonymous → Registered upgrade (`updateUser`)** preserving the exact user UUID and all universe contributions.

### Workstream C — Relational Multi-Tenant PostgreSQL Schema
- Implemented `supabase/migrations/202612030001_m1_core_schema.sql` (18 tables), `supabase/seed/seed_bank_v1.sql` (11 disciplines + 100 seed concepts/versions), and `docs/assets/m1-erd.png`.
- Enforces order-independent `canonical_concept_key`, arbitrary constituent counts ($k \ge 2$), independent concept preservation, distinct `original_recorded_at` vs `server_recorded_at` timestamps, revision history, and transactional universe-first pioneer attribution via partial unique index + advisory transaction locks.

### Workstream D — Independent Universes & Invitations
- Implemented multi-tenant universe creation (`create_private_universe`), role-based memberships (`owner`, `administrator`, `participant`), SHA-256 hashed single-display invitation links (`?invite=<token>`), and `src/components/UniverseModal.tsx`.
- Enforces strict isolation between universes with no global consensus or cross-universe migration.

### Workstream E — Security & Row-Level Security (RLS)
- Implemented `supabase/migrations/202612030002_m1_rls_and_rpcs.sql` with RLS enabled on **all 18 tables**.
- Enforces universe membership/ownership at the PostgreSQL layer, prevents unauthorized reads/writes/impersonation, locks private `conception_notes` to their author, enforces blind-until-evaluated reads on `evaluations` and `pioneer_proposals`, never exposes service-role keys in browser code, and includes anonymous universe caps (max 2) and active-invite caps (max 25/universe).
- Verified end-to-end against real PostgreSQL 16 in `supabase/tests/rls_and_acceptance.sql`.

### Workstream F — Shared Activity & The Buzz
- Implemented `get_canonical_buzz_summary`, `listUniverseActivity`, `mark_notifications_read`, updated `ActivityStrip.tsx` & `EvaluationDeck.tsx`, and added `ActivityCenterModal.tsx`.
- Shows genuine participation counts without revealing collective judgments until the caller submits an independent evaluation; notifies original proposers when peers interact with their configurations; provides read/unread tracking; never fabricates activity, participants, or consensus.

### Workstream G — Explicit Local History Migration
- Implemented `src/modules/migration/index.ts`, `src/components/LocalMigrationModal.tsx`, and transactional `import_local_history` RPC.
- Preserves existing `localStorage` workflow; requires explicit opt-in preview before importing; uses deterministic `import_fingerprint` hashes to skip duplicates cleanly; preserves `original_recorded_at`; keeps optional imported notes strictly `private`; never elevates historical local pioneer flags to verified universe-first claims.

### Workstream H — Automated & Live Browser Acceptance Verification
- Real PostgreSQL 16 test suite (`supabase/tests/rls_and_acceptance.sql`) + Vitest multi-session test suite (`src/modules/supabase/multiUserWorkflow.test.ts`, `src/modules/migration/migration.test.ts`, `src/modules/dance/livingCanvas.test.ts`) + live browser desktop/tablet/mobile verification.

### Milestone 1 Addendum — Evidence of Existence
- **Evaluation Panel Integration (`EvaluationDeck.tsx`, `EvidenceSubmissionForm.tsx`):** Selecting **"Already in existence"** (`already_established`) reveals an optional, collapsible evidence submission panel with fields for the existing artifact or abstract concept name, supporting HTTPS source URL, optional direct external HTTPS thumbnail URL, and brief explanation. Participants may submit without evidence or queue multiple supporting sources on a single evaluation, and may also submit additional evidence later from the peripheral Investigation Drawer.
- **Peripheral Placement & Epistemic Independence (`EvidenceCollectionPanel.tsx`):** Evidence records live strictly inside the peripheral `INVESTIGATE` drawer (and right-hand investigation column in Split mode) rather than cluttering the central Living Canvas. Collective evidence remains sealed until the participant records an independent evaluation on that canonical configuration—enforced simultaneously in React (`canRevealCollectiveEvidence`), PostgreSQL RLS (`existence_evidence_select_after_eval`), and the `get_amalgamation_evidence` RPC.
- **URL, XSS, SSRF & Zero-Image-Storage Security (`src/modules/evidence/urlSecurity.ts`, `previewMetadata.ts`, migration `0003`):** Both client and PostgreSQL enforce strict `https://`-only URLs, rejecting `http:`, `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, embedded credentials, XSS delimiters, `localhost`, internal hostnames, private RFC1918/link-local/cloud-metadata IPs (`169.254.169.254`), and IPv6/decimal/hex IP obfuscations. Images are never downloaded, uploaded, cached, or permanently stored—externally hosted thumbnails render directly with `referrerPolicy="no-referrer"` and fall back gracefully to structured source link cards on load error. Optional preview enrichment uses strictly allowlisted client-side public JSON metadata (Wikipedia REST summary API) with zero server-side URL proxying.
- **Distinction Between User-Submitted & Independently Verified Evidence + Reporting:** All participant submissions default to `verification_status = 'user_submitted'` with explicit UI epistemic disclaimers ("A submitted URL does not automatically establish the validity of an evaluation"). Direct participant deletes are disabled to preserve chronological submission history, participants can report `broken_link`, `irrelevant`, `misleading`, or `unsafe_or_spam` sources via `evidence_reports`, and only an independent universe owner/administrator (never the original contributor) can record `independently_verified` status via `review_existence_evidence`.
- **Acceptance Verification:** Verified via `src/modules/evidence/evidence.test.ts` (8 security & workflow test suites) and real PostgreSQL 16 assertions in `supabase/tests/rls_and_acceptance.sql`.

---

## Known Limitations & Deferred Work

- **Live Supabase Cloud Project Provisioning:** No Supabase project credentials were present in the build environment. All SQL migrations, seed files, RLS policies, RPCs, and client integration are verified against local PostgreSQL 16 and automated tests; live multi-device testing activates immediately once the founder creates a free Supabase project and supplies `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `docs/SUPABASE_SETUP.md`).
- **Custom User-Proposed Concepts in Shared Universes:** Seed bank concepts (`seed-bank-v1.json`) synchronize seamlessly across participants in a shared universe. Syncing user-authored custom concepts (`concept_custom_*`) into a universe-scoped `concepts` bank table is scaffolded in the schema (`concepts.universe_id`) and can be exposed in a follow-up UI pass.
- **Realtime Push Subscriptions:** Activity notifications refresh automatically on universe switch, encounter sync, evaluation submit, and manual refresh in the Activity Center. Adding Supabase Realtime WebSocket subscriptions can be layered on cleanly in Milestone 2 without schema changes.
- **Deferred to Later Milestones:** Cross-universe federation, global consensus, crystallization governance workflows, disciplinary badge progression rules (D14), public discovery directories, and native mobile apps remain intentionally deferred per the Roadmap.
