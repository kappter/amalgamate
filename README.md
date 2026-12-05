# Amalgamator

> Can we teach the conditions of discovery without prescribing what must be discovered?

Amalgamator is an experimental environment for cultivating curiosity, conceptual transfer, evidence-based inquiry and invention. It brings concepts into proximity, invites independent judgment, and lets people introduce missing elements, investigate relationships and turn promising ideas into testable artifacts.

The goal is not to guarantee discovery or rank intelligence. It is to empower someone else to make the leap.

## The sailboat
A sail and a boat suggest a relationship. Wind supplies an enabling condition. Rigging and steering may contribute to a working configuration. Once recognized, the sailboat becomes an independent concept available for further encounters. Its constituents and lineage remain intact. This is an illustrative reconstruction, not a claim about the historical sequence of invention.

## Experience
- **Focus and training:** explore a discipline and its foundational through advanced vocabulary.
- **Random:** encounter unexpected concepts without an obligation to find a connection.
- **The Buzz:** make an independent judgment before seeing community positions and evidence.
- **Accretion:** introduce additional concepts and explain their roles.
- **Crystallization:** recognize a distinct entity through community review.
- **Dormancy and reawakening:** preserve unproductive encounters and reconsider them when warranted.
- **Manifestation:** document experiments, prototypes and other artifacts.

## Documentation
| Document | Scope |
|---|---|
| [Vision](docs/VISION.md) | Philosophy, origins and research foundations |
| [Experience](docs/EXPERIENCE.md) | Learning modes and interaction design |
| [Conceptual model](docs/CONCEPTUAL_MODEL.md) | Vocabulary, lifecycle and lineage |
| [Governance](docs/GOVERNANCE.md) | Evaluation, recognition and safeguards |
| [Reputation](docs/REPUTATION.md) | Intellectual passport, counters and badges |
| [Architecture](docs/ARCHITECTURE.md) | Hypergraph, data model and security |
| [Universes](docs/UNIVERSES.md) | Families, institutions, federation and scalability |
| [Roadmap](docs/ROADMAP.md) | Development milestones and acceptance criteria |
| [Principles](docs/PRINCIPLES.md) | Thirteen working laws and open decisions |

## December 3, 2026: First-use refinements

Proposed Milestone 0.1, **The Dance**, focuses on cognitive primacy and the human experience before expanding infrastructure.

| Document | Scope |
|---|---|
| [First-use journal](docs/journal/2026-12-03.md) | Founder reflections and feedback |
| [The Dance](docs/THE_DANCE.md) | Immersive encounter interface and peripheral panels |
| [Cognitive primacy](docs/COGNITIVE_PRIMACY.md) | Candidate Law XIV |
| [Intellectual lineage](docs/INTELLECTUAL_LINEAGE.md) | Conception timestamps and research histories |
| [Milestone 0.1 backlog](docs/milestones/M0.1_THE_DANCE.md) | Fourteen tasks, acceptance criteria and deferred dependencies |

These documents are proposals, not implementation claims.

---

## Milestone 0.1: The Dance (Implemented on `milestone-0.1/the-dance`)

Milestone 0.1 refines the standalone Milestone 0 application around **Cognitive Primacy** (Candidate Law XIV) and **The Dance** interaction design while preserving 100% of existing features, local history, seed banks, and GitHub Pages compatibility—without adding backend infrastructure, paid services, or synthetic community consensus.

### Key Refinements (D01–D11)
- **Immersive Contemplation Mode (`The Dance`) & Selectable `Split` View (D01):** When peripheral drawers are closed, only the dancing concepts, compact mode strip, and bottom Activity Strip occupy the canvas. Both Orbital and Stacked text-card views and optional discipline-label visibility are preserved.
- **Organic Dance Animation & Static Alternatives (D02):** Slow, organic drifting orbs with gentle breathing contours express contemplation rather than empirical scores, while keeping concept names upright and readable across 2–6+ constituents and long labels. Both OS `prefers-reduced-motion` and the header `Motion: Dance / Static` toggle freeze motion immediately.
- **Peripheral Drawers & Gesture/Keyboard Navigation (D03, D04):** Investigation, Moment of Conception Notes, and Lineage live in the Left drawer (`[` / `←`); Independent Evaluation ("The Buzz") and contributions live in the Right drawer (`]` / `→`), with vertically centered edge handles, scroll-safe horizontal touch swipes, focus restoration, `Esc` dismissal, and preserved draft input across drawer toggles.
- **Honest Local Activity Strip (D05):** Displays raw local evaluation events separately from distinct local participants, note/version counts, and local pioneer eligibility (`Unexamined locally · Pioneer eligible`) without exposing pre-vote outcomes or inventing community activity.
- **Contextual Nonblocking Contemplation & 280-Char Justification (D06, D07):** Context-aware nonblocking reminders encourage careful judgment without timers; optional concise justifications display a live character counter against a configurable 280-character limit (`DEFAULT_RATIONALE_MAX_CHARS`).
- **Moment of Conception & Refined Metrics (D08 + Defect Reviews):**
  - Immutable, append-only `ConceptionNote` records capture initial observations and follow-up research notes with device-local timestamps, kept separate from formal evaluations and preserved across JSON export/import (backwards-compatible with Milestone 0 backups).
  - **Distinct-configuration counting fix:** `distinctConfigurationsEvaluated` now counts unique canonical concept sets (`canonicalConceptKey`) rather than duplicate version records, while exposing `distinctVersionsEvaluated` separately.
  - **Explicit pioneer proposal semantics fix:** `pioneerProposalsLocal` now counts only explicit opt-in local pioneer proposals (`isExplicitPioneerProposal === true`, emitting a distinct `pioneer_proposal_recorded` event), rather than silently treating every `potentially_novel_meaningful` evaluation as a pioneer claim.
