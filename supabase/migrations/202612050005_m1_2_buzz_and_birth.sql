-- ============================================================================
-- Amalgamator — Milestone 1.2 ("The Buzz and the Birth")
-- Additive Migration 0005:
--   B01: Concurrency-safe persistent universe-specific amalgamation identity
--        + cross-universe-isolated deep-link resolver
--   B02/B03: Extended intellectual activity events (recognition, convergence,
--            name_proposed, comment_posted, conceptual_birth, stewardship)
--            + cursor-based incremental heartbeat RPC
--            + Epistemic-Independence DB hardening (revoke direct table read/write
--              on activity_events & pioneer_proposals; replace raw Realtime pub
--              with sanitized Table 29: universe_heartbeat_pulses)
--   B04: Persistent Intellectual Dialogue (Table 23: amalgamation_comments)
--   B05: The Significance of a Name (Table 24: proposed_names)
--   B06: Independent Convergence & Configurable Review Criteria
--        (Table 25: universe_governance_configs + convergence analytics)
--   B07: Conceptual Birth (Table 26: conceptual_births + transactional,
--        idempotent universe-scoped concept admission)
--   B08: Minimum Intellectual Stewardship
--        (Table 27: content_reports, Table 28: moderation_audit_log)
--
-- Strictly additive & idempotent. Does NOT modify migrations 0001-0004.
-- Preserves all existing production records, universe isolation, blind
-- independent evaluation, evidence security, revisits, and badges.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- B01: Concurrency-Safe Persistent Universe Amalgamation Identity
-- ----------------------------------------------------------------------------
-- Ensure at most one persistent non-imported root amalgamation per
-- (universe_id, root_canonical_key). We keep imported rows safe if legacy
-- duplicates ever existed by deduplicating only live canonical root identity
-- through a unique index on (universe_id, root_canonical_key) WHERE is_imported = false,
-- plus advisory locking inside record_shared_encounter so concurrent first
-- encounters always converge on one amalgamation_id.
CREATE UNIQUE INDEX IF NOT EXISTS uq_amalgamations_universe_canonical_live
  ON public.amalgamations (universe_id, root_canonical_key)
  WHERE is_imported = false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_amalgamation_versions_universe_canonical_root_live
  ON public.amalgamation_versions (universe_id, canonical_concept_key)
  WHERE parent_version_id IS NULL AND is_imported = false;

-- ----------------------------------------------------------------------------
-- B02/B03: Extend activity_events types for Meaningful Intellectual Events
-- ----------------------------------------------------------------------------
ALTER TABLE public.activity_events
  DROP CONSTRAINT IF EXISTS activity_events_type_check;

ALTER TABLE public.activity_events
  ADD CONSTRAINT activity_events_type_check CHECK (
    event_type IN (
      'universe_created',
      'member_joined',
      'encounter_created',
      'evaluation_recorded',
      'pioneer_proposal_recorded',
      'accretion_branched',
      'concept_proposed',
      'local_history_imported',
      -- Milestone 1 Addendum evidence events
      'evidence_submitted',
      'evidence_reported',
      -- Milestone 1.2 meaningful intellectual events
      'recognition_recorded',
      'convergence_reached',
      'name_proposed',
      'comment_posted',
      'conceptual_birth',
      'content_reported',
      'content_quarantined',
      'content_restored'
    )
  );

CREATE INDEX IF NOT EXISTS idx_activity_events_universe_cursor
  ON public.activity_events (universe_id, server_recorded_at ASC, id ASC);

-- ----------------------------------------------------------------------------
-- Epistemic-Independence DB-Layer Hardening:
-- 1) Close direct read/write bypasses on public.activity_events from migration
--    0002 (activity_events_select_member / activity_events_insert_self) so NO
--    authenticated member can bypass get_universe_activity_since to inspect raw
--    outcome-revealing rows or forge recognition/convergence/birth events.
-- 2) Close direct client INSERT bypass on public.pioneer_proposals so verified
--    universe-first pioneer claims can only be recorded by submit_shared_evaluation.
-- ----------------------------------------------------------------------------
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS activity_events_select_member ON public.activity_events;
DROP POLICY IF EXISTS activity_events_insert_self ON public.activity_events;
REVOKE ALL PRIVILEGES ON TABLE public.activity_events FROM authenticated, anon, PUBLIC;

DROP POLICY IF EXISTS pioneer_insert_self ON public.pioneer_proposals;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.pioneer_proposals FROM authenticated, anon, PUBLIC;

-- ----------------------------------------------------------------------------
-- B02/B03: Table 29 — universe_heartbeat_pulses (Sanitized Realtime Signal)
-- ----------------------------------------------------------------------------
-- Dedicated Realtime signal table that intentionally contains ZERO target
-- configuration identifiers (no amalgamation_id, no canonical_concept_key),
-- ZERO actor/target user IDs, ZERO summaries, and ZERO raw metadata.
-- Clients subscribe to universe-scoped pulses and immediately reconcile via
-- the per-caller filtered SECURITY DEFINER RPC get_universe_activity_since.
CREATE TABLE IF NOT EXISTS public.universe_heartbeat_pulses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  pulse_kind text NOT NULL,
  sound_cue text NOT NULL,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT heartbeat_pulses_kind_check CHECK (
    pulse_kind IN ('activity', 'recognition', 'convergence', 'birth')
  ),
  CONSTRAINT heartbeat_pulses_cue_check CHECK (
    sound_cue IN ('silent', 'recognition', 'convergence', 'birth')
  )
);

CREATE INDEX IF NOT EXISTS idx_universe_heartbeat_pulses_universe_ts
  ON public.universe_heartbeat_pulses (universe_id, server_recorded_at DESC);

ALTER TABLE public.universe_heartbeat_pulses ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.universe_heartbeat_pulses FROM authenticated, anon, PUBLIC;
GRANT SELECT ON TABLE public.universe_heartbeat_pulses TO authenticated;

DROP POLICY IF EXISTS universe_heartbeat_pulses_select_member ON public.universe_heartbeat_pulses;
CREATE POLICY universe_heartbeat_pulses_select_member
  ON public.universe_heartbeat_pulses FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

CREATE OR REPLACE FUNCTION public.emit_universe_heartbeat_pulse()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pulse_kind text;
  v_sound_cue text;
BEGIN
  IF NEW.event_type = 'encounter_created' THEN
    RETURN NEW;
  END IF;

  IF NEW.event_type = 'conceptual_birth' THEN
    v_pulse_kind := 'birth';
    v_sound_cue := 'birth';
  ELSIF NEW.event_type = 'convergence_reached' THEN
    v_pulse_kind := 'convergence';
    v_sound_cue := 'convergence';
  ELSIF NEW.event_type IN ('recognition_recorded', 'pioneer_proposal_recorded') THEN
    v_pulse_kind := 'recognition';
    v_sound_cue := 'recognition';
  ELSE
    v_pulse_kind := 'activity';
    v_sound_cue := 'silent';
  END IF;

  INSERT INTO public.universe_heartbeat_pulses (
    universe_id,
    pulse_kind,
    sound_cue,
    server_recorded_at
  )
  VALUES (
    NEW.universe_id,
    v_pulse_kind,
    v_sound_cue,
    COALESCE(NEW.server_recorded_at, now())
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_events_emit_heartbeat_pulse ON public.activity_events;
CREATE TRIGGER trg_activity_events_emit_heartbeat_pulse
  AFTER INSERT ON public.activity_events
  FOR EACH ROW
  EXECUTE FUNCTION public.emit_universe_heartbeat_pulse();

-- Ensure raw activity_events is NEVER published in supabase_realtime, and
-- register ONLY the sanitized universe_heartbeat_pulses table when present.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'activity_events'
    ) THEN
      BEGIN
        ALTER PUBLICATION supabase_realtime DROP TABLE public.activity_events;
      EXCEPTION
        WHEN undefined_object THEN NULL;
      END;
    END IF;

    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.universe_heartbeat_pulses;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_object THEN NULL;
    END;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- B04: Table 23 — amalgamation_comments (Intellectual Dialogue)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.amalgamation_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  amalgamation_version_id uuid REFERENCES public.amalgamation_versions(id) ON DELETE SET NULL,
  canonical_concept_key text NOT NULL,
  author_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  moderation_status text NOT NULL DEFAULT 'visible',
  quarantined_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  quarantined_at timestamptz,
  quarantine_reason text,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amalg_comments_body_length CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  CONSTRAINT amalg_comments_moderation_check CHECK (moderation_status IN ('visible', 'quarantined')),
  CONSTRAINT amalg_comments_reason_length CHECK (quarantine_reason IS NULL OR char_length(quarantine_reason) <= 500)
);

CREATE INDEX IF NOT EXISTS idx_amalg_comments_universe_amalg
  ON public.amalgamation_comments (universe_id, amalgamation_id, server_recorded_at ASC);
CREATE INDEX IF NOT EXISTS idx_amalg_comments_rate_limit
  ON public.amalgamation_comments (universe_id, author_user_id, server_recorded_at DESC);

