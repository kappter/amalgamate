-- ============================================================================
-- Amalgamator — Milestone 1 ("First Contact")
-- Migration 0001: Core Multi-Tenant Relational Schema
--
-- Logical entities covered:
--   1.  profiles
--   2.  universes
--   3.  universe_memberships
--   4.  invitations
--   5.  disciplines
--   6.  concept_banks
--   7.  concepts
--   8.  concept_versions
--   9.  amalgamations
--   10. amalgamation_versions (branching/accretion hyperedge snapshots)
--   11. amalgamation_constituents (arbitrary k >= 2 concepts per configuration)
--   12. encounter_events
--   13. evaluations (append-only revision history, max 280-char rationale)
--   14. pioneer_proposals (transactionally unique verified first-proposer)
--   15. conception_notes (private by default, distinct from evaluations)
--   16. lineage_relationships
--   17. activity_events
--   18. notification_read_states
--
-- Invariants:
--   - All tenant-owned data is scoped to universe_id.
--   - Canonical configuration keys are order-independent sorted concept keys.
--   - Server timestamps (server_recorded_at) are strictly separated from
--     imported historical timestamps (original_recorded_at, is_imported).
--   - Original concepts survive independently of amalgamations.
--   - Pioneer attribution is enforced transactionally via partial unique index.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Profiles (extends Supabase auth.users; supports anonymous -> registered upgrade)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Explorer',
  is_anonymous boolean NOT NULL DEFAULT false,
  upgraded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_display_name_length CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80)
);

CREATE OR REPLACE FUNCTION public.handle_auth_user_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_anon boolean := COALESCE(NEW.is_anonymous, false);
  v_display text := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    CASE
      WHEN v_is_anon THEN 'Guest Explorer'
      WHEN NEW.email IS NOT NULL THEN split_part(NEW.email, '@', 1)
      ELSE 'Explorer'
    END
  );
BEGIN
  INSERT INTO public.profiles (id, display_name, is_anonymous)
  VALUES (NEW.id, left(v_display, 80), v_is_anon)
  ON CONFLICT (id) DO UPDATE
    SET is_anonymous = EXCLUDED.is_anonymous,
        display_name = CASE
          WHEN public.profiles.display_name = 'Guest Explorer' AND NOT EXCLUDED.is_anonymous
            THEN EXCLUDED.display_name
          ELSE public.profiles.display_name
        END,
        upgraded_at = CASE
          WHEN public.profiles.is_anonymous = true AND EXCLUDED.is_anonymous = false
            THEN now()
          ELSE public.profiles.upgraded_at
        END,
        updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT OR UPDATE OF email, is_anonymous, raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_sync();

-- ----------------------------------------------------------------------------
-- 2. Universes (sovereign multi-tenant boundaries)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.universes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  visibility text NOT NULL DEFAULT 'private',
  seed_bank_version text NOT NULL DEFAULT '1.0.0',
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT universes_name_length CHECK (char_length(trim(name)) BETWEEN 2 AND 100),
  CONSTRAINT universes_description_length CHECK (char_length(description) <= 600),
  CONSTRAINT universes_visibility_check CHECK (visibility IN ('private', 'invite_only'))
);

CREATE INDEX IF NOT EXISTS idx_universes_owner_id ON public.universes(owner_id);

-- ----------------------------------------------------------------------------
-- 3. Universe Memberships (roles: owner, administrator, participant)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.universe_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'participant',
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT universe_memberships_role_check CHECK (role IN ('owner', 'administrator', 'participant')),
  CONSTRAINT universe_memberships_unique_member UNIQUE (universe_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_user_id ON public.universe_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_universe_role ON public.universe_memberships(universe_id, role);

-- ----------------------------------------------------------------------------
-- 4. Invitations (hashed tokens, expiration, usage caps for abuse prevention)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'participant',
  label text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_uses integer NOT NULL DEFAULT 10,
  uses_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invitations_role_check CHECK (role IN ('administrator', 'participant')),
  CONSTRAINT invitations_max_uses_check CHECK (max_uses BETWEEN 1 AND 100),
  CONSTRAINT invitations_uses_bounds CHECK (uses_count >= 0 AND uses_count <= max_uses)
);