- **Deferred Backlog Preserved Out of Scope (D12–D14):** Shared community activity notifications (D12), production authentication/guest migration (D13), and disciplinary badge progression rules (D14) remain intentionally deferred pending shared infrastructure and governance review.

### Module Structure

```text
src/
  data/
    seed-bank-v1.json          # 100 structured concepts across 10 disciplines (v1.0.0)
  modules/
    types.ts                   # Versioned hypergraph, ConceptionNote & activity entities
    concept-banks/             # Seed bank hydration, search, filtering, custom concept proposals
    dance/                     # Pure drawer reducer, scroll-safe swipe classifier, contemplation prompts + tests
    encounters/                # Random Mode & Focus Mode generators + automated tests
    lineage/                   # Immutable configuration branching, canonical keys, ancestry + tests
    evaluations/               # 5-category evaluation, 280-char rationale, conception notes, activity summaries + tests
    persistence/               # Validated localStorage repository, JSON export/import (M0 backwards-compatible)
    metrics/                   # Derived local counters (canonical configs, explicit pioneers, no universal score) + tests
    demo/                      # Guided Sailboat Demonstration (Sail, Boat, Wind, optional roles)
  contexts/                    # State orchestration & reduced-motion preference
  components/                  # Observatory UI, ActivityStrip, ConceptionNotesPanel, PeripheralDrawer
  pages/                       # Main Observatory workspace & base-path-safe 404 fallback
docs/                          # Original & December 3 design documents (preserved untouched)
.github/workflows/
  deploy-pages.yml             # PR verification + GitHub Pages deployment on merge to main
```

### Local Development & Testing

**Prerequisites:** Node.js 20+ (22 LTS recommended) and `pnpm` (`10.18.0`).

```bash
# Install dependencies
pnpm install --frozen-lockfile

# Run local development server (defaults to http://localhost:5173/amalgamate/)
pnpm dev

# Optional: run locally at root "/" instead of "/amalgamate/"
VITE_BASE_PATH=/ pnpm dev

# Run TypeScript type check
pnpm check

# Run automated test suite (Vitest)
pnpm test

# Build production static bundle for GitHub Pages (/amalgamate/)
pnpm build

# Preview the built production bundle locally at http://localhost:4173/amalgamate/
pnpm preview
```

### GitHub Pages Deployment

The application is preconfigured in `vite.config.ts` and `src/App.tsx` for deployment under the `/amalgamate/` base path (`https://kappter.github.io/amalgamate/`).

After reviewing and merging `milestone-0.1/the-dance` into `main`:
1. In GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
2. `.github/workflows/deploy-pages.yml` automatically runs `pnpm check`, `pnpm test`, and `pnpm build` (with `VITE_BASE_PATH=/amalgamate/`), adds a `404.html` SPA fallback, and publishes `dist/` to GitHub Pages.

### Open Decisions Retained for Founder Review
- Left (Investigation/Notes/Lineage) vs. Right (Evaluation/Contributions) drawer mapping.
- Exact swipe thresholds (`56px`, `1.5:1` horizontal dominance, `20px` browser edge gutter) and animation periods (`26–33s`).
- Proposed `280`-character concise justification cap (`DEFAULT_RATIONALE_MAX_CHARS`).
- Whether `The Dance` remains the default view with `Split` as a toggle, or vice versa.
- Ratification of Candidate Law XIV (`docs/COGNITIVE_PRIMACY.md`).

### External Services & Runtime Requirements

- **Manus-specific dependencies:** None.
- **Required backend/API credentials:** None. All state persists locally in browser `localStorage` and can be exported/imported as JSON.
- **Optional external service:** `index.html` links to Google Fonts (`Newsreader`, `Plus Jakarta Sans`, `JetBrains Mono`) for typography enhancement; when offline or blocked, CSS falls back cleanly to system serif, sans-serif, and monospace stacks with zero functional impact.

