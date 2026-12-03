# Amalgamator — Milestone 1 Database Schema & Security Architecture

> **Scope:** PostgreSQL relational schema, Row-Level Security (RLS) policies, transactional RPCs, and seed-bank initialization introduced in **Milestone 1 ("First Contact")**. Existing conceptual design documents in `/docs` remain the vision source of truth and are preserved unchanged.

## Entity Relationship Diagram

![Amalgamator Milestone 1 Database ERD](assets/m1-erd.png)

*(Source Mermaid definition: [`docs/assets/m1-erd.mmd`](assets/m1-erd.mmd))*

## Version-Controlled SQL Assets

| File | Purpose |
|---|---|
| `supabase/migrations/202612030001_m1_core_schema.sql` | Creates all 18 multi-tenant tables, constraints, canonical-key function, indexes, transactional pioneer unique index, and `auth.users` profile-sync trigger |
| `supabase/migrations/202612030002_m1_rls_and_rpcs.sql` | Enables RLS on all 18 tables, creates membership/ownership/blind-evaluation/privacy policies, and defines 9 transactional `SECURITY DEFINER` RPCs |
| `supabase/migrations/202612030003_m1_evidence_of_existence.sql` | Adds dedicated `existence_evidence` and `evidence_reports` tables (tables 19–20), SQL HTTPS/anti-SSRF URL validation functions, blind-until-evaluated RLS policies, immutable history guards, and 4 transactional evidence RPCs |
| `supabase/seed/seed_bank_v1.sql` | Idempotent SQL seed populating 11 disciplines, `seed-bank-v1` (v1.0.0), and all 100 global concepts + `concept_versions` directly from `src/data/seed-bank-v1.json` |
| `supabase/tests/rls_and_acceptance.sql` | Automated PostgreSQL verification suite exercising cross-universe isolation, blind-until-evaluated enforcement, transactional pioneer locking, migration deduplication, Evidence of Existence SSRF/XSS/RLS controls, and abuse limits |

## 20 Logical & Relational Entities

1. **`profiles`** — Application user profile synced automatically from Supabase `auth.users`. Tracks `is_anonymous` and `upgraded_at` so anonymous-to-registered upgrades preserve the exact same `uuid` primary key and every prior contribution.
2. **`universes`** — Independent intellectual ecosystems (`id`, unique `slug`, `name`, `description`, `visibility`, `seed_bank_version`, `owner_id`). Zero global consensus or cross-universe merging.
3. **`universe_memberships`** — Tenant membership join table with roles `owner`, `administrator`, and `participant`, unique per `(universe_id, user_id)`.
4. **`invitations`** — SHA-256 hashed invite tokens (`token_hash` only; raw tokens are returned once on creation and never stored in plaintext), role grant, `max_uses`, `uses_count`, `expires_at`, and `revoked_at`.
5. **`disciplines`** — Top-level knowledge domains (10 seed disciplines + `custom`).
6. **`concept_banks`** — Versioned concept banks (`universe_id IS NULL` for shared global seed banks, or scoped to a specific universe).
7. **`concepts`** — Stable concept identities (`stable_key`, e.g., `concept_bio_biomimicry`) preserved independently from any amalgamations in which they participate.
8. **`concept_versions`** — Immutable versioned concept definitions (`name`, `definition`, `subtopic`, `difficulty`, `uncertainty`).
9. **`amalgamations`** — Logical encounter lineage container scoped to a `universe_id`, carrying `root_canonical_key`, `mode`, `focus_discipline_id`, and distinct `original_recorded_at` vs `server_recorded_at`.
10. **`amalgamation_versions`** — Immutable configurations of $k \ge 2$ concepts with order-independent `canonical_concept_key` (`public.canonical_concept_key(text[])`), `parent_version_id`, `version_number`, and optional `accretion_reason`.
11. **`amalgamation_constituents`** — Arbitrary-arity constituent links ($2, 3, 4, \dots, n$ concepts) with optional contextual `role` and `rationale`, preserving original `concepts` untouched.
12. **`encounter_events`** — Append-only audit log of encounters within a universe.
13. **`evaluations`** — Append-only independent evaluation revisions (`assessment`, `next_direction`, `confidence`, concise `rationale` capped at 280 chars, `revision_number`, `previous_assessment`, `is_position_change`, `is_imported`, `original_recorded_at`, `server_recorded_at`, `import_fingerprint`).
14. **`pioneer_proposals`** — Transactionally enforced universe-first attribution table with partial unique index `ux_pioneer_verified_universe_canonical ON (universe_id, canonical_concept_key) WHERE is_verified_universe_first = TRUE`.
15. **`conception_notes`** — Immutable timestamped research & observation notes (`visibility` = `'private'` by default, strictly readable only by `author_user_id` unless explicitly shared).
16. **`lineage_relationships`** — Directed parent-to-child configuration relationships (`accretion`, `refinement`, `revisit`) supporting arbitrary branching DAGs/trees.
17. **`activity_events`** — Genuine shared universe activity stream (`pioneer_proposal_recorded`, `evaluation_recorded`, `accretion_branched`, `member_joined`, `local_history_imported`) with optional `target_user_id` notifying original proposers when another member interacts with their configuration.
18. **`notification_read_states`** — Per-user read/unread state tracking for `activity_events`.
19. **`existence_evidence`** — Dedicated append-only table storing user-submitted Evidence of Existence for an amalgamation or specific evaluation (`artifact_name`, validated external HTTPS `source_url`, normalized `source_domain`, optional external HTTPS `thumbnail_url`, `explanation`, `attribution_label`, plain-text `preview_metadata`, `contributor_user_id`, `verification_status` ∈ `{user_submitted, independently_verified, disputed}`, `verified_by`, `verified_at`, and `server_recorded_at`). Never downloads, caches, or stores image binaries; supports multiple submissions per amalgamation and per evaluation; prevents self-verification via `CHECK (verified_by IS NULL OR verified_by <> contributor_user_id)`.
20. **`evidence_reports`** — Structured participant reports flagging broken, irrelevant, misleading, or unsafe/spam sources (`broken_link`, `irrelevant`, `misleading`, `unsafe_or_spam`) without deleting immutable submission history.

