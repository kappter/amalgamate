-- ============================================================================
-- Amalgamator — Milestone 1.1 ("The Art of Exploration")
-- Additive Migration 0004:
--   1. Canonical Revisit Tracking & Refresh Deduplication on encounter_events (E05)
--   2. Configurable Participation Badges (badge_definitions, participant_badges) (E03)
--   3. Automatic Server-Side Badge Awarding Trigger (distinct canonical configs only)
--   4. Shared Universe Passport Summary RPC (get_my_universe_passport_summary)
--
-- Strictly additive & idempotent. Preserves all Milestone 1 RLS policies,
-- blind-until-evaluated protections, evidence security, and universe isolation.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Additive Revisit Columns & Refresh Deduplication Index on encounter_events
-- ----------------------------------------------------------------------------
ALTER TABLE public.encounter_events
  ADD COLUMN IF NOT EXISTS is_revisit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS client_visit_key text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_encounter_events_dedup_visit
  ON public.encounter_events (universe_id, user_id, canonical_concept_key, client_visit_key)
  WHERE client_visit_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_encounter_events_user_canonical
  ON public.encounter_events (universe_id, user_id, canonical_concept_key, server_recorded_at DESC);

-- ----------------------------------------------------------------------------
-- 2. Table 21: badge_definitions (Configurable, Extensible Badge Registry)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.badge_definitions (
  id text PRIMARY KEY,
  family text NOT NULL DEFAULT 'participation',
  name text NOT NULL,
  description text NOT NULL,
  threshold integer NOT NULL CHECK (threshold > 0),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.badge_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS badge_definitions_select_all ON public.badge_definitions;
CREATE POLICY badge_definitions_select_all
  ON public.badge_definitions FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- Seed initial Milestone 1.1 participation badge ladder (idempotent)
INSERT INTO public.badge_definitions (id, family, name, description, threshold, sort_order)
VALUES
  (
    'first_contact',
    'participation',
    'First Contact',
    'Evaluated your first conceptual configuration with independent thought.',
    1,
    10
  ),
  (
    'spark_seeker',
    'participation',
    'Spark Seeker',
    'Recorded independent evaluations across 10 distinct conceptual configurations.',
    10,
    20
  ),
  (
    'wanderer',
    'participation',
    'Wanderer',
    'Sustained curiosity across 100 distinct conceptual configurations.',
    100,
    30
  ),
  (
    'voyager',
    'participation',
    'Voyager',
    'Charted 1,000 distinct conceptual juxtapositions across the observatory.',
    1000,
    40
  ),
  (
    'cosmic_cartographer',
    'participation',
    'Cosmic Cartographer',
    'Evaluated 10,000 distinct conceptual configurations.',
    10000,
    50
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Table 22: participant_badges (Deduplicated Server-Awarded Badges)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.participant_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  badge_id text NOT NULL REFERENCES public.badge_definitions(id) ON DELETE RESTRICT,
  qualifying_count integer NOT NULL CHECK (qualifying_count > 0),
  awarded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (universe_id, user_id, badge_id)
);

CREATE INDEX IF NOT EXISTS idx_participant_badges_universe_user
  ON public.participant_badges (universe_id, user_id, awarded_at ASC);

ALTER TABLE public.participant_badges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS participant_badges_select_self_member ON public.participant_badges;
CREATE POLICY participant_badges_select_self_member
  ON public.participant_badges FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND user_id = auth.uid()
  );

-- Strictly server-derived: no direct client INSERT/UPDATE/DELETE policies.