## Milestone 1: First Contact (Implemented on `milestone-1/first-contact`)

Milestone 1 extends the standalone Milestone 0.1 observatory into a secure, multi-user intellectual ecosystem backed by **Supabase (PostgreSQL + Authentication + Row-Level Security)** while fixing the visual presentation of conceptual entities in **The Dance** — all without breaking zero-account local exploration or GitHub Pages deployment.

| Milestone 1 Document | Scope |
|---|---|
| [Milestone 1 Report](docs/milestones/M1_FIRST_CONTACT.md) | Workstreams A–H implementation summary, security invariants, known limitations, and deferred work |
| [Database Schema & ERD](docs/DATABASE_SCHEMA.md) | All 18 multi-tenant PostgreSQL tables, rendered ERD (`docs/assets/m1-erd.png`), RLS matrix, and 9 transactional RPCs |
| [Supabase & GitHub Pages Setup](docs/SUPABASE_SETUP.md) | Step-by-step Supabase project setup, migrations, seed initialization, Auth config, `.env.example`, and GitHub Actions deployment |

### Highlights of Milestone 1 (Workstreams A–H)

The Living Canvas (`src/modules/dance/livingCanvas.ts` and `src/components/OrbitalStage.tsx`) replaces static boxes and nearly imperceptible drift with luminous, organic SVG plasma orbs that gently morph, approach, separate, and orbit in both Dance and Split orbital views across 2 to 6+ accreted concepts, while freezing into organic asymmetric silhouettes when reduced motion or Static mode is active.

Authentication and Independent Universes (`src/modules/supabase/`, `src/contexts/AuthUniverseContext.tsx`, `AuthModal`, `UniverseModal`) support all three participation states — local exploration without an account, anonymous authenticated guest sessions, and permanent registered accounts with seamless anonymous-to-registered upgrades that preserve every contribution. Each shared universe is strictly isolated at the PostgreSQL layer through Row-Level Security on all 18 tables, SHA-256 hashed invitation links, blind-until-evaluated Buzz summaries (`ActivityStrip`, `ActivityCenterModal`), transactional universe-first pioneer attribution, and explicit idempotent Local History Migration (`src/modules/migration/`, `LocalMigrationModal`).

### Environment Variables & Database Assets

Copy `.env.example` to `.env.local` and supply only public browser keys (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; never a service-role key). When those variables are omitted, the application runs seamlessly in Personal Local Universe mode without simulating multi-user activity. Version-controlled database files live under `supabase/migrations/`, `supabase/seed/seed_bank_v1.sql` (generated via `pnpm seed:sql`), and `supabase/tests/rls_and_acceptance.sql`.

## December 3 participant field notes and proposed next milestones

Following the live M1 deployment and creation of Genesis Observatory, founder feedback identified the next exploration, reflection, knowledge-curation and business workstreams.

| Document | Scope |
|---|---|
| [Participant field notes](docs/journal/2026-12-03_FIELD_NOTES.md) | Founder observations from actual use |
| [M1.1: The Art of Exploration](docs/milestones/M1.1_THE_ART_OF_EXPLORATION.md) | E01–E10 backlog, proposed M1.1–M1.3 sequencing and acceptance criteria |
| [Curricular Atlas](docs/CURRICULAR_ATLAS.md) | Academic source research and Intelligent Add / Concept Curator |
| [AI-assisted operations](docs/AI_ASSISTED_OPERATIONS.md) | Parallel commercialization and founder approval model |

These are proposals, not implementation claims. Complete live M1 multi-user acceptance before starting the next development cycle.

## Status
Milestone 1 (**First Contact**) deployed from main (initial M1 commit `c47299e`). Live registration and private universe creation observed; persistent evaluations, multi-user interaction and evidence submission remain to be verified. Existing design documents in `/docs` remain untouched as the vision source of truth. No license has yet been selected.

**Embrace the random. Investigate the relationship. Preserve the journey.**

## December 5: Recognition, convergence and birth

- [Founder revelations](docs/journal/2026-12-05_REVELATIONS.md)
- [Candidate foundational laws](docs/PRINCIPLES.md#december-5-candidate-laws-pending-founder-ratification)
- [M1.2: The Buzz and the Birth](docs/milestones/M1.2_THE_BUZZ_AND_THE_BIRTH.md)
- [M1.3: The Curator's Observatory](docs/milestones/M1.3_THE_CURATORS_OBSERVATORY.md)

M1.1 source pushed to main at `ccf5f0f`; production acceptance remains unverified here. New milestones are proposed, not implemented. M1.3 provisionally precedes Curricular Atlas (M1.4); earlier Actually Report backlog remains open.