## Row-Level Security (RLS) Matrix

RLS is enabled on **all 20 tables** (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).

| Domain | Read Policy | Write Policy |
|---|---|---|
| `universes`, `universe_memberships` | Active members of `universe_id` only | Managed through verified RPCs (`create_private_universe`, `accept_universe_invitation`) and owner/admin policies |
| `invitations` | `owner` and `administrator` of `universe_id` only | `owner` and `administrator` via `create_universe_invitation` (hashed token + active-invite cap) |
| `evaluations` & `pioneer_proposals` | **Blind-until-evaluated:** Members see their own rows immediately; peers' rows for `(universe_id, canonical_concept_key)` are readable **only after** `public.has_evaluated_canonical(universe_id, canonical_concept_key)` is `TRUE` | Own rows via `submit_shared_evaluation` or `import_local_history` |
| `conception_notes` | Private notes (`visibility = 'private'`) are readable **exclusively by `author_user_id`**; universe-shared notes readable by members | Author-only insert for members of `universe_id` |
| `amalgamations`, `amalgamation_versions`, `amalgamation_constituents`, `lineage_relationships`, `encounter_events`, `activity_events` | Active members of `universe_id` only | Members of `universe_id` (enforced via RPCs and `WITH CHECK` policies) |
| `notification_read_states` | Own rows (`user_id = auth.uid()`) | Own rows via `mark_notifications_read` |

## Transactional RPC Contracts

| RPC Function | Security & Integrity Guarantee |
|---|---|
| `create_private_universe(p_name, p_description, p_seed_bank_version)` | Creates universe + `owner` membership atomically; limits anonymous accounts to 2 owned universes |
| `create_universe_invitation(p_universe_id, p_role, p_max_uses, p_expires_in_hours, p_label)` | Requires `owner`/`administrator`; caps active invites at 25/universe; stores only SHA-256 `token_hash` |
| `accept_universe_invitation(p_raw_token)` | Verifies hash, expiry, revocation, and `max_uses` under row lock; increments `uses_count` and inserts membership atomically |
| `record_shared_encounter(p_universe_id, p_concept_stable_keys, p_mode, p_focus_discipline_id)` | Reuses existing `(universe_id, canonical_concept_key)` root configuration order-independently (`A+B` == `B+A`) |
| `submit_shared_evaluation(...)` | Appends revision without overwriting history; uses PostgreSQL advisory transaction lock + partial unique index for race-free pioneer attribution; emits genuine `activity_events` |
| `branch_shared_amalgamation(...)` | Creates immutable child `amalgamation_version` ($k+1$ concepts) + `lineage_relationships` edge without modifying parent or transferring parent evaluations |
| `get_canonical_buzz_summary(p_universe_id, p_canonical_key)` | Returns genuine counts (`total_evaluation_events`, `distinct_participants`, `distinct_versions`) while keeping `collective_breakdown = NULL` until caller evaluates |
| `import_local_history(p_universe_id, p_payload)` | Explicitly imports historical local records using deterministic `import_fingerprint` deduplication, preserves `original_recorded_at`, locks imported notes to `visibility = 'private'`, and never creates verified pioneer claims |
| `mark_notifications_read(p_universe_id, p_event_ids)` | Upserts per-user `notification_read_states` idempotently |
| `existence_evidence` | **Blind-until-evaluated:** Members read their own submissions immediately; collective evidence on `(universe_id, canonical_concept_key)` is readable **only after** `public.has_user_evaluated_canonical(universe_id, canonical_concept_key)` is `TRUE` | Member inserts forced to `verification_status = 'user_submitted'`; no direct participant `UPDATE`/`DELETE` (preserves immutable history) |
| `evidence_reports` | Own reports, universe owners/admins, or members who have evaluated the evidence's canonical configuration | Active universe members who have evaluated the configuration (deduplicated per `(evidence_id, reporter_user_id, reason)`) |
| `submit_existence_evidence(...)` | Validates public HTTPS URLs via `is_safe_external_https_url()` (blocking `http:`, `javascript:`, `data:`, credentials, `localhost`, RFC1918/link-local/cloud-metadata IPs), enforces per-user spam cap (25/config), whitelists plain-text preview metadata, and records `verification_status = 'user_submitted'` with server timestamp |
| `get_amalgamation_evidence(p_universe_id, p_canonical_concept_key)` | Enforces strict epistemic independence: returns `{ unlocked: false, evidence: [] }` with zero leakage before caller evaluates; unlocks full chronological history with report aggregates after evaluation |
| `report_existence_evidence(p_universe_id, p_evidence_id, p_reason, p_details)` | Allows evaluated universe members to flag `broken_link`, `irrelevant`, `misleading`, or `unsafe_or_spam` sources while keeping submission history intact |
| `review_existence_evidence(p_universe_id, p_evidence_id, p_verification_status, p_verification_note)` | Owner/administrator-only independent verification transition; explicitly rejects self-verification (`contributor_user_id <> auth.uid()`) |