-- ----------------------------------------------------------------------------
-- 4. Server-Side Badge Awarding Helper & Evaluation Trigger
-- ----------------------------------------------------------------------------
-- Governance invariant (docs/REPUTATION.md):
-- Awards are computed STRICTLY from distinct canonical configurations evaluated
-- by this participant inside this universe (never raw duplicate votes, never
-- majority agreement, never intelligence or mastery metrics).
CREATE OR REPLACE FUNCTION public.sync_participant_badges_for_user(
  p_universe_id uuid,
  p_user_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_distinct_eval_count integer := 0;
BEGIN
  IF p_universe_id IS NULL OR p_user_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT COUNT(DISTINCT e.canonical_concept_key)::integer
  INTO v_distinct_eval_count
  FROM public.evaluations e
  WHERE e.universe_id = p_universe_id
    AND e.user_id = p_user_id;

  IF v_distinct_eval_count > 0 THEN
    INSERT INTO public.participant_badges (
      universe_id,
      user_id,
      badge_id,
      qualifying_count
    )
    SELECT
      p_universe_id,
      p_user_id,
      bd.id,
      v_distinct_eval_count
    FROM public.badge_definitions bd
    WHERE bd.is_active = true
      AND bd.family = 'participation'
      AND bd.threshold <= v_distinct_eval_count
    ON CONFLICT (universe_id, user_id, badge_id) DO NOTHING;
  END IF;

  RETURN v_distinct_eval_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_award_participation_badges_after_eval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.sync_participant_badges_for_user(NEW.universe_id, NEW.user_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evaluations_award_badges ON public.evaluations;
CREATE TRIGGER trg_evaluations_award_badges
  AFTER INSERT ON public.evaluations
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_award_participation_badges_after_eval();

-- ----------------------------------------------------------------------------
-- 5. Upgrade record_shared_encounter with Revisit Detection & Refresh Dedupe
-- ----------------------------------------------------------------------------
-- Drop the 4-argument overload cleanly so the 5-argument version (with DEFAULT NULL)
-- accepts both 4-arg legacy calls and 5-arg M1.1 calls without ambiguity.
DROP FUNCTION IF EXISTS public.record_shared_encounter(uuid, text[], text, text);

CREATE OR REPLACE FUNCTION public.record_shared_encounter(
  p_universe_id uuid,
  p_concept_stable_keys text[],
  p_mode text DEFAULT 'random',
  p_focus_discipline_id text DEFAULT NULL,
  p_client_visit_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_canonical text;
  v_concept_ids uuid[];
  v_amalg_id uuid;
  v_version_id uuid;
  v_idx integer := 0;
  v_cid uuid;
  v_cvid uuid;
  v_reused boolean := false;
  v_clean_visit_key text := NULLIF(left(trim(COALESCE(p_client_visit_key, '')), 120), '');
  v_existing_visit public.encounter_events;
  v_prior_user_encounters integer := 0;
  v_is_revisit boolean := false;
  v_user_revisit_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  v_canonical := public.compute_canonical_concept_key(p_concept_stable_keys);
  IF v_canonical IS NULL OR array_length(string_to_array(v_canonical, '::'), 1) < 2 THEN
    RAISE EXCEPTION 'At least two distinct valid concepts are required';
  END IF;

  -- Resolve stable keys to concept IDs (system seed concepts or universe-scoped concepts)
  SELECT array_agg(c.id ORDER BY c.stable_key)
  INTO v_concept_ids
  FROM public.concepts c
  WHERE lower(c.stable_key) = ANY (string_to_array(v_canonical, '::'))
    AND (c.universe_id IS NULL OR c.universe_id = p_universe_id);

  IF v_concept_ids IS NULL OR array_length(v_concept_ids, 1) <> array_length(string_to_array(v_canonical, '::'), 1) THEN
    RAISE EXCEPTION 'One or more concepts were not found in this universe or seed bank';
  END IF;

  -- Refresh/session deduplication: if the exact client_visit_key was already recorded
  -- for this user + canonical configuration, return existing pointer without inflating revisits
  IF v_clean_visit_key IS NOT NULL THEN
    SELECT *
    INTO v_existing_visit
    FROM public.encounter_events ee
    WHERE ee.universe_id = p_universe_id
      AND ee.user_id = v_uid
      AND ee.canonical_concept_key = v_canonical
      AND ee.client_visit_key = v_clean_visit_key
    LIMIT 1;

    IF FOUND THEN
      SELECT COUNT(*)::integer
      INTO v_user_revisit_count
      FROM public.encounter_events ee
      WHERE ee.universe_id = p_universe_id
        AND ee.user_id = v_uid
        AND ee.canonical_concept_key = v_canonical
        AND ee.is_revisit = true;

      RETURN jsonb_build_object(
        'amalgamation_id', v_existing_visit.amalgamation_id,
        'amalgamation_version_id', v_existing_visit.amalgamation_version_id,
        'canonical_concept_key', v_canonical,
        'reused_existing', true,
        'is_revisit', v_existing_visit.is_revisit,
        'user_revisit_count', v_user_revisit_count,
        'deduplicated_refresh', true
      );
    END IF;
  END IF;

  -- Reuse an existing version in this universe with the identical canonical key if present
  SELECT v.amalgamation_id, v.id
  INTO v_amalg_id, v_version_id
  FROM public.amalgamation_versions v
  WHERE v.universe_id = p_universe_id
    AND v.canonical_concept_key = v_canonical
  ORDER BY v.server_recorded_at ASC
  LIMIT 1;

  IF v_version_id IS NOT NULL THEN
    v_reused := true;
  ELSE
    INSERT INTO public.amalgamations (
      universe_id,
      root_canonical_key,
      mode,
      focus_discipline_id,
      created_by
    )
    VALUES (
      p_universe_id,
      v_canonical,
      COALESCE(p_mode, 'random'),
      p_focus_discipline_id,
      v_uid
    )
    RETURNING id INTO v_amalg_id;

    INSERT INTO public.amalgamation_versions (
      universe_id,
      amalgamation_id,
      version_number,
      canonical_concept_key,
      constituent_count,
      created_by
    )
    VALUES (
      p_universe_id,
      v_amalg_id,
      1,
      v_canonical,
      array_length(v_concept_ids, 1),
      v_uid
    )
    RETURNING id INTO v_version_id;

    FOREACH v_cid IN ARRAY v_concept_ids LOOP
      SELECT cv.id INTO v_cvid
      FROM public.concept_versions cv
      WHERE cv.concept_id = v_cid
      ORDER BY cv.version_number DESC
      LIMIT 1;

      INSERT INTO public.amalgamation_constituents (
        universe_id,
        amalgamation_version_id,
        concept_id,
        concept_version_id,
        position_index
      )
      VALUES (p_universe_id, v_version_id, v_cid, v_cvid, v_idx);
      v_idx := v_idx + 1;
    END LOOP;
  END IF;

  -- Determine whether this participant has previously encountered this canonical key
  SELECT COUNT(*)::integer
  INTO v_prior_user_encounters
  FROM public.encounter_events ee
  WHERE ee.universe_id = p_universe_id
    AND ee.user_id = v_uid
    AND ee.canonical_concept_key = v_canonical;

  v_is_revisit := v_prior_user_encounters > 0;

  INSERT INTO public.encounter_events (
    universe_id,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    user_id,
    mode,
    focus_discipline_id,
    is_revisit,
    client_visit_key
  )
  VALUES (
    p_universe_id,
    v_amalg_id,
    v_version_id,
    v_canonical,
    v_uid,
    COALESCE(p_mode, 'random'),
    p_focus_discipline_id,
    v_is_revisit,
    v_clean_visit_key
  );

  SELECT COUNT(*)::integer
  INTO v_user_revisit_count
  FROM public.encounter_events ee
  WHERE ee.universe_id = p_universe_id
    AND ee.user_id = v_uid
    AND ee.canonical_concept_key = v_canonical
    AND ee.is_revisit = true;

  RETURN jsonb_build_object(
    'amalgamation_id', v_amalg_id,
    'amalgamation_version_id', v_version_id,
    'canonical_concept_key', v_canonical,
    'reused_existing', v_reused,
    'is_revisit', v_is_revisit,
    'user_revisit_count', v_user_revisit_count,
    'deduplicated_refresh', false
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC: get_my_universe_passport_summary (E03 + E05 Shared Passport Ledger)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_universe_passport_summary(
  p_universe_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_total_encounters integer := 0;
  v_unique_encountered integer := 0;
  v_revisit_count integer := 0;
  v_revisited_configs integer := 0;
  v_lifetime_evals integer := 0;
  v_distinct_evals integer := 0;
  v_position_changes integer := 0;
  v_reasoned_changes integer := 0;
  v_pioneers integer := 0;
  v_accretions integer := 0;
  v_evidence integer := 0;
  v_badges jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  -- Ensure any pre-existing evaluations from M1 immediately earn qualifying badges
  PERFORM public.sync_participant_badges_for_user(p_universe_id, v_uid);

  SELECT
    COUNT(*)::integer,
    COUNT(DISTINCT canonical_concept_key)::integer,
    COUNT(*) FILTER (WHERE is_revisit = true)::integer,
    COUNT(DISTINCT canonical_concept_key) FILTER (WHERE is_revisit = true)::integer
  INTO
    v_total_encounters,
    v_unique_encountered,
    v_revisit_count,
    v_revisited_configs
  FROM public.encounter_events
  WHERE universe_id = p_universe_id
    AND user_id = v_uid;

  SELECT
    COUNT(*)::integer,
    COUNT(DISTINCT canonical_concept_key)::integer
  INTO
    v_lifetime_evals,
    v_distinct_evals
  FROM public.evaluations
  WHERE universe_id = p_universe_id
    AND user_id = v_uid;

  -- Position changes: sequential evaluations on the same version where assessment changed
  WITH ordered_evals AS (
    SELECT
      amalgamation_version_id,
      assessment,
      rationale,
      LAG(assessment) OVER (
        PARTITION BY amalgamation_version_id
        ORDER BY revision_number ASC, server_recorded_at ASC
      ) AS prev_assessment
    FROM public.evaluations
    WHERE universe_id = p_universe_id
      AND user_id = v_uid
  )
  SELECT
    COUNT(*) FILTER (WHERE prev_assessment IS NOT NULL AND prev_assessment <> assessment)::integer,
    COUNT(*) FILTER (
      WHERE prev_assessment IS NOT NULL
        AND prev_assessment <> assessment
        AND length(trim(COALESCE(rationale, ''))) > 0
    )::integer
  INTO v_position_changes, v_reasoned_changes
  FROM ordered_evals;

  SELECT COUNT(*)::integer
  INTO v_pioneers
  FROM public.pioneer_proposals
  WHERE universe_id = p_universe_id
    AND proposer_user_id = v_uid;

  SELECT COUNT(*)::integer
  INTO v_accretions
  FROM public.amalgamation_versions
  WHERE universe_id = p_universe_id
    AND created_by = v_uid
    AND parent_version_id IS NOT NULL;

  SELECT COUNT(*)::integer
  INTO v_evidence
  FROM public.existence_evidence
  WHERE universe_id = p_universe_id
    AND contributor_user_id = v_uid;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'badge_id', bd.id,
        'name', bd.name,
        'description', bd.description,
        'threshold', bd.threshold,
        'qualifying_count', pb.qualifying_count,
        'awarded_at', pb.awarded_at
      )
      ORDER BY bd.threshold ASC
    ),
    '[]'::jsonb
  )
  INTO v_badges
  FROM public.participant_badges pb
  JOIN public.badge_definitions bd ON bd.id = pb.badge_id
  WHERE pb.universe_id = p_universe_id
    AND pb.user_id = v_uid;

  RETURN jsonb_build_object(
    'universe_id', p_universe_id,
    'total_encounters', v_total_encounters,
    'unique_configurations_encountered', v_unique_encountered,
    'revisit_count', v_revisit_count,
    'revisited_configurations_count', v_revisited_configs,
    'lifetime_evaluations', v_lifetime_evals,
    'distinct_configurations_evaluated', v_distinct_evals,
    'position_changes', v_position_changes,
    'reasoned_position_changes', v_reasoned_changes,
    'verified_pioneer_count', v_pioneers,
    'accretion_contributions', v_accretions,
    'evidence_submissions', v_evidence,
    'earned_badges', v_badges
  );
END;
$$;

GRANT SELECT ON public.badge_definitions TO anon, authenticated;
GRANT SELECT ON public.participant_badges TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_shared_encounter(uuid, text[], text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_universe_passport_summary(uuid) TO authenticated;
