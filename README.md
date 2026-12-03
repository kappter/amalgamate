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

## Milestone 0: The First Encounter (Implemented on `milestone-0/first-encounter`)

Milestone 0 is a self-contained, static browser application built with **TypeScript, React 19, Vite 7, Tailwind CSS v4, and Vitest**. It runs completely independently of any external server, database, authentication provider, or proprietary platform infrastructure, using versioned browser `localStorage` (`schemaVersion: 1`) with JSON export/import backup.

### Module Structure

```text
src/
  data/
    seed-bank-v1.json          # 100 structured concepts across 10 disciplines (v1.0.0)
  modules/
    types.ts                   # Versioned hypergraph & persistence entities
    concept-banks/             # Seed bank hydration, search, filtering, custom concept proposals
    encounters/                # Random Mode & Focus Mode generators + automated tests
    lineage/                   # Immutable configuration branching, canonical keys, ancestry + tests
    evaluations/               # 5-category evaluation, revision history, position changes + tests
    persistence/               # Validated localStorage repository, JSON export/import, reset
    metrics/                   # Derived local counters (no universal score) + tests
    demo/                      # Guided Sailboat Demonstration (Sail, Boat, Wind, optional roles)
  contexts/                    # State orchestration & reduced-motion preference
  components/                  # Accessible dark-celestial Observatory UI
  pages/                       # Main Observatory workspace & base-path-safe 404 fallback
docs/                          # Original design documents (preserved untouched)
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

After reviewing and merging `milestone-0/first-encounter` into `main`:
1. In GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
2. `.github/workflows/deploy-pages.yml` automatically runs `pnpm check`, `pnpm test`, and `pnpm build` (with `VITE_BASE_PATH=/amalgamate/`), adds a `404.html` SPA fallback, and publishes `dist/` to GitHub Pages.

### External Services & Runtime Requirements

- **Manus-specific dependencies:** None. All platform plugins, server stubs, database connectors, and runtime scripts have been omitted.
- **Required backend/API credentials:** None. All state persists locally in browser `localStorage` and can be exported/imported as JSON.
- **Optional external service:** `index.html` links to Google Fonts (`Newsreader`, `Plus Jakarta Sans`, `JetBrains Mono`) for typography enhancement; when offline or blocked, CSS falls back cleanly to system serif, sans-serif, and monospace stacks with zero functional impact.

## Status
Milestone 0 prototype implemented on branch `milestone-0/first-encounter` for code review. Thresholds, badge names, technology choices and research protocols in `/docs` remain proposals pending testing. No license has yet been selected.

**Embrace the random. Investigate the relationship. Preserve the journey.**