ALTER TABLE public.amalgamation_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS amalg_comments_select_after_eval ON public.amalgamation_comments;
CREATE POLICY amalg_comments_select_after_eval
  ON public.amalgamation_comments FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      (
        moderation_status = 'visible'
        AND public.has_user_evaluated_canonical(universe_id, canonical_concept_key)
      )
      OR public.has_universe_role(universe_id, ARRAY['owner', 'administrator'])
    )
  );

-- Direct client writes disabled; all inserts/moderation go through validated RPCs.
GRANT SELECT ON public.amalgamation_comments TO authenticated;

-- ----------------------------------------------------------------------------
-- B05: Table 24 — proposed_names (The Significance of a Name)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proposed_names (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  canonical_concept_key text NOT NULL,
  proposer_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  proposed_name text NOT NULL,
  normalized_name text NOT NULL,
  rationale text,
  status text NOT NULL DEFAULT 'proposed',
  moderation_status text NOT NULL DEFAULT 'visible',
  decided_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at timestamptz,
  quarantined_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  quarantined_at timestamptz,
  quarantine_reason text,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT proposed_names_length CHECK (char_length(trim(proposed_name)) BETWEEN 2 AND 80),
  CONSTRAINT proposed_names_rationale_length CHECK (rationale IS NULL OR char_length(rationale) <= 280),
  CONSTRAINT proposed_names_status_check CHECK (status IN ('proposed', 'accepted', 'rejected', 'withdrawn')),
  CONSTRAINT proposed_names_moderation_check CHECK (moderation_status IN ('visible', 'quarantined'))
);

CREATE INDEX IF NOT EXISTS idx_proposed_names_universe_amalg
  ON public.proposed_names (universe_id, amalgamation_id, server_recorded_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_proposed_names_one_accepted
  ON public.proposed_names (universe_id, amalgamation_id)
  WHERE status = 'accepted';
CREATE UNIQUE INDEX IF NOT EXISTS uq_proposed_names_active_user_dup
  ON public.proposed_names (universe_id, amalgamation_id, proposer_user_id, normalized_name)
  WHERE status = 'proposed';

ALTER TABLE public.proposed_names ENABLE ROW LEVEL SECURITY;

-- Blind-until-evaluated non-anchoring policy:
-- Participants always see their OWN proposals immediately (allowing independent
-- naming before seeing others), and see peer visible proposals ONLY after
-- independently evaluating the configuration. Admins can inspect for stewardship.
DROP POLICY IF EXISTS proposed_names_select_policy ON public.proposed_names;
CREATE POLICY proposed_names_select_policy
  ON public.proposed_names FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      proposer_user_id = auth.uid()
      OR (
        moderation_status = 'visible'
        AND public.has_user_evaluated_canonical(universe_id, canonical_concept_key)
      )
      OR public.has_universe_role(universe_id, ARRAY['owner', 'administrator'])
    )
  );

GRANT SELECT ON public.proposed_names TO authenticated;

-- ----------------------------------------------------------------------------
-- B06: Table 25 — universe_governance_configs (Configurable Review Criteria)
-- ----------------------------------------------------------------------------
-- Stores configurable review-readiness criteria per universe so no unratified
-- global recognition thresholds are hardcoded.
CREATE TABLE IF NOT EXISTS public.universe_governance_configs (
  universe_id uuid PRIMARY KEY REFERENCES public.universes(id) ON DELETE CASCADE,
  min_distinct_participants integer NOT NULL DEFAULT 2,
  min_potential_recognizers integer NOT NULL DEFAULT 2,
  min_potential_ratio numeric(4, 3) NOT NULL DEFAULT 0.600,
  require_explicit_admin_approval boolean NOT NULL DEFAULT true,
  policy_label text NOT NULL DEFAULT 'Provisional Review-Ready Gate (Explicit Approval Required)',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gov_min_participants_positive CHECK (min_distinct_participants >= 1 AND min_distinct_participants <= 10000),
  CONSTRAINT gov_min_recognizers_positive CHECK (min_potential_recognizers >= 1 AND min_potential_recognizers <= 10000),
  CONSTRAINT gov_min_ratio_range CHECK (min_potential_ratio > 0 AND min_potential_ratio <= 1.000)
);

ALTER TABLE public.universe_governance_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS universe_gov_select_member ON public.universe_governance_configs;
CREATE POLICY universe_gov_select_member
  ON public.universe_governance_configs FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

GRANT SELECT ON public.universe_governance_configs TO authenticated;

-- ----------------------------------------------------------------------------
-- B07: Table 26 — conceptual_births (Transactional, Idempotent Concept Birth)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conceptual_births (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE RESTRICT,
  amalgamation_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE RESTRICT,
  canonical_concept_key text NOT NULL,
  born_concept_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE RESTRICT,
  accepted_name_id uuid REFERENCES public.proposed_names(id) ON DELETE SET NULL,
  accepted_name text NOT NULL,
  definition text NOT NULL,
  discipline_id text NOT NULL REFERENCES public.disciplines(id) ON DELETE RESTRICT,
  pioneer_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  distinct_recognizers_count integer NOT NULL DEFAULT 0,
  distinct_participants_count integer NOT NULL DEFAULT 0,
  governance_decision_note text NOT NULL DEFAULT '',
  approved_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provenance_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  birth_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conceptual_births_unique_amalg UNIQUE (universe_id, amalgamation_id),
  CONSTRAINT conceptual_births_unique_concept UNIQUE (born_concept_id),
  CONSTRAINT conceptual_births_name_length CHECK (char_length(trim(accepted_name)) BETWEEN 2 AND 80),
  CONSTRAINT conceptual_births_def_length CHECK (char_length(trim(definition)) BETWEEN 10 AND 1200)
);

CREATE INDEX IF NOT EXISTS idx_conceptual_births_universe
  ON public.conceptual_births (universe_id, birth_recorded_at DESC);

ALTER TABLE public.conceptual_births ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conceptual_births_select_member ON public.conceptual_births;
CREATE POLICY conceptual_births_select_member
  ON public.conceptual_births FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

GRANT SELECT ON public.conceptual_births TO authenticated;

-- ----------------------------------------------------------------------------
-- B08: Tables 27 & 28 — content_reports & moderation_audit_log
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'open',
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_reports_target_type_check CHECK (target_type IN ('comment', 'proposed_name')),
  CONSTRAINT content_reports_reason_check CHECK (
    reason IN ('harassment', 'spam', 'vulgarity_abuse', 'off_topic_disruption', 'other')
  ),
  CONSTRAINT content_reports_status_check CHECK (status IN ('open', 'reviewed', 'dismissed')),
  CONSTRAINT content_reports_details_length CHECK (details IS NULL OR char_length(details) <= 500),
  CONSTRAINT content_reports_unique_user UNIQUE (target_type, target_id, reporter_user_id, reason)
);

CREATE INDEX IF NOT EXISTS idx_content_reports_universe_open
  ON public.content_reports (universe_id, status, server_recorded_at DESC);

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS content_reports_select_self_or_admin ON public.content_reports;
CREATE POLICY content_reports_select_self_or_admin
  ON public.content_reports FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      reporter_user_id = auth.uid()
      OR public.has_universe_role(universe_id, ARRAY['owner', 'administrator'])
    )
  );

GRANT SELECT ON public.content_reports TO authenticated;

CREATE TABLE IF NOT EXISTS public.moderation_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT moderation_audit_action_check CHECK (
    action IN ('quarantine', 'restore', 'approve_birth', 'update_governance', 'reject_name')
  ),
  CONSTRAINT moderation_audit_target_type_check CHECK (
    target_type IN ('comment', 'proposed_name', 'amalgamation', 'governance')
  ),
  CONSTRAINT moderation_audit_reason_length CHECK (char_length(reason) <= 500)
);

CREATE INDEX IF NOT EXISTS idx_moderation_audit_universe
  ON public.moderation_audit_log (universe_id, server_recorded_at DESC);

ALTER TABLE public.moderation_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS moderation_audit_select_admin ON public.moderation_audit_log;
CREATE POLICY moderation_audit_select_admin
  ON public.moderation_audit_log FOR SELECT
  TO authenticated
  USING (public.has_universe_role(universe_id, ARRAY['owner', 'administrator']));

GRANT SELECT ON public.moderation_audit_log TO authenticated;