CREATE INDEX IF NOT EXISTS idx_invitations_universe_active
  ON public.invitations(universe_id, expires_at)
  WHERE revoked_at IS NULL;

-- ----------------------------------------------------------------------------
-- 5. Disciplines (hierarchical/curated domain catalog)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.disciplines (
  id text PRIMARY KEY,
  label text NOT NULL,
  short_label text NOT NULL,
  description text NOT NULL DEFAULT '',
  accent_hex text NOT NULL,
  glow_rgba text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- 6. Concept Banks (versioned seed banks + optional universe custom banks)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concept_banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_key text NOT NULL,
  version text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_system boolean NOT NULL DEFAULT false,
  universe_id uuid REFERENCES public.universes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT concept_banks_scope_check CHECK (
    (is_system = true AND universe_id IS NULL)
    OR (is_system = false AND universe_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_concept_banks_unique_key
  ON public.concept_banks(bank_key, version, COALESCE(universe_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ----------------------------------------------------------------------------
-- 7. Concepts (stable independent identity; survives all amalgamations)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concepts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stable_key text NOT NULL,
  universe_id uuid REFERENCES public.universes(id) ON DELETE CASCADE,
  concept_bank_id uuid REFERENCES public.concept_banks(id) ON DELETE SET NULL,
  discipline_id text NOT NULL REFERENCES public.disciplines(id) ON DELETE RESTRICT,
  is_user_proposed boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_concepts_unique_stable_key
  ON public.concepts(stable_key, COALESCE(universe_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS idx_concepts_universe ON public.concepts(universe_id);
CREATE INDEX IF NOT EXISTS idx_concepts_discipline ON public.concepts(discipline_id);

-- ----------------------------------------------------------------------------
-- 8. Concept Versions (historical definitions preserved over time)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concept_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  version_number integer NOT NULL DEFAULT 1,
  name text NOT NULL,
  subtopic text NOT NULL DEFAULT '',
  definition text NOT NULL,
  difficulty text NOT NULL DEFAULT 'intermediate',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT concept_versions_number_positive CHECK (version_number >= 1),
  CONSTRAINT concept_versions_difficulty_check CHECK (
    difficulty IN ('foundational', 'intermediate', 'advanced', 'specialized', 'graduate')
  ),
  CONSTRAINT concept_versions_unique UNIQUE (concept_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_concept_versions_concept ON public.concept_versions(concept_id, version_number DESC);

-- ----------------------------------------------------------------------------
-- 9. Amalgamations (persistent encounter thread within a universe)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.amalgamations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  root_canonical_key text NOT NULL,
  mode text NOT NULL DEFAULT 'random',
  focus_discipline_id text REFERENCES public.disciplines(id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  is_imported boolean NOT NULL DEFAULT false,
  import_fingerprint text,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amalgamations_mode_check CHECK (mode IN ('random', 'focus', 'demo')),
  CONSTRAINT amalgamations_import_ts_check CHECK (
    (is_imported = false AND original_recorded_at IS NULL)
    OR (is_imported = true AND original_recorded_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_amalgamations_universe_canonical
  ON public.amalgamations(universe_id, root_canonical_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_amalgamations_import_dedup
  ON public.amalgamations(universe_id, import_fingerprint)
  WHERE import_fingerprint IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 10. Amalgamation Versions (specific canonical hyperedge configurations)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.amalgamation_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  version_number integer NOT NULL DEFAULT 1,
  parent_version_id uuid REFERENCES public.amalgamation_versions(id) ON DELETE RESTRICT,
  canonical_concept_key text NOT NULL,
  constituent_count integer NOT NULL,
  accretion_reason text,
  added_concept_id uuid REFERENCES public.concepts(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  is_imported boolean NOT NULL DEFAULT false,
  import_fingerprint text,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amalgamation_versions_number_positive CHECK (version_number >= 1),
  CONSTRAINT amalgamation_versions_min_constituents CHECK (constituent_count >= 2),
  CONSTRAINT amalgamation_versions_unique_num UNIQUE (amalgamation_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_amalg_versions_universe_canonical
  ON public.amalgamation_versions(universe_id, canonical_concept_key);
CREATE INDEX IF NOT EXISTS idx_amalg_versions_parent
  ON public.amalgamation_versions(parent_version_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_amalg_versions_import_dedup
  ON public.amalgamation_versions(universe_id, import_fingerprint)
  WHERE import_fingerprint IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 11. Amalgamation Constituents (supports arbitrary k >= 2 concepts + roles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.amalgamation_constituents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  concept_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE RESTRICT,
  concept_version_id uuid REFERENCES public.concept_versions(id) ON DELETE RESTRICT,
  role text,
  anchored boolean NOT NULL DEFAULT false,
  position_index integer NOT NULL DEFAULT 0,
  CONSTRAINT amalg_constituents_unique_concept UNIQUE (amalgamation_version_id, concept_id)
);

CREATE INDEX IF NOT EXISTS idx_amalg_constituents_version
  ON public.amalgamation_constituents(amalgamation_version_id);
CREATE INDEX IF NOT EXISTS idx_amalg_constituents_concept
  ON public.amalgamation_constituents(universe_id, concept_id);

-- ----------------------------------------------------------------------------
-- 12. Encounter Events (auditable record of each encounter in a universe)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.encounter_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  amalgamation_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  canonical_concept_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'random',
  focus_discipline_id text REFERENCES public.disciplines(id) ON DELETE SET NULL,
  is_imported boolean NOT NULL DEFAULT false,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_encounter_events_universe_canonical
  ON public.encounter_events(universe_id, canonical_concept_key);
CREATE INDEX IF NOT EXISTS idx_encounter_events_user
  ON public.encounter_events(universe_id, user_id, server_recorded_at DESC);

-- ----------------------------------------------------------------------------
-- 13. Evaluations (append-only; preserves full revision history)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  amalgamation_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  canonical_concept_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  revision_number integer NOT NULL DEFAULT 1,
  assessment text NOT NULL,
  next_direction text,
  confidence integer,
  rationale text,
  is_imported boolean NOT NULL DEFAULT false,
  import_fingerprint text,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT evaluations_revision_positive CHECK (revision_number >= 1),
  CONSTRAINT evaluations_assessment_check CHECK (
    assessment IN (
      'already_established',
      'potentially_novel_meaningful',
      'meaningful_trivial',
      'no_defensible_relationship',
      'insufficient_information'
    )
  ),
  CONSTRAINT evaluations_next_direction_check CHECK (
    next_direction IS NULL OR next_direction IN (
      'continue_investigating',
      'introduce_concepts',
      'consider_crystallization',
      'link_existing_entity',
      'place_dormant'
    )
  ),
  CONSTRAINT evaluations_confidence_check CHECK (confidence IS NULL OR confidence BETWEEN 1 AND 5),
  CONSTRAINT evaluations_rationale_length CHECK (rationale IS NULL OR char_length(rationale) <= 280),
  CONSTRAINT evaluations_unique_revision UNIQUE (amalgamation_version_id, user_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_evaluations_universe_canonical
  ON public.evaluations(universe_id, canonical_concept_key, server_recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_evaluations_user_canonical
  ON public.evaluations(universe_id, user_id, canonical_concept_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_evaluations_import_dedup
  ON public.evaluations(universe_id, import_fingerprint)
  WHERE import_fingerprint IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 14. Pioneer Proposals (transactional first-proposer uniqueness per universe)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pioneer_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  amalgamation_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  canonical_concept_key text NOT NULL,
  proposer_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  evaluation_id uuid REFERENCES public.evaluations(id) ON DELETE SET NULL,
  is_verified_universe_first boolean NOT NULL DEFAULT true,
  rationale text,
  is_imported boolean NOT NULL DEFAULT false,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  -- Imported local proposals MUST NEVER claim verified universe-first discovery
  CONSTRAINT pioneer_imported_cannot_be_verified CHECK (
    NOT (is_imported = true AND is_verified_universe_first = true)
  )
);

-- Transactional concurrency guarantee: at most ONE verified universe-first pioneer
-- per canonical concept configuration inside each universe.
CREATE UNIQUE INDEX IF NOT EXISTS idx_pioneer_unique_verified_per_universe
  ON public.pioneer_proposals(universe_id, canonical_concept_key)
  WHERE is_verified_universe_first = true;

CREATE INDEX IF NOT EXISTS idx_pioneer_proposer
  ON public.pioneer_proposals(universe_id, proposer_user_id);

-- ----------------------------------------------------------------------------
-- 15. Conception Notes (append-only, private by default, never auto-published)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conception_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  amalgamation_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  canonical_concept_key text NOT NULL,
  author_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  note_kind text NOT NULL DEFAULT 'initial_observation',
  body text NOT NULL,
  visibility text NOT NULL DEFAULT 'private',
  is_imported boolean NOT NULL DEFAULT false,
  import_fingerprint text,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conception_notes_kind_check CHECK (
    note_kind IN ('initial_observation', 'research_note', 'analogy', 'objection')
  ),
  CONSTRAINT conception_notes_visibility_check CHECK (visibility IN ('private', 'universe')),
  CONSTRAINT conception_notes_body_nonempty CHECK (char_length(trim(body)) BETWEEN 1 AND 4000),
  -- Imported historical notes remain private unless explicitly shared later
  CONSTRAINT conception_notes_imported_private CHECK (
    NOT (is_imported = true AND visibility <> 'private')
  )
);

CREATE INDEX IF NOT EXISTS idx_conception_notes_version_author
  ON public.conception_notes(amalgamation_version_id, author_user_id, server_recorded_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_conception_notes_import_dedup
  ON public.conception_notes(universe_id, import_fingerprint)
  WHERE import_fingerprint IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 16. Lineage Relationships (explicit parent -> child conceptual ancestry)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lineage_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  parent_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  child_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  relationship_type text NOT NULL DEFAULT 'accretion',
  introduced_concept_id uuid REFERENCES public.concepts(id) ON DELETE RESTRICT,
  rationale text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lineage_no_self_loop CHECK (parent_version_id <> child_version_id),
  CONSTRAINT lineage_relationship_type_check CHECK (
    relationship_type IN ('accretion', 'revision', 'crystallization', 'duplicate_link', 'convergence')
  ),
  CONSTRAINT lineage_unique_edge UNIQUE (parent_version_id, child_version_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS idx_lineage_universe_parent
  ON public.lineage_relationships(universe_id, parent_version_id);
CREATE INDEX IF NOT EXISTS idx_lineage_universe_child
  ON public.lineage_relationships(universe_id, child_version_id);

-- ----------------------------------------------------------------------------
-- 17. Activity Events ("The Buzz" — genuine multi-user activity stream)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  amalgamation_id uuid REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  amalgamation_version_id uuid REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  canonical_concept_key text,
  summary text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_imported boolean NOT NULL DEFAULT false,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT activity_events_type_check CHECK (
    event_type IN (
      'universe_created',
      'member_joined',
      'encounter_created',
      'evaluation_recorded',
      'pioneer_proposal_recorded',
      'accretion_branched',
      'concept_proposed',
      'local_history_imported'
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_activity_events_universe_recent
  ON public.activity_events(universe_id, server_recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_events_target_recent
  ON public.activity_events(target_user_id, universe_id, server_recorded_at DESC)
  WHERE target_user_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 18. Notification Read States (per-user read/unread tracking for Activity Center)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_read_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_event_id uuid NOT NULL REFERENCES public.activity_events(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_read_states_unique UNIQUE (user_id, activity_event_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_reads_user_universe
  ON public.notification_read_states(user_id, universe_id);

-- ----------------------------------------------------------------------------
-- Helper: Canonical Concept Key Computation (order-independent, deduplicated)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_canonical_concept_key(p_stable_keys text[])
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT string_agg(k, '::' ORDER BY k)
  FROM (
    SELECT DISTINCT lower(trim(x)) AS k
    FROM unnest(p_stable_keys) AS x
    WHERE trim(x) <> ''
  ) dedup;
$$;