-- ----------------------------------------------------------------------------
-- Upgrade RPC: record_shared_encounter (Concurrency-Safe Persistent Identity)
-- ----------------------------------------------------------------------------
-- Uses a deterministic transaction advisory lock on (universe_id, canonical_key)
-- so concurrent first encounters by two participants strictly converge on ONE
-- universe-specific amalgamation_id and ONE root amalgamation_version_id.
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
  v_encounter_id uuid;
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

  -- Serialize first-encounter creation per (universe_id, canonical_concept_key)
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_universe_id::text || '::amalg::' || v_canonical, 0)
  );

  -- Resolve stable keys to concept IDs (system seed concepts or universe-scoped concepts, including born concepts!)
  SELECT array_agg(c.id ORDER BY c.stable_key)
  INTO v_concept_ids
  FROM public.concepts c
  WHERE lower(c.stable_key) = ANY (string_to_array(v_canonical, '::'))
    AND (c.universe_id IS NULL OR c.universe_id = p_universe_id);

  IF v_concept_ids IS NULL OR array_length(v_concept_ids, 1) <> array_length(string_to_array(v_canonical, '::'), 1) THEN
    RAISE EXCEPTION 'One or more concepts were not found in this universe or seed bank';
  END IF;

  -- Refresh/session deduplication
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
        'encounter_event_id', v_existing_visit.id,
        'canonical_concept_key', v_canonical,
        'reused_existing', true,
        'is_revisit', v_existing_visit.is_revisit,
        'user_revisit_count', v_user_revisit_count,
        'deduplicated_refresh', true
      );
    END IF;
  END IF;

  -- Resolve stable persistent universe amalgamation identity
  SELECT v.amalgamation_id, v.id
  INTO v_amalg_id, v_version_id
  FROM public.amalgamation_versions v
  WHERE v.universe_id = p_universe_id
    AND v.canonical_concept_key = v_canonical
  ORDER BY v.is_imported ASC, v.server_recorded_at ASC
  LIMIT 1;

  IF v_version_id IS NOT NULL THEN
    v_reused := true;
  ELSE
    SELECT a.id INTO v_amalg_id
    FROM public.amalgamations a
    WHERE a.universe_id = p_universe_id
      AND a.root_canonical_key = v_canonical
    ORDER BY a.is_imported ASC, a.server_recorded_at ASC
    LIMIT 1;

    IF v_amalg_id IS NULL THEN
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
    END IF;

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
      COALESCE(
        (SELECT MAX(version_number) + 1 FROM public.amalgamation_versions WHERE amalgamation_id = v_amalg_id),
        1
      ),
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
      VALUES (p_universe_id, v_version_id, v_cid, v_cvid, v_idx)
      ON CONFLICT (amalgamation_version_id, concept_id) DO NOTHING;
      v_idx := v_idx + 1;
    END LOOP;
  END IF;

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
  )
  RETURNING id INTO v_encounter_id;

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
    'encounter_event_id', v_encounter_id,
    'canonical_concept_key', v_canonical,
    'reused_existing', v_reused,
    'is_revisit', v_is_revisit,
    'user_revisit_count', v_user_revisit_count,
    'deduplicated_refresh', false
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- Upgrade RPC: submit_shared_evaluation (Independent Convergence Detection)
-- ----------------------------------------------------------------------------
-- Preserves full backwards compatibility while emitting meaningful
-- 'recognition_recorded' and 'convergence_reached' events without revealing
-- evaluation verdicts to members who have not yet evaluated, and ensuring
-- repeated votes by the same participant NEVER artificially trigger convergence.
CREATE OR REPLACE FUNCTION public.submit_shared_evaluation(
  p_universe_id uuid,
  p_amalgamation_version_id uuid,
  p_assessment text,
  p_next_direction text DEFAULT NULL,
  p_confidence integer DEFAULT NULL,
  p_rationale text DEFAULT NULL,
  p_claim_pioneer boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ver public.amalgamation_versions;
  v_next_rev integer;
  v_eval public.evaluations;
  v_pioneer_id uuid;
  v_pioneer_recorded boolean := false;
  v_existing_pioneer_uid uuid;
  v_clean_rationale text := NULLIF(left(trim(COALESCE(p_rationale, '')), 280), '');
  v_prev_distinct_recognizers integer := 0;
  v_new_distinct_recognizers integer := 0;
  v_convergence_reached boolean := false;
  v_event_type text := 'evaluation_recorded';
  v_event_summary text := 'Recorded an independent evaluation on a shared configuration';
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  SELECT * INTO v_ver
  FROM public.amalgamation_versions
  WHERE id = p_amalgamation_version_id AND universe_id = p_universe_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Configuration version not found in this universe';
  END IF;

  -- Serialize convergence calculation per (universe_id, canonical_concept_key)
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_universe_id::text || '::eval::' || v_ver.canonical_concept_key, 0)
  );

  -- Count distinct participants whose LATEST evaluation is 'potentially_novel_meaningful' BEFORE this write
  WITH latest_per_user AS (
    SELECT DISTINCT ON (e.user_id)
      e.user_id,
      e.assessment
    FROM public.evaluations e
    WHERE e.universe_id = p_universe_id
      AND e.canonical_concept_key = v_ver.canonical_concept_key
    ORDER BY e.user_id, e.server_recorded_at DESC, e.revision_number DESC
  )
  SELECT COUNT(*)::integer
  INTO v_prev_distinct_recognizers
  FROM latest_per_user
  WHERE assessment = 'potentially_novel_meaningful';

  SELECT COALESCE(MAX(revision_number), 0) + 1
  INTO v_next_rev
  FROM public.evaluations
  WHERE amalgamation_version_id = v_ver.id AND user_id = v_uid;

  INSERT INTO public.evaluations (
    universe_id,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    user_id,
    revision_number,
    assessment,
    next_direction,
    confidence,
    rationale
  )
  VALUES (
    p_universe_id,
    v_ver.amalgamation_id,
    v_ver.id,
    v_ver.canonical_concept_key,
    v_uid,
    v_next_rev,
    p_assessment,
    p_next_direction,
    p_confidence,
    v_clean_rationale
  )
  RETURNING * INTO v_eval;

  -- Check if a verified universe-first pioneer already exists
  SELECT proposer_user_id INTO v_existing_pioneer_uid
  FROM public.pioneer_proposals
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = v_ver.canonical_concept_key
    AND is_verified_universe_first = true
  LIMIT 1;

  IF p_claim_pioneer = true AND p_assessment = 'potentially_novel_meaningful' THEN
    INSERT INTO public.pioneer_proposals (
      universe_id,
      amalgamation_id,
      amalgamation_version_id,
      canonical_concept_key,
      proposer_user_id,
      evaluation_id,
      is_verified_universe_first,
      rationale
    )
    VALUES (
      p_universe_id,
      v_ver.amalgamation_id,
      v_ver.id,
      v_ver.canonical_concept_key,
      v_uid,
      v_eval.id,
      true,
      v_clean_rationale
    )
    ON CONFLICT (universe_id, canonical_concept_key)
      WHERE is_verified_universe_first = true
    DO NOTHING
    RETURNING id INTO v_pioneer_id;

    v_pioneer_recorded := v_pioneer_id IS NOT NULL;
  END IF;

  -- Recompute distinct recognizing participants AFTER this write
  WITH latest_per_user AS (
    SELECT DISTINCT ON (e.user_id)
      e.user_id,
      e.assessment
    FROM public.evaluations e
    WHERE e.universe_id = p_universe_id
      AND e.canonical_concept_key = v_ver.canonical_concept_key
    ORDER BY e.user_id, e.server_recorded_at DESC, e.revision_number DESC
  )
  SELECT COUNT(*)::integer
  INTO v_new_distinct_recognizers
  FROM latest_per_user
  WHERE assessment = 'potentially_novel_meaningful';

  -- Determine meaningful event class (NEVER triggered by same participant re-voting!)
  IF p_assessment = 'potentially_novel_meaningful' AND v_new_distinct_recognizers > v_prev_distinct_recognizers THEN
    IF v_new_distinct_recognizers >= 2 THEN
      v_convergence_reached := true;
      v_event_type := 'convergence_reached';
      v_event_summary := 'Independent convergence emerged on a shared configuration';
    ELSE
      v_event_type := 'recognition_recorded';
      v_event_summary := CASE
        WHEN v_pioneer_recorded THEN 'Recorded an independent recognition and pioneer proposal'
        ELSE 'Independent recognition recorded on a shared configuration'
      END;
    END IF;
  ELSIF v_pioneer_recorded THEN
    v_event_type := 'pioneer_proposal_recorded';
    v_event_summary := 'Recorded an explicit pioneer proposal on a configuration';
  ELSE
    v_event_type := 'evaluation_recorded';
    v_event_summary := 'Recorded an independent evaluation on a shared configuration';
  END IF;

  -- Emit activity event without leaking verdicts to non-evaluators
  INSERT INTO public.activity_events (
    universe_id,
    actor_user_id,
    target_user_id,
    event_type,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    summary,
    metadata
  )
  VALUES (
    p_universe_id,
    v_uid,
    CASE
      WHEN v_existing_pioneer_uid IS NOT NULL AND v_existing_pioneer_uid <> v_uid
        THEN v_existing_pioneer_uid
      WHEN v_ver.created_by <> v_uid
        THEN v_ver.created_by
      ELSE NULL
    END,
    v_event_type,
    v_ver.amalgamation_id,
    v_ver.id,
    v_ver.canonical_concept_key,
    v_event_summary,
    jsonb_build_object(
      'revision_number', v_next_rev,
      'sound_cue', CASE
        WHEN v_event_type = 'convergence_reached' THEN 'convergence'
        WHEN v_event_type IN ('recognition_recorded', 'pioneer_proposal_recorded') THEN 'recognition'
        ELSE 'silent'
      END,
      'distinct_recognizers_reached', CASE WHEN v_convergence_reached THEN v_new_distinct_recognizers ELSE NULL END
    )
  );

  RETURN jsonb_build_object(
    'evaluation_id', v_eval.id,
    'revision_number', v_eval.revision_number,
    'pioneer_recorded', v_pioneer_recorded,
    'convergence_reached', v_convergence_reached,
    'distinct_recognizers', v_new_distinct_recognizers,
    'server_recorded_at', v_eval.server_recorded_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B01: Resolve Deep Link by Universe + Amalgamation ID (Cross-Universe Safe)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_shared_amalgamation_by_id(
  p_universe_id uuid,
  p_amalgamation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amalg public.amalgamations;
  v_ver public.amalgamation_versions;
  v_constituents jsonb;
  v_has_eval boolean := false;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  SELECT * INTO v_amalg
  FROM public.amalgamations a
  WHERE a.id = p_amalgamation_id
    AND a.universe_id = p_universe_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amalgamation not found in this universe';
  END IF;

  SELECT * INTO v_ver
  FROM public.amalgamation_versions v
  WHERE v.amalgamation_id = v_amalg.id
    AND v.universe_id = p_universe_id
  ORDER BY v.version_number DESC
  LIMIT 1;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'concept_id', c.id,
        'stable_key', c.stable_key,
        'discipline_id', c.discipline_id,
        'universe_id', c.universe_id,
        'is_user_proposed', c.is_user_proposed,
        'name', COALESCE(cv.name, c.stable_key),
        'subtopic', COALESCE(cv.subtopic, ''),
        'definition', COALESCE(cv.definition, ''),
        'difficulty', COALESCE(cv.difficulty, 'intermediate'),
        'role', ac.role,
        'position_index', ac.position_index
      ) ORDER BY ac.position_index ASC
    ),
    '[]'::jsonb
  )
  INTO v_constituents
  FROM public.amalgamation_constituents ac
  JOIN public.concepts c ON c.id = ac.concept_id
  LEFT JOIN LATERAL (
    SELECT name, subtopic, definition, difficulty
    FROM public.concept_versions
    WHERE concept_id = c.id
    ORDER BY version_number DESC
    LIMIT 1
  ) cv ON true
  WHERE ac.amalgamation_version_id = v_ver.id;

  v_has_eval := public.has_user_evaluated_canonical(p_universe_id, v_ver.canonical_concept_key);

  RETURN jsonb_build_object(
    'amalgamation_id', v_amalg.id,
    'universe_id', v_amalg.universe_id,
    'root_canonical_key', v_amalg.root_canonical_key,
    'version_id', v_ver.id,
    'version_number', v_ver.version_number,
    'canonical_concept_key', v_ver.canonical_concept_key,
    'mode', v_amalg.mode,
    'focus_discipline_id', v_amalg.focus_discipline_id,
    'server_recorded_at', v_amalg.server_recorded_at,
    'has_evaluated', v_has_eval,
    'constituents', v_constituents
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B02/B03: Incremental Cursor-Based Intellectual Heartbeat Retrieval
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_universe_activity_since(
  p_universe_id uuid,
  p_since_ts timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_events jsonb;
  v_unread_count integer := 0;
  v_latest_ts timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  -- Fetch meaningful intellectual events (excluding routine encounter_created spam).
  -- Strict epistemic independence: whenever the caller has NOT independently evaluated
  -- the target configuration (and is not the actor), outcome-revealing and evaluative
  -- events are announced ONLY at the general universe level with target identifiers
  -- (amalgamation_id, amalgamation_version_id, canonical_concept_key) and actor/target
  -- user IDs masked to NULL, while preserving the three original acoustic signatures
  -- (recognition, convergence, birth).
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'universe_id', sub.universe_id,
        'actor_user_id', sub.actor_user_id,
        'actor_display_name', sub.actor_display_name,
        'target_user_id', sub.target_user_id,
        'event_type', sub.event_type,
        'amalgamation_id', sub.amalgamation_id,
        'amalgamation_version_id', sub.amalgamation_version_id,
        'canonical_concept_key', sub.canonical_concept_key,
        'summary', sub.safe_summary,
        'sound_cue', sub.sound_cue,
        'caller_has_evaluated', sub.caller_has_evaluated,
        'target_masked', sub.target_masked,
        'is_read', sub.is_read,
        'server_recorded_at', sub.server_recorded_at
      ) ORDER BY sub.server_recorded_at DESC, sub.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_events
  FROM (
    SELECT
      raw.id,
      raw.universe_id,
      CASE WHEN raw.is_blind_masked THEN NULL ELSE raw.actor_user_id END AS actor_user_id,
      CASE WHEN raw.is_blind_masked THEN 'A universe explorer' ELSE raw.actor_display_name END AS actor_display_name,
      CASE WHEN raw.is_blind_masked THEN NULL ELSE raw.target_user_id END AS target_user_id,
      raw.event_type,
      CASE WHEN raw.is_blind_masked THEN NULL ELSE raw.amalgamation_id END AS amalgamation_id,
      CASE WHEN raw.is_blind_masked THEN NULL ELSE raw.amalgamation_version_id END AS amalgamation_version_id,
      CASE WHEN raw.is_blind_masked THEN NULL ELSE raw.canonical_concept_key END AS canonical_concept_key,
      CASE
        -- Conceptual birth is an admitted universe entity (announced cleanly with its birth chime)
        WHEN raw.event_type = 'conceptual_birth' THEN raw.summary
        -- Protect epistemic independence: announce universe-level signal with zero target/verdict correlation
        WHEN raw.is_blind_masked THEN CASE raw.event_type
          WHEN 'convergence_reached' THEN 'Independent convergence emerged somewhere in this universe'
          WHEN 'recognition_recorded' THEN 'An independent recognition was recorded somewhere in this universe'
          WHEN 'pioneer_proposal_recorded' THEN 'A pioneer recognition was recorded somewhere in this universe'
          WHEN 'name_proposed' THEN 'A conceptual name was proposed somewhere in this universe'
          WHEN 'comment_posted' THEN 'New intellectual dialogue was recorded somewhere in this universe'
          WHEN 'evidence_submitted' THEN 'Existence evidence was contributed somewhere in this universe'
          WHEN 'evidence_reported' THEN 'An evidence quality report was recorded in this universe'
          ELSE 'Shared inquiry activity was recorded somewhere in this universe'
        END
        ELSE raw.summary
      END AS safe_summary,
      CASE
        WHEN raw.event_type = 'conceptual_birth' THEN 'birth'
        WHEN raw.event_type = 'convergence_reached' THEN 'convergence'
        WHEN raw.event_type IN ('recognition_recorded', 'pioneer_proposal_recorded') THEN 'recognition'
        ELSE 'silent'
      END AS sound_cue,
      raw.caller_has_evaluated,
      raw.is_blind_masked AS target_masked,
      raw.is_read,
      raw.server_recorded_at
    FROM (
      SELECT
        ae.id,
        ae.universe_id,
        ae.actor_user_id,
        COALESCE(p.display_name, 'Explorer') AS actor_display_name,
        ae.target_user_id,
        ae.event_type,
        ae.amalgamation_id,
        ae.amalgamation_version_id,
        ae.canonical_concept_key,
        ae.summary,
        CASE
          WHEN ae.canonical_concept_key IS NULL THEN true
          ELSE public.has_user_evaluated_canonical(p_universe_id, ae.canonical_concept_key)
        END AS caller_has_evaluated,
        (
          ae.actor_user_id <> v_uid
          AND ae.canonical_concept_key IS NOT NULL
          AND ae.event_type IN (
            'evaluation_recorded',
            'recognition_recorded',
            'convergence_reached',
            'pioneer_proposal_recorded',
            'name_proposed',
            'comment_posted',
            'evidence_submitted',
            'evidence_reported'
          )
          AND NOT public.has_user_evaluated_canonical(p_universe_id, ae.canonical_concept_key)
        ) AS is_blind_masked,
        EXISTS (
          SELECT 1 FROM public.notification_read_states nrs
          WHERE nrs.activity_event_id = ae.id AND nrs.user_id = v_uid
        ) AS is_read,
        ae.server_recorded_at
      FROM public.activity_events ae
      LEFT JOIN public.profiles p ON p.id = ae.actor_user_id
      WHERE ae.universe_id = p_universe_id
        AND ae.event_type <> 'encounter_created'
        AND (p_since_ts IS NULL OR ae.server_recorded_at > p_since_ts)
      ORDER BY ae.server_recorded_at DESC, ae.id DESC
      LIMIT v_limit
    ) raw
  ) sub;

  SELECT COUNT(*)::integer
  INTO v_unread_count
  FROM public.activity_events ae
  WHERE ae.universe_id = p_universe_id
    AND ae.event_type <> 'encounter_created'
    AND ae.actor_user_id <> v_uid
    AND NOT EXISTS (
      SELECT 1 FROM public.notification_read_states nrs
      WHERE nrs.activity_event_id = ae.id AND nrs.user_id = v_uid
    );

  SELECT MAX(ae.server_recorded_at)
  INTO v_latest_ts
  FROM public.activity_events ae
  WHERE ae.universe_id = p_universe_id
    AND ae.event_type <> 'encounter_created';

  RETURN jsonb_build_object(
    'universe_id', p_universe_id,
    'events', v_events,
    'unread_count', v_unread_count,
    'latest_server_ts', v_latest_ts
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B04: Post Persistent Comment (Evaluated Members Only + Rate Limit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.post_amalgamation_comment(
  p_universe_id uuid,
  p_amalgamation_id uuid,
  p_body text,
  p_amalgamation_version_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amalg public.amalgamations;
  v_clean_body text := trim(COALESCE(p_body, ''));
  v_recent_count integer := 0;
  v_comment public.amalgamation_comments;
  v_author_name text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  SELECT * INTO v_amalg
  FROM public.amalgamations a
  WHERE a.id = p_amalgamation_id AND a.universe_id = p_universe_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amalgamation not found in this universe';
  END IF;

  -- Enforce epistemic independence: must independently evaluate before joining dialogue
  IF NOT public.has_user_evaluated_canonical(p_universe_id, v_amalg.root_canonical_key) THEN
    RAISE EXCEPTION 'Submit an independent evaluation before contributing to dialogue on this configuration';
  END IF;

  IF char_length(v_clean_body) < 1 OR char_length(v_clean_body) > 2000 THEN
    RAISE EXCEPTION 'Comment must be between 1 and 2000 characters';
  END IF;

  -- Rate limit: max 15 comments per 10 minutes per user per universe
  SELECT COUNT(*)::integer
  INTO v_recent_count
  FROM public.amalgamation_comments c
  WHERE c.universe_id = p_universe_id
    AND c.author_user_id = v_uid
    AND c.server_recorded_at > now() - interval '10 minutes';

  IF v_recent_count >= 15 THEN
    RAISE EXCEPTION 'Comment rate limit reached; please pause briefly before posting again';
  END IF;

  INSERT INTO public.amalgamation_comments (
    universe_id,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    author_user_id,
    body
  )
  VALUES (
    p_universe_id,
    v_amalg.id,
    p_amalgamation_version_id,
    v_amalg.root_canonical_key,
    v_uid,
    v_clean_body
  )
  RETURNING * INTO v_comment;

  SELECT display_name INTO v_author_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.activity_events (
    universe_id,
    actor_user_id,
    target_user_id,
    event_type,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    summary,
    metadata
  )
  VALUES (
    p_universe_id,
    v_uid,
    CASE WHEN v_amalg.created_by <> v_uid THEN v_amalg.created_by ELSE NULL END,
    'comment_posted',
    v_amalg.id,
    p_amalgamation_version_id,
    v_amalg.root_canonical_key,
    'Added a note to the intellectual dialogue',
    jsonb_build_object('comment_id', v_comment.id)
  );

  RETURN jsonb_build_object(
    'id', v_comment.id,
    'amalgamation_id', v_comment.amalgamation_id,
    'author_user_id', v_comment.author_user_id,
    'author_display_name', COALESCE(v_author_name, 'Explorer'),
    'body', v_comment.body,
    'moderation_status', v_comment.moderation_status,
    'server_recorded_at', v_comment.server_recorded_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B05: Propose & Withdraw Conceptual Names (Independent, Never Auto-Accepted)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.propose_amalgamation_name(
  p_universe_id uuid,
  p_amalgamation_id uuid,
  p_proposed_name text,
  p_rationale text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amalg public.amalgamations;
  v_clean_name text := regexp_replace(trim(COALESCE(p_proposed_name, '')), '\s+', ' ', 'g');
  v_norm_name text := lower(v_clean_name);
  v_clean_rationale text := NULLIF(left(trim(COALESCE(p_rationale, '')), 280), '');
  v_recent_count integer := 0;
  v_row public.proposed_names;
  v_author_name text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  SELECT * INTO v_amalg
  FROM public.amalgamations a
  WHERE a.id = p_amalgamation_id AND a.universe_id = p_universe_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amalgamation not found in this universe';
  END IF;

  IF char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 80 THEN
    RAISE EXCEPTION 'Proposed name must be between 2 and 80 characters';
  END IF;

  -- Rate limit: max 10 name proposals per 10 minutes per user per universe
  SELECT COUNT(*)::integer
  INTO v_recent_count
  FROM public.proposed_names pn
  WHERE pn.universe_id = p_universe_id
    AND pn.proposer_user_id = v_uid
    AND pn.server_recorded_at > now() - interval '10 minutes';

  IF v_recent_count >= 10 THEN
    RAISE EXCEPTION 'Name proposal rate limit reached; please pause briefly';
  END IF;

  INSERT INTO public.proposed_names (
    universe_id,
    amalgamation_id,
    canonical_concept_key,
    proposer_user_id,
    proposed_name,
    normalized_name,
    rationale,
    status
  )
  VALUES (
    p_universe_id,
    v_amalg.id,
    v_amalg.root_canonical_key,
    v_uid,
    v_clean_name,
    v_norm_name,
    v_clean_rationale,
    'proposed'
  )
  RETURNING * INTO v_row;

  SELECT display_name INTO v_author_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.activity_events (
    universe_id,
    actor_user_id,
    target_user_id,
    event_type,
    amalgamation_id,
    canonical_concept_key,
    summary,
    metadata
  )
  VALUES (
    p_universe_id,
    v_uid,
    CASE WHEN v_amalg.created_by <> v_uid THEN v_amalg.created_by ELSE NULL END,
    'name_proposed',
    v_amalg.id,
    v_amalg.root_canonical_key,
    'Proposed a conceptual identity name for a configuration',
    jsonb_build_object('proposed_name_id', v_row.id)
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'amalgamation_id', v_row.amalgamation_id,
    'proposer_user_id', v_row.proposer_user_id,
    'proposer_display_name', COALESCE(v_author_name, 'Explorer'),
    'proposed_name', v_row.proposed_name,
    'rationale', v_row.rationale,
    'status', v_row.status,
    'moderation_status', v_row.moderation_status,
    'server_recorded_at', v_row.server_recorded_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_proposed_name(
  p_universe_id uuid,
  p_proposed_name_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.proposed_names;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  UPDATE public.proposed_names
  SET status = 'withdrawn',
      decided_by = v_uid,
      decided_at = now()
  WHERE id = p_proposed_name_id
    AND universe_id = p_universe_id
    AND proposer_user_id = v_uid
    AND status = 'proposed'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending proposed name not found or not owned by caller';
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status,
    'decided_at', v_row.decided_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B06: Full Amalgamation Buzz Detail (Convergence + Names + Comments + Birth)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_amalgamation_buzz_detail(
  p_universe_id uuid,
  p_amalgamation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amalg public.amalgamations;
  v_has_eval boolean := false;
  v_is_admin boolean := false;
  v_raw_encounters integer := 0;
  v_distinct_participants integer := 0;
  v_initial_evals integer := 0;
  v_position_changes integer := 0;
  v_distinct_recognizers integer := 0;
  v_blind_initial_recognizers integer := 0;
  v_gov_min_part integer := 2;
  v_gov_min_recog integer := 2;
  v_gov_min_ratio numeric := 0.600;
  v_gov_require_approval boolean := true;
  v_gov_policy_label text := 'Provisional Review-Ready Gate (Explicit Approval Required)';
  v_gov_row public.universe_governance_configs;
  v_review_ready boolean := false;
  v_my_proposed_names jsonb := '[]'::jsonb;
  v_all_proposed_names jsonb := '[]'::jsonb;
  v_comments jsonb := '[]'::jsonb;
  v_birth jsonb := NULL;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  SELECT * INTO v_amalg
  FROM public.amalgamations a
  WHERE a.id = p_amalgamation_id AND a.universe_id = p_universe_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amalgamation not found in this universe';
  END IF;

  v_has_eval := public.has_user_evaluated_canonical(p_universe_id, v_amalg.root_canonical_key);
  v_is_admin := public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']);

  SELECT COUNT(*)::integer
  INTO v_raw_encounters
  FROM public.encounter_events ee
  WHERE ee.universe_id = p_universe_id
    AND ee.canonical_concept_key = v_amalg.root_canonical_key;

  SELECT COUNT(DISTINCT e.user_id)::integer
  INTO v_distinct_participants
  FROM public.evaluations e
  WHERE e.universe_id = p_universe_id
    AND e.canonical_concept_key = v_amalg.root_canonical_key;

  -- Caller's own proposed names are always visible to them
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pn.id,
        'proposer_user_id', pn.proposer_user_id,
        'proposer_display_name', COALESCE(pr.display_name, 'Explorer'),
        'proposed_name', pn.proposed_name,
        'rationale', pn.rationale,
        'status', pn.status,
        'moderation_status', pn.moderation_status,
        'server_recorded_at', pn.server_recorded_at
      ) ORDER BY pn.server_recorded_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_my_proposed_names
  FROM public.proposed_names pn
  LEFT JOIN public.profiles pr ON pr.id = pn.proposer_user_id
  WHERE pn.universe_id = p_universe_id
    AND pn.amalgamation_id = v_amalg.id
    AND pn.proposer_user_id = v_uid;

  -- Strict epistemic independence: before caller evaluates, NEVER leak peer names,
  -- comments, or convergence outcome ratios!
  IF NOT v_has_eval THEN
    RETURN jsonb_build_object(
      'amalgamation_id', v_amalg.id,
      'universe_id', v_amalg.universe_id,
      'canonical_concept_key', v_amalg.root_canonical_key,
      'unlocked', false,
      'can_moderate', v_is_admin,
      'can_approve_birth', v_is_admin,
      'raw_encounters', v_raw_encounters,
      'distinct_participants', v_distinct_participants,
      'convergence', NULL,
      'my_proposed_names', v_my_proposed_names,
      'proposed_names', '[]'::jsonb,
      'comments', '[]'::jsonb,
      'birth', NULL
    );
  END IF;

  -- Load configurable governance thresholds (or provisional defaults)
  SELECT * INTO v_gov_row
  FROM public.universe_governance_configs g
  WHERE g.universe_id = p_universe_id;
  IF FOUND THEN
    v_gov_min_part := v_gov_row.min_distinct_participants;
    v_gov_min_recog := v_gov_row.min_potential_recognizers;
    v_gov_min_ratio := v_gov_row.min_potential_ratio;
    v_gov_require_approval := v_gov_row.require_explicit_admin_approval;
    v_gov_policy_label := v_gov_row.policy_label;
  END IF;

  -- Separate blind initial evaluations (revision 1) from subsequent revisions
  SELECT
    COUNT(*) FILTER (WHERE e.revision_number = 1)::integer,
    COUNT(*) FILTER (WHERE e.revision_number > 1)::integer
  INTO v_initial_evals, v_position_changes
  FROM public.evaluations e
  WHERE e.universe_id = p_universe_id
    AND e.canonical_concept_key = v_amalg.root_canonical_key;

  WITH latest_per_user AS (
    SELECT DISTINCT ON (e.user_id)
      e.user_id,
      e.assessment
    FROM public.evaluations e
    WHERE e.universe_id = p_universe_id
      AND e.canonical_concept_key = v_amalg.root_canonical_key
    ORDER BY e.user_id, e.server_recorded_at DESC, e.revision_number DESC
  )
  SELECT COUNT(*)::integer
  INTO v_distinct_recognizers
  FROM latest_per_user
  WHERE assessment = 'potentially_novel_meaningful';

  SELECT COUNT(DISTINCT e.user_id)::integer
  INTO v_blind_initial_recognizers
  FROM public.evaluations e
  WHERE e.universe_id = p_universe_id
    AND e.canonical_concept_key = v_amalg.root_canonical_key
    AND e.revision_number = 1
    AND e.assessment = 'potentially_novel_meaningful';

  v_review_ready :=
    v_distinct_participants >= v_gov_min_part
    AND v_distinct_recognizers >= v_gov_min_recog
    AND (v_distinct_recognizers::numeric / GREATEST(v_distinct_participants, 1)::numeric) >= v_gov_min_ratio;

  -- Proposed names (all visible names for members; visible + quarantined for admins)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pn.id,
        'proposer_user_id', pn.proposer_user_id,
        'proposer_display_name', COALESCE(pr.display_name, 'Explorer'),
        'proposed_name', pn.proposed_name,
        'rationale', pn.rationale,
        'status', pn.status,
        'moderation_status', pn.moderation_status,
        'quarantine_reason', CASE WHEN v_is_admin THEN pn.quarantine_reason ELSE NULL END,
        'server_recorded_at', pn.server_recorded_at,
        'report_count', (
          SELECT COUNT(*)::integer FROM public.content_reports cr
          WHERE cr.target_type = 'proposed_name' AND cr.target_id = pn.id AND cr.status = 'open'
        )
      ) ORDER BY (pn.status = 'accepted') DESC, pn.server_recorded_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_all_proposed_names
  FROM public.proposed_names pn
  LEFT JOIN public.profiles pr ON pr.id = pn.proposer_user_id
  WHERE pn.universe_id = p_universe_id
    AND pn.amalgamation_id = v_amalg.id
    AND (pn.moderation_status = 'visible' OR v_is_admin OR pn.proposer_user_id = v_uid);

  -- Persistent chronological comments
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'author_user_id', c.author_user_id,
        'author_display_name', COALESCE(pr.display_name, 'Explorer'),
        'body', c.body,
        'moderation_status', c.moderation_status,
        'quarantine_reason', CASE WHEN v_is_admin THEN c.quarantine_reason ELSE NULL END,
        'server_recorded_at', c.server_recorded_at,
        'report_count', (
          SELECT COUNT(*)::integer FROM public.content_reports cr
          WHERE cr.target_type = 'comment' AND cr.target_id = c.id AND cr.status = 'open'
        )
      ) ORDER BY c.server_recorded_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_comments
  FROM public.amalgamation_comments c
  LEFT JOIN public.profiles pr ON pr.id = c.author_user_id
  WHERE c.universe_id = p_universe_id
    AND c.amalgamation_id = v_amalg.id
    AND (c.moderation_status = 'visible' OR v_is_admin);

  -- Conceptual birth record if already admitted
  SELECT jsonb_build_object(
    'id', cb.id,
    'born_concept_id', cb.born_concept_id,
    'born_concept_stable_key', bc.stable_key,
    'accepted_name_id', cb.accepted_name_id,
    'accepted_name', cb.accepted_name,
    'definition', cb.definition,
    'discipline_id', cb.discipline_id,
    'distinct_recognizers_count', cb.distinct_recognizers_count,
    'distinct_participants_count', cb.distinct_participants_count,
    'governance_decision_note', cb.governance_decision_note,
    'approved_by', cb.approved_by,
    'approved_by_name', COALESCE(ap.display_name, 'Steward'),
    'birth_recorded_at', cb.birth_recorded_at,
    'provenance_snapshot', cb.provenance_snapshot
  )
  INTO v_birth
  FROM public.conceptual_births cb
  JOIN public.concepts bc ON bc.id = cb.born_concept_id
  LEFT JOIN public.profiles ap ON ap.id = cb.approved_by
  WHERE cb.universe_id = p_universe_id
    AND cb.amalgamation_id = v_amalg.id;

  RETURN jsonb_build_object(
    'amalgamation_id', v_amalg.id,
    'universe_id', v_amalg.universe_id,
    'canonical_concept_key', v_amalg.root_canonical_key,
    'unlocked', true,
    'can_moderate', v_is_admin,
    'can_approve_birth', v_is_admin,
    'raw_encounters', v_raw_encounters,
    'distinct_participants', v_distinct_participants,
    'convergence', jsonb_build_object(
      'raw_encounters', v_raw_encounters,
      'distinct_participants', v_distinct_participants,
      'initial_independent_evaluations', v_initial_evals,
      'subsequent_revisions', v_position_changes,
      'distinct_potential_recognizers', v_distinct_recognizers,
      'blind_initial_potential_recognizers', v_blind_initial_recognizers,
      'review_ready', v_review_ready,
      'governance_config', jsonb_build_object(
        'min_distinct_participants', v_gov_min_part,
        'min_potential_recognizers', v_gov_min_recog,
        'min_potential_ratio', v_gov_min_ratio,
        'require_explicit_admin_approval', v_gov_require_approval,
        'policy_label', v_gov_policy_label
      )
    ),
    'my_proposed_names', v_my_proposed_names,
    'proposed_names', v_all_proposed_names,
    'comments', v_comments,
    'birth', v_birth
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B07: Transactional & Idempotent Conceptual Birth Admission
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_conceptual_birth(
  p_universe_id uuid,
  p_amalgamation_id uuid,
  p_accepted_name_id uuid,
  p_definition text,
  p_discipline_id text DEFAULT 'custom',
  p_governance_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amalg public.amalgamations;
  v_ver public.amalgamation_versions;
  v_name_row public.proposed_names;
  v_existing_birth public.conceptual_births;
  v_existing_concept public.concepts;
  v_clean_def text := trim(COALESCE(p_definition, ''));
  v_clean_note text := left(trim(COALESCE(p_governance_note, '')), 500);
  v_discipline text := COALESCE(NULLIF(trim(p_discipline_id), ''), 'custom');
  v_pioneer_uid uuid;
  v_distinct_participants integer := 0;
  v_distinct_recognizers integer := 0;
  v_constituents_snapshot jsonb;
  v_naming_history_snapshot jsonb;
  v_evidence_snapshot jsonb;
  v_new_stable_key text;
  v_new_concept_id uuid;
  v_birth public.conceptual_births;
BEGIN
  IF v_uid IS NULL OR NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'Only universe owners or administrators may authorize conceptual birth';
  END IF;

  SELECT * INTO v_amalg
  FROM public.amalgamations a
  WHERE a.id = p_amalgamation_id AND a.universe_id = p_universe_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amalgamation not found in this universe';
  END IF;

  -- Serialize birth admission for this amalgamation (prevents duplicate births & duplicate events)
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_universe_id::text || '::birth::' || p_amalgamation_id::text, 0)
  );

  -- Idempotency check: if already born, return existing record WITHOUT emitting another birth event!
  SELECT * INTO v_existing_birth
  FROM public.conceptual_births cb
  WHERE cb.universe_id = p_universe_id
    AND cb.amalgamation_id = p_amalgamation_id;

  IF FOUND THEN
    SELECT * INTO v_existing_concept
    FROM public.concepts c
    WHERE c.id = v_existing_birth.born_concept_id;

    RETURN jsonb_build_object(
      'already_born', true,
      'birth_id', v_existing_birth.id,
      'born_concept_id', v_existing_birth.born_concept_id,
      'born_concept_stable_key', v_existing_concept.stable_key,
      'accepted_name', v_existing_birth.accepted_name,
      'birth_recorded_at', v_existing_birth.birth_recorded_at
    );
  END IF;

  IF char_length(v_clean_def) < 10 OR char_length(v_clean_def) > 1200 THEN
    RAISE EXCEPTION 'Conceptual birth definition must be between 10 and 1200 characters';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.disciplines WHERE id = v_discipline) THEN
    v_discipline := 'custom';
  END IF;

  SELECT * INTO v_name_row
  FROM public.proposed_names pn
  WHERE pn.id = p_accepted_name_id
    AND pn.universe_id = p_universe_id
    AND pn.amalgamation_id = p_amalgamation_id
    AND pn.moderation_status = 'visible'
    AND pn.status = 'proposed';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected proposed name is not available for acceptance on this amalgamation';
  END IF;

  SELECT * INTO v_ver
  FROM public.amalgamation_versions v
  WHERE v.amalgamation_id = v_amalg.id
    AND v.universe_id = p_universe_id
  ORDER BY v.version_number DESC
  LIMIT 1;

  -- Gather provenance metrics & snapshots
  SELECT proposer_user_id INTO v_pioneer_uid
  FROM public.pioneer_proposals
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = v_amalg.root_canonical_key
    AND is_verified_universe_first = true
  LIMIT 1;

  SELECT COUNT(DISTINCT e.user_id)::integer
  INTO v_distinct_participants
  FROM public.evaluations e
  WHERE e.universe_id = p_universe_id
    AND e.canonical_concept_key = v_amalg.root_canonical_key;

  WITH latest_per_user AS (
    SELECT DISTINCT ON (e.user_id)
      e.user_id,
      e.assessment
    FROM public.evaluations e
    WHERE e.universe_id = p_universe_id
      AND e.canonical_concept_key = v_amalg.root_canonical_key
    ORDER BY e.user_id, e.server_recorded_at DESC, e.revision_number DESC
  )
  SELECT COUNT(*)::integer
  INTO v_distinct_recognizers
  FROM latest_per_user
  WHERE assessment = 'potentially_novel_meaningful';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'concept_id', c.id,
        'stable_key', c.stable_key,
        'name', COALESCE(cv.name, c.stable_key),
        'discipline_id', c.discipline_id
      ) ORDER BY ac.position_index ASC
    ),
    '[]'::jsonb
  )
  INTO v_constituents_snapshot
  FROM public.amalgamation_constituents ac
  JOIN public.concepts c ON c.id = ac.concept_id
  LEFT JOIN LATERAL (
    SELECT name FROM public.concept_versions WHERE concept_id = c.id ORDER BY version_number DESC LIMIT 1
  ) cv ON true
  WHERE ac.amalgamation_version_id = v_ver.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pn.id,
        'proposed_name', pn.proposed_name,
        'proposer_user_id', pn.proposer_user_id,
        'status', CASE WHEN pn.id = v_name_row.id THEN 'accepted' ELSE pn.status END,
        'server_recorded_at', pn.server_recorded_at
      ) ORDER BY pn.server_recorded_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_naming_history_snapshot
  FROM public.proposed_names pn
  WHERE pn.universe_id = p_universe_id AND pn.amalgamation_id = v_amalg.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ee.id,
        'artifact_name', ee.artifact_name,
        'source_url', ee.source_url,
        'verification_status', ee.verification_status
      ) ORDER BY ee.server_recorded_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_evidence_snapshot
  FROM public.existence_evidence ee
  WHERE ee.universe_id = p_universe_id
    AND ee.canonical_concept_key = v_amalg.root_canonical_key;

  -- Accept the chosen name (keeping all other proposed names intact in naming history!)
  UPDATE public.proposed_names
  SET status = 'accepted',
      decided_by = v_uid,
      decided_at = now()
  WHERE id = v_name_row.id;

  -- Create the new reusable UNIVERSE-SCOPED concept (never promoted into global seed bank!)
  v_new_stable_key := 'born_' || left(replace(gen_random_uuid()::text, '-', ''), 12);

  INSERT INTO public.concepts (
    stable_key,
    universe_id,
    concept_bank_id,
    discipline_id,
    is_user_proposed,
    created_by
  )
  VALUES (
    v_new_stable_key,
    p_universe_id,
    NULL,
    v_discipline,
    true,
    v_uid
  )
  RETURNING id INTO v_new_concept_id;

  INSERT INTO public.concept_versions (
    concept_id,
    version_number,
    name,
    subtopic,
    definition,
    difficulty,
    created_by
  )
  VALUES (
    v_new_concept_id,
    1,
    v_name_row.proposed_name,
    'Emergent Birth',
    v_clean_def,
    'intermediate',
    v_uid
  );

  INSERT INTO public.conceptual_births (
    universe_id,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    born_concept_id,
    accepted_name_id,
    accepted_name,
    definition,
    discipline_id,
    pioneer_user_id,
    distinct_recognizers_count,
    distinct_participants_count,
    governance_decision_note,
    approved_by,
    provenance_snapshot
  )
  VALUES (
    p_universe_id,
    v_amalg.id,
    v_ver.id,
    v_amalg.root_canonical_key,
    v_new_concept_id,
    v_name_row.id,
    v_name_row.proposed_name,
    v_clean_def,
    v_discipline,
    v_pioneer_uid,
    v_distinct_recognizers,
    v_distinct_participants,
    v_clean_note,
    v_uid,
    jsonb_build_object(
      'canonical_concept_key', v_amalg.root_canonical_key,
      'constituents', v_constituents_snapshot,
      'pioneer_user_id', v_pioneer_uid,
      'distinct_participants', v_distinct_participants,
      'distinct_recognizers', v_distinct_recognizers,
      'naming_history', v_naming_history_snapshot,
      'evidence_references', v_evidence_snapshot,
      'epistemic_notice', 'Community recognition grants conceptual identity within this universe; it is not empirical proof of novelty or validity.'
    )
  )
  RETURNING * INTO v_birth;

  -- Record immutable governance audit entry
  INSERT INTO public.moderation_audit_log (
    universe_id,
    actor_user_id,
    action,
    target_type,
    target_id,
    reason,
    metadata
  )
  VALUES (
    p_universe_id,
    v_uid,
    'approve_birth',
    'amalgamation',
    v_amalg.id,
    COALESCE(NULLIF(v_clean_note, ''), 'Authorized conceptual birth within universe'),
    jsonb_build_object(
      'birth_id', v_birth.id,
      'born_concept_id', v_new_concept_id,
      'born_concept_stable_key', v_new_stable_key,
      'accepted_name', v_name_row.proposed_name
    )
  );

  -- Emit EXACTLY ONE distinctive birth event for the universe!
  INSERT INTO public.activity_events (
    universe_id,
    actor_user_id,
    target_user_id,
    event_type,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    summary,
    metadata
  )
  VALUES (
    p_universe_id,
    v_uid,
    CASE WHEN v_pioneer_uid IS NOT NULL AND v_pioneer_uid <> v_uid THEN v_pioneer_uid ELSE NULL END,
    'conceptual_birth',
    v_amalg.id,
    v_ver.id,
    v_amalg.root_canonical_key,
    'Conceptual Birth: "' || v_name_row.proposed_name || '" entered this universe as a reusable concept',
    jsonb_build_object(
      'birth_id', v_birth.id,
      'born_concept_id', v_new_concept_id,
      'born_concept_stable_key', v_new_stable_key,
      'accepted_name', v_name_row.proposed_name,
      'sound_cue', 'birth'
    )
  );

  RETURN jsonb_build_object(
    'already_born', false,
    'birth_id', v_birth.id,
    'born_concept_id', v_new_concept_id,
    'born_concept_stable_key', v_new_stable_key,
    'accepted_name', v_birth.accepted_name,
    'birth_recorded_at', v_birth.birth_recorded_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B07: List Universe-Scoped Concepts (Including Born Concepts!)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_universe_concepts(p_universe_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_items jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'stable_key', c.stable_key,
        'discipline_id', c.discipline_id,
        'name', COALESCE(cv.name, c.stable_key),
        'subtopic', COALESCE(cv.subtopic, 'Emergent Concept'),
        'definition', COALESCE(cv.definition, ''),
        'difficulty', COALESCE(cv.difficulty, 'intermediate'),
        'is_born_concept', (cb.id IS NOT NULL),
        'origin_amalgamation_id', cb.amalgamation_id,
        'origin_canonical_key', cb.canonical_concept_key,
        'birth_recorded_at', cb.birth_recorded_at,
        'created_at', c.created_at
      ) ORDER BY c.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.concepts c
  LEFT JOIN LATERAL (
    SELECT name, subtopic, definition, difficulty
    FROM public.concept_versions
    WHERE concept_id = c.id
    ORDER BY version_number DESC
    LIMIT 1
  ) cv ON true
  LEFT JOIN public.conceptual_births cb ON cb.born_concept_id = c.id
  WHERE c.universe_id = p_universe_id;

  RETURN v_items;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B08: Minimum Intellectual Stewardship (Report, Quarantine, Restore, Audit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_shared_content(
  p_universe_id uuid,
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_details text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amalg_id uuid;
  v_canonical text;
  v_clean_details text := NULLIF(left(trim(COALESCE(p_details, '')), 500), '');
  v_report public.content_reports;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  IF p_target_type = 'comment' THEN
    SELECT amalgamation_id, canonical_concept_key
    INTO v_amalg_id, v_canonical
    FROM public.amalgamation_comments
    WHERE id = p_target_id AND universe_id = p_universe_id;
  ELSIF p_target_type = 'proposed_name' THEN
    SELECT amalgamation_id, canonical_concept_key
    INTO v_amalg_id, v_canonical
    FROM public.proposed_names
    WHERE id = p_target_id AND universe_id = p_universe_id;
  ELSE
    RAISE EXCEPTION 'Invalid report target type';
  END IF;

  IF v_amalg_id IS NULL THEN
    RAISE EXCEPTION 'Target content not found in this universe';
  END IF;

  IF NOT public.has_user_evaluated_canonical(p_universe_id, v_canonical) THEN
    RAISE EXCEPTION 'Evaluate this configuration before reporting content on it';
  END IF;

  INSERT INTO public.content_reports (
    universe_id,
    target_type,
    target_id,
    amalgamation_id,
    reporter_user_id,
    reason,
    details
  )
  VALUES (
    p_universe_id,
    p_target_type,
    p_target_id,
    v_amalg_id,
    v_uid,
    p_reason,
    v_clean_details
  )
  ON CONFLICT (target_type, target_id, reporter_user_id, reason)
  DO UPDATE SET details = COALESCE(EXCLUDED.details, public.content_reports.details)
  RETURNING * INTO v_report;

  RETURN jsonb_build_object(
    'report_id', v_report.id,
    'target_type', v_report.target_type,
    'target_id', v_report.target_id,
    'reason', v_report.reason,
    'status', v_report.status,
    'server_recorded_at', v_report.server_recorded_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.moderate_shared_content(
  p_universe_id uuid,
  p_target_type text,
  p_target_id uuid,
  p_action text,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_reason text := left(trim(COALESCE(p_reason, '')), 500);
  v_next_status text;
  v_amalg_id uuid;
  v_audit_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'Only universe owners or administrators may moderate content';
  END IF;

  IF p_action = 'quarantine' THEN
    v_next_status := 'quarantined';
  ELSIF p_action = 'restore' THEN
    v_next_status := 'visible';
  ELSE
    RAISE EXCEPTION 'Unsupported moderation action (expected quarantine or restore)';
  END IF;

  IF p_target_type = 'comment' THEN
    UPDATE public.amalgamation_comments
    SET moderation_status = v_next_status,
        quarantined_by = CASE WHEN v_next_status = 'quarantined' THEN v_uid ELSE NULL END,
        quarantined_at = CASE WHEN v_next_status = 'quarantined' THEN now() ELSE NULL END,
        quarantine_reason = CASE WHEN v_next_status = 'quarantined' THEN NULLIF(v_clean_reason, '') ELSE NULL END
    WHERE id = p_target_id AND universe_id = p_universe_id
    RETURNING amalgamation_id INTO v_amalg_id;
  ELSIF p_target_type = 'proposed_name' THEN
    UPDATE public.proposed_names
    SET moderation_status = v_next_status,
        quarantined_by = CASE WHEN v_next_status = 'quarantined' THEN v_uid ELSE NULL END,
        quarantined_at = CASE WHEN v_next_status = 'quarantined' THEN now() ELSE NULL END,
        quarantine_reason = CASE WHEN v_next_status = 'quarantined' THEN NULLIF(v_clean_reason, '') ELSE NULL END
    WHERE id = p_target_id AND universe_id = p_universe_id
    RETURNING amalgamation_id INTO v_amalg_id;
  ELSE
    RAISE EXCEPTION 'Unsupported moderation target type';
  END IF;

  IF v_amalg_id IS NULL THEN
    RAISE EXCEPTION 'Target content not found in this universe';
  END IF;

  -- Mark associated open reports as reviewed
  UPDATE public.content_reports
  SET status = 'reviewed'
  WHERE universe_id = p_universe_id
    AND target_type = p_target_type
    AND target_id = p_target_id
    AND status = 'open';

  INSERT INTO public.moderation_audit_log (
    universe_id,
    actor_user_id,
    action,
    target_type,
    target_id,
    reason,
    metadata
  )
  VALUES (
    p_universe_id,
    v_uid,
    p_action,
    p_target_type,
    p_target_id,
    COALESCE(NULLIF(v_clean_reason, ''), 'Stewardship review decision'),
    jsonb_build_object('amalgamation_id', v_amalg_id, 'new_moderation_status', v_next_status)
  )
  RETURNING id INTO v_audit_id;

  RETURN jsonb_build_object(
    'audit_id', v_audit_id,
    'target_type', p_target_type,
    'target_id', p_target_id,
    'action', p_action,
    'moderation_status', v_next_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.list_moderation_audit_log(
  p_universe_id uuid,
  p_limit integer DEFAULT 40
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 40), 1), 100);
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'Only universe owners or administrators may view the stewardship audit log';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'actor_user_id', m.actor_user_id,
        'actor_display_name', COALESCE(pr.display_name, 'Steward'),
        'action', m.action,
        'target_type', m.target_type,
        'target_id', m.target_id,
        'reason', m.reason,
        'metadata', m.metadata,
        'server_recorded_at', m.server_recorded_at
      ) ORDER BY m.server_recorded_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT *
    FROM public.moderation_audit_log
    WHERE universe_id = p_universe_id
    ORDER BY server_recorded_at DESC
    LIMIT v_limit
  ) m
  LEFT JOIN public.profiles pr ON pr.id = m.actor_user_id;

  RETURN v_rows;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC B06: Update Universe Governance Criteria (Owner/Admin Only, Audited)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_universe_governance_config(
  p_universe_id uuid,
  p_min_distinct_participants integer,
  p_min_potential_recognizers integer,
  p_min_potential_ratio numeric,
  p_policy_label text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.universe_governance_configs;
BEGIN
  IF v_uid IS NULL OR NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'Only universe owners or administrators may update governance criteria';
  END IF;

  INSERT INTO public.universe_governance_configs (
    universe_id,
    min_distinct_participants,
    min_potential_recognizers,
    min_potential_ratio,
    policy_label,
    updated_by,
    updated_at
  )
  VALUES (
    p_universe_id,
    p_min_distinct_participants,
    p_min_potential_recognizers,
    p_min_potential_ratio,
    COALESCE(NULLIF(left(trim(COALESCE(p_policy_label, '')), 120), ''), 'Custom Universe Review Gate'),
    v_uid,
    now()
  )
  ON CONFLICT (universe_id) DO UPDATE
    SET min_distinct_participants = EXCLUDED.min_distinct_participants,
        min_potential_recognizers = EXCLUDED.min_potential_recognizers,
        min_potential_ratio = EXCLUDED.min_potential_ratio,
        policy_label = EXCLUDED.policy_label,
        updated_by = v_uid,
        updated_at = now()
  RETURNING * INTO v_row;

  INSERT INTO public.moderation_audit_log (
    universe_id,
    actor_user_id,
    action,
    target_type,
    target_id,
    reason,
    metadata
  )
  VALUES (
    p_universe_id,
    v_uid,
    'update_governance',
    'governance',
    p_universe_id,
    'Updated configurable review-ready governance thresholds',
    jsonb_build_object(
      'min_distinct_participants', v_row.min_distinct_participants,
      'min_potential_recognizers', v_row.min_potential_recognizers,
      'min_potential_ratio', v_row.min_potential_ratio
    )
  );

  RETURN jsonb_build_object(
    'universe_id', v_row.universe_id,
    'min_distinct_participants', v_row.min_distinct_participants,
    'min_potential_recognizers', v_row.min_potential_recognizers,
    'min_potential_ratio', v_row.min_potential_ratio,
    'policy_label', v_row.policy_label,
    'updated_at', v_row.updated_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- Explicit write revocations across authoritative M1.2 tables (defense in depth)
REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.amalgamation_comments,
  public.proposed_names,
  public.universe_governance_configs,
  public.conceptual_births,
  public.content_reports,
  public.moderation_audit_log,
  public.universe_heartbeat_pulses
FROM authenticated, anon, PUBLIC;

-- Explicit Execute Grants for All Milestone 1.2 RPCs
-- ----------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.record_shared_encounter(uuid, text[], text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_shared_evaluation(uuid, uuid, text, text, integer, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_amalgamation_by_id(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_universe_activity_since(uuid, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_amalgamation_comment(uuid, uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.propose_amalgamation_name(uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_proposed_name(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_amalgamation_buzz_detail(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_conceptual_birth(uuid, uuid, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_universe_concepts(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_shared_content(uuid, text, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_shared_content(uuid, text, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_moderation_audit_log(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_universe_governance_config(uuid, integer, integer, numeric, text) TO authenticated;
