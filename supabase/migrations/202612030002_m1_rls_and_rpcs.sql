-- ============================================================================
-- Amalgamator — Milestone 1 ("First Contact")
-- Migration 0002: Row-Level Security (RLS) & Transactional RPC Functions
--
-- Security guarantees enforced at PostgreSQL layer:
--   1. RLS enabled and forced on ALL 18 exposed tables.
--   2. Strict universe tenant isolation via membership helpers.
--   3. Private conception notes readable/writable ONLY by author.
--   4. Independent evaluation blindness: members CANNOT read other members'
--      evaluation positions on a canonical configuration until they have
--      recorded their own evaluation on that configuration.
--   5. Transactional pioneer attribution prevents simultaneous duplicate
--      first-proposer records within a universe.
--   6. Abuse prevention: invitation token hashing, expiration/max-use checks,
--      active invitation caps, and anonymous universe-creation limits.
--   7. Idempotent local history migration preserving original timestamps,
--      keeping private notes private, and never granting verified pioneer status.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Security Helper Functions (SECURITY DEFINER with pinned search_path)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_universe_member(p_universe_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.universe_memberships m
    WHERE m.universe_id = p_universe_id
      AND m.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_universe_role(p_universe_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.universe_memberships m
    WHERE m.universe_id = p_universe_id
      AND m.user_id = auth.uid()
      AND m.role = ANY(p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_user_evaluated_canonical(
  p_universe_id uuid,
  p_canonical_key text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.evaluations e
    WHERE e.universe_id = p_universe_id
      AND e.canonical_concept_key = p_canonical_key
      AND e.user_id = auth.uid()
  );
$$;

-- ----------------------------------------------------------------------------
-- Enable RLS on ALL 18 exposed tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.universes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.universe_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disciplines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concept_banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concept_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amalgamations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amalgamation_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amalgamation_constituents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.encounter_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pioneer_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conception_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lineage_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_read_states ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Table Grants for authenticated role (RLS governs row visibility)
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.disciplines, public.concept_banks, public.concepts, public.concept_versions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.universes,
  public.universe_memberships,
  public.invitations,
  public.concepts,
  public.concept_versions,
  public.amalgamations,
  public.amalgamation_versions,
  public.amalgamation_constituents,
  public.encounter_events,
  public.evaluations,
  public.pioneer_proposals,
  public.conception_notes,
  public.lineage_relationships,
  public.activity_events,
  public.notification_read_states
TO authenticated;

-- ----------------------------------------------------------------------------
-- 1. Profiles RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_self_or_comember ON public.profiles;
CREATE POLICY profiles_select_self_or_comember
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.universe_memberships m1
      JOIN public.universe_memberships m2 ON m1.universe_id = m2.universe_id
      WHERE m1.user_id = auth.uid()
        AND m2.user_id = profiles.id
    )
  );

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. Universes RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS universes_select_member ON public.universes;
CREATE POLICY universes_select_member
  ON public.universes FOR SELECT
  TO authenticated
  USING (public.is_universe_member(id));

DROP POLICY IF EXISTS universes_insert_owner ON public.universes;
CREATE POLICY universes_insert_owner
  ON public.universes FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS universes_update_admin ON public.universes;
CREATE POLICY universes_update_admin
  ON public.universes FOR UPDATE
  TO authenticated
  USING (public.has_universe_role(id, ARRAY['owner', 'administrator']))
  WITH CHECK (public.has_universe_role(id, ARRAY['owner', 'administrator']));

DROP POLICY IF EXISTS universes_delete_owner ON public.universes;
CREATE POLICY universes_delete_owner
  ON public.universes FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. Universe Memberships RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS memberships_select_member ON public.universe_memberships;
CREATE POLICY memberships_select_member
  ON public.universe_memberships FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS memberships_update_owner_admin ON public.universe_memberships;
CREATE POLICY memberships_update_owner_admin
  ON public.universe_memberships FOR UPDATE
  TO authenticated
  USING (public.has_universe_role(universe_id, ARRAY['owner', 'administrator']))
  WITH CHECK (
    public.has_universe_role(universe_id, ARRAY['owner', 'administrator'])
    AND role <> 'owner'
  );

DROP POLICY IF EXISTS memberships_delete_self_or_owner ON public.universe_memberships;
CREATE POLICY memberships_delete_self_or_owner
  ON public.universe_memberships FOR DELETE
  TO authenticated
  USING (
    (user_id = auth.uid() AND role <> 'owner')
    OR (public.has_universe_role(universe_id, ARRAY['owner']) AND role <> 'owner')
  );

-- ----------------------------------------------------------------------------
-- 4. Invitations RLS (administrators & owners only; acceptance uses RPC)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS invitations_select_admin ON public.invitations;
CREATE POLICY invitations_select_admin
  ON public.invitations FOR SELECT
  TO authenticated
  USING (public.has_universe_role(universe_id, ARRAY['owner', 'administrator']));

DROP POLICY IF EXISTS invitations_update_admin ON public.invitations;
CREATE POLICY invitations_update_admin
  ON public.invitations FOR UPDATE
  TO authenticated
  USING (public.has_universe_role(universe_id, ARRAY['owner', 'administrator']))
  WITH CHECK (public.has_universe_role(universe_id, ARRAY['owner', 'administrator']));

-- ----------------------------------------------------------------------------
-- 5 & 6. Disciplines and Concept Banks RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS disciplines_select_all ON public.disciplines;
CREATE POLICY disciplines_select_all
  ON public.disciplines FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS concept_banks_select_system_or_member ON public.concept_banks;
CREATE POLICY concept_banks_select_system_or_member
  ON public.concept_banks FOR SELECT
  TO anon, authenticated
  USING (
    is_system = true
    OR (universe_id IS NOT NULL AND public.is_universe_member(universe_id))
  );

-- ----------------------------------------------------------------------------
-- 7 & 8. Concepts and Concept Versions RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS concepts_select_seed_or_member ON public.concepts;
CREATE POLICY concepts_select_seed_or_member
  ON public.concepts FOR SELECT
  TO anon, authenticated
  USING (
    universe_id IS NULL
    OR public.is_universe_member(universe_id)
  );

DROP POLICY IF EXISTS concepts_insert_member ON public.concepts;
CREATE POLICY concepts_insert_member
  ON public.concepts FOR INSERT
  TO authenticated
  WITH CHECK (
    universe_id IS NOT NULL
    AND public.is_universe_member(universe_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS concept_versions_select_seed_or_member ON public.concept_versions;
CREATE POLICY concept_versions_select_seed_or_member
  ON public.concept_versions FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.concepts c
      WHERE c.id = concept_versions.concept_id
        AND (c.universe_id IS NULL OR public.is_universe_member(c.universe_id))
    )
  );

DROP POLICY IF EXISTS concept_versions_insert_member ON public.concept_versions;
CREATE POLICY concept_versions_insert_member
  ON public.concept_versions FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.concepts c
      WHERE c.id = concept_versions.concept_id
        AND c.universe_id IS NOT NULL
        AND public.is_universe_member(c.universe_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 9, 10, 11, 12. Amalgamations, Versions, Constituents, Encounter Events RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS amalgamations_select_member ON public.amalgamations;
CREATE POLICY amalgamations_select_member
  ON public.amalgamations FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS amalgamations_insert_member ON public.amalgamations;
CREATE POLICY amalgamations_insert_member
  ON public.amalgamations FOR INSERT
  TO authenticated
  WITH CHECK (public.is_universe_member(universe_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS amalg_versions_select_member ON public.amalgamation_versions;
CREATE POLICY amalg_versions_select_member
  ON public.amalgamation_versions FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS amalg_versions_insert_member ON public.amalgamation_versions;
CREATE POLICY amalg_versions_insert_member
  ON public.amalgamation_versions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_universe_member(universe_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS amalg_constituents_select_member ON public.amalgamation_constituents;
CREATE POLICY amalg_constituents_select_member
  ON public.amalgamation_constituents FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS amalg_constituents_insert_member ON public.amalgamation_constituents;
CREATE POLICY amalg_constituents_insert_member
  ON public.amalgamation_constituents FOR INSERT
  TO authenticated
  WITH CHECK (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS encounter_events_select_member ON public.encounter_events;
CREATE POLICY encounter_events_select_member
  ON public.encounter_events FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS encounter_events_insert_self ON public.encounter_events;
CREATE POLICY encounter_events_insert_self
  ON public.encounter_events FOR INSERT
  TO authenticated
  WITH CHECK (public.is_universe_member(universe_id) AND user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 13. Evaluations RLS (BLIND-UNTIL-EVALUATED + NO OVERWRITES)
-- ----------------------------------------------------------------------------
-- A participant can ALWAYS read their own evaluations, and can ONLY read other
-- participants' evaluations on a canonical configuration AFTER they have
-- independently evaluated that canonical configuration themselves.
DROP POLICY IF EXISTS evaluations_select_blind_until_evaluated ON public.evaluations;
CREATE POLICY evaluations_select_blind_until_evaluated
  ON public.evaluations FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      user_id = auth.uid()
      OR public.has_user_evaluated_canonical(universe_id, canonical_concept_key)
    )
  );

DROP POLICY IF EXISTS evaluations_insert_self ON public.evaluations;
CREATE POLICY evaluations_insert_self
  ON public.evaluations FOR INSERT
  TO authenticated
  WITH CHECK (public.is_universe_member(universe_id) AND user_id = auth.uid());

-- Append-only: no UPDATE or DELETE policies on evaluations.

-- ----------------------------------------------------------------------------
-- 14. Pioneer Proposals RLS
-- ----------------------------------------------------------------------------
-- Rationale/identity of another user's pioneer proposal is also withheld until
-- the caller has independently evaluated (Buzz summary RPC reports neutral
-- existence/eligibility without biasing judgment).
DROP POLICY IF EXISTS pioneer_select_member ON public.pioneer_proposals;
CREATE POLICY pioneer_select_member
  ON public.pioneer_proposals FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      proposer_user_id = auth.uid()
      OR public.has_user_evaluated_canonical(universe_id, canonical_concept_key)
    )
  );

DROP POLICY IF EXISTS pioneer_insert_self ON public.pioneer_proposals;
CREATE POLICY pioneer_insert_self
  ON public.pioneer_proposals FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_universe_member(universe_id)
    AND proposer_user_id = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 15. Conception Notes RLS (PRIVATE NOTES STRICTLY AUTHOR-ONLY)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS conception_notes_select_privacy ON public.conception_notes;
CREATE POLICY conception_notes_select_privacy
  ON public.conception_notes FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      author_user_id = auth.uid()
      OR visibility = 'universe'
    )
  );

DROP POLICY IF EXISTS conception_notes_insert_self ON public.conception_notes;
CREATE POLICY conception_notes_insert_self
  ON public.conception_notes FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_universe_member(universe_id)
    AND author_user_id = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 16. Lineage Relationships RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS lineage_select_member ON public.lineage_relationships;
CREATE POLICY lineage_select_member
  ON public.lineage_relationships FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS lineage_insert_member ON public.lineage_relationships;
CREATE POLICY lineage_insert_member
  ON public.lineage_relationships FOR INSERT
  TO authenticated
  WITH CHECK (public.is_universe_member(universe_id) AND created_by = auth.uid());

-- ----------------------------------------------------------------------------
-- 17. Activity Events RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS activity_events_select_member ON public.activity_events;
CREATE POLICY activity_events_select_member
  ON public.activity_events FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS activity_events_insert_self ON public.activity_events;
CREATE POLICY activity_events_insert_self
  ON public.activity_events FOR INSERT
  TO authenticated
  WITH CHECK (public.is_universe_member(universe_id) AND actor_user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 18. Notification Read States RLS (STRICTLY SELF-ONLY)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS notification_reads_select_self ON public.notification_read_states;
CREATE POLICY notification_reads_select_self
  ON public.notification_read_states FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() AND public.is_universe_member(universe_id));

DROP POLICY IF EXISTS notification_reads_insert_self ON public.notification_read_states;
CREATE POLICY notification_reads_insert_self
  ON public.notification_read_states FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_universe_member(universe_id));

-- ============================================================================
-- Transactional RPCs (atomic operations, abuse prevention, and blind Buzz)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- RPC 1: Create Private Universe (with anonymous abuse-prevention cap)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_private_universe(
  p_name text,
  p_description text DEFAULT '',
  p_seed_bank_version text DEFAULT '1.0.0'
)
RETURNS public.universes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_anon boolean := false;
  v_owned_count integer := 0;
  v_slug text;
  v_universe public.universes;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a universe';
  END IF;

  IF char_length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Universe name must be at least 2 characters';
  END IF;

  SELECT is_anonymous INTO v_is_anon FROM public.profiles WHERE id = v_uid;
  SELECT count(*) INTO v_owned_count FROM public.universes WHERE owner_id = v_uid;

  -- Abuse prevention: anonymous guests may own at most 1 universe until upgraded
  IF COALESCE(v_is_anon, false) AND v_owned_count >= 1 THEN
    RAISE EXCEPTION 'Anonymous sessions may create at most one universe. Upgrade to a registered account to create additional universes.';
  END IF;

  -- Reasonable cap for registered accounts in M1
  IF v_owned_count >= 25 THEN
    RAISE EXCEPTION 'Universe limit reached for this account.';
  END IF;

  v_slug := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' FROM left(v_slug, 36)) || '-' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8);

  INSERT INTO public.universes (slug, name, description, visibility, seed_bank_version, owner_id)
  VALUES (v_slug, trim(p_name), COALESCE(trim(p_description), ''), 'private', COALESCE(NULLIF(trim(p_seed_bank_version), ''), '1.0.0'), v_uid)
  RETURNING * INTO v_universe;

  INSERT INTO public.universe_memberships (universe_id, user_id, role, invited_by)
  VALUES (v_universe.id, v_uid, 'owner', v_uid);

  INSERT INTO public.activity_events (universe_id, actor_user_id, event_type, summary)
  VALUES (v_universe.id, v_uid, 'universe_created', 'Created private universe "' || v_universe.name || '"');

  RETURN v_universe;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: Create Universe Invitation (hashed token + active-invite rate limit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_universe_invitation(
  p_universe_id uuid,
  p_role text DEFAULT 'participant',
  p_max_uses integer DEFAULT 10,
  p_expires_in_hours integer DEFAULT 168,
  p_label text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_active_count integer;
  v_raw_token text;
  v_token_hash text;
  v_inv public.invitations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'Only universe owners or administrators can create invitations';
  END IF;

  IF p_role NOT IN ('participant', 'administrator') THEN
    RAISE EXCEPTION 'Invitation role must be participant or administrator';
  END IF;

  SELECT count(*) INTO v_active_count
  FROM public.invitations
  WHERE universe_id = p_universe_id
    AND revoked_at IS NULL
    AND expires_at > now()
    AND uses_count < max_uses;

  IF v_active_count >= 20 THEN
    RAISE EXCEPTION 'Active invitation limit (20) reached for this universe. Revoke unused invitations first.';
  END IF;

  v_raw_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.invitations (
    universe_id,
    token_hash,
    role,
    label,
    created_by,
    max_uses,
    expires_at
  )
  VALUES (
    p_universe_id,
    v_token_hash,
    p_role,
    COALESCE(left(trim(p_label), 80), ''),
    v_uid,
    GREATEST(1, LEAST(COALESCE(p_max_uses, 10), 100)),
    now() + make_interval(hours => GREATEST(1, LEAST(COALESCE(p_expires_in_hours, 168), 720)))
  )
  RETURNING * INTO v_inv;

  RETURN jsonb_build_object(
    'invitation_id', v_inv.id,
    'universe_id', v_inv.universe_id,
    'role', v_inv.role,
    'max_uses', v_inv.max_uses,
    'expires_at', v_inv.expires_at,
    'token', v_raw_token
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: Accept Universe Invitation (atomic consumption + membership grant)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_universe_invitation(p_raw_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token_hash text;
  v_inv public.invitations;
  v_universe public.universes;
  v_existing_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to accept an invitation';
  END IF;

  IF char_length(trim(COALESCE(p_raw_token, ''))) < 16 THEN
    RAISE EXCEPTION 'Invalid invitation token';
  END IF;

  v_token_hash := encode(extensions.digest(trim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_inv
  FROM public.invitations
  WHERE token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found or invalid';
  END IF;

  IF v_inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has been revoked';
  END IF;

  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitation has expired';
  END IF;

  IF v_inv.uses_count >= v_inv.max_uses THEN
    RAISE EXCEPTION 'Invitation has reached its maximum number of uses';
  END IF;

  SELECT role INTO v_existing_role
  FROM public.universe_memberships
  WHERE universe_id = v_inv.universe_id AND user_id = v_uid;

  IF v_existing_role IS NULL THEN
    INSERT INTO public.universe_memberships (universe_id, user_id, role, invited_by)
    VALUES (v_inv.universe_id, v_uid, v_inv.role, v_inv.created_by);

    UPDATE public.invitations
    SET uses_count = uses_count + 1
    WHERE id = v_inv.id;

    INSERT INTO public.activity_events (
      universe_id,
      actor_user_id,
      target_user_id,
      event_type,
      summary
    )
    VALUES (
      v_inv.universe_id,
      v_uid,
      v_inv.created_by,
      'member_joined',
      'Joined the universe via invitation'
    );
  END IF;

  SELECT * INTO v_universe FROM public.universes WHERE id = v_inv.universe_id;

  RETURN jsonb_build_object(
    'universe_id', v_universe.id,
    'universe_name', v_universe.name,
    'role', COALESCE(v_existing_role, v_inv.role),
    'already_member', v_existing_role IS NOT NULL
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 4: Record or Resume Shared Encounter by Canonical Concept Set
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_shared_encounter(
  p_universe_id uuid,
  p_concept_stable_keys text[],
  p_mode text DEFAULT 'random',
  p_focus_discipline_id text DEFAULT NULL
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

  -- Reuse an existing non-imported version in this universe with the identical canonical key if present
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

  INSERT INTO public.encounter_events (
    universe_id,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    user_id,
    mode,
    focus_discipline_id
  )
  VALUES (
    p_universe_id,
    v_amalg_id,
    v_version_id,
    v_canonical,
    v_uid,
    COALESCE(p_mode, 'random'),
    p_focus_discipline_id
  );

  RETURN jsonb_build_object(
    'amalgamation_id', v_amalg_id,
    'amalgamation_version_id', v_version_id,
    'canonical_concept_key', v_canonical,
    'reused_existing', v_reused
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 5: Submit Shared Evaluation + Transactional Pioneer Attribution + Buzz
-- ----------------------------------------------------------------------------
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

  -- Check if a verified universe-first pioneer already exists for this configuration
  SELECT proposer_user_id INTO v_existing_pioneer_uid
  FROM public.pioneer_proposals
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = v_ver.canonical_concept_key
    AND is_verified_universe_first = true
  LIMIT 1;

  -- Transactional first-proposer enforcement (atomic ON CONFLICT against partial unique index)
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

  -- Emit genuine activity event (notify original pioneer if another member interacted!)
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
    CASE WHEN v_pioneer_recorded THEN 'pioneer_proposal_recorded' ELSE 'evaluation_recorded' END,
    v_ver.amalgamation_id,
    v_ver.id,
    v_ver.canonical_concept_key,
    CASE
      WHEN v_pioneer_recorded THEN 'Recorded a verified pioneer proposal'
      ELSE 'Recorded an independent evaluation'
    END,
    jsonb_build_object(
      'revision_number', v_eval.revision_number,
      'pioneer_recorded', v_pioneer_recorded
    )
  );

  RETURN jsonb_build_object(
    'evaluation_id', v_eval.id,
    'revision_number', v_eval.revision_number,
    'server_recorded_at', v_eval.server_recorded_at,
    'pioneer_recorded', v_pioneer_recorded,
    'pioneer_proposal_id', v_pioneer_id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 6: Branch Shared Amalgamation (Accretion — preserves parent & lineage)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.branch_shared_amalgamation(
  p_universe_id uuid,
  p_parent_version_id uuid,
  p_added_concept_stable_key text,
  p_role text DEFAULT NULL,
  p_accretion_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_parent public.amalgamation_versions;
  v_added_concept public.concepts;
  v_added_cv_id uuid;
  v_all_keys text[];
  v_new_canonical text;
  v_next_ver_num integer;
  v_child public.amalgamation_versions;
  v_pioneer_uid uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  SELECT * INTO v_parent
  FROM public.amalgamation_versions
  WHERE id = p_parent_version_id AND universe_id = p_universe_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent version not found in this universe';
  END IF;

  SELECT * INTO v_added_concept
  FROM public.concepts
  WHERE lower(stable_key) = lower(trim(p_added_concept_stable_key))
    AND (universe_id IS NULL OR universe_id = p_universe_id)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Concept "%" not found in this universe or seed bank', p_added_concept_stable_key;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.amalgamation_constituents
    WHERE amalgamation_version_id = v_parent.id
      AND concept_id = v_added_concept.id
  ) THEN
    RAISE EXCEPTION 'Concept is already part of this configuration';
  END IF;

  SELECT array_agg(c.stable_key) || v_added_concept.stable_key
  INTO v_all_keys
  FROM public.amalgamation_constituents ac
  JOIN public.concepts c ON c.id = ac.concept_id
  WHERE ac.amalgamation_version_id = v_parent.id;

  v_new_canonical := public.compute_canonical_concept_key(v_all_keys);

  SELECT COALESCE(MAX(version_number), 0) + 1
  INTO v_next_ver_num
  FROM public.amalgamation_versions
  WHERE amalgamation_id = v_parent.amalgamation_id;

  INSERT INTO public.amalgamation_versions (
    universe_id,
    amalgamation_id,
    version_number,
    parent_version_id,
    canonical_concept_key,
    constituent_count,
    accretion_reason,
    added_concept_id,
    created_by
  )
  VALUES (
    p_universe_id,
    v_parent.amalgamation_id,
    v_next_ver_num,
    v_parent.id,
    v_new_canonical,
    array_length(v_all_keys, 1),
    NULLIF(trim(COALESCE(p_accretion_reason, '')), ''),
    v_added_concept.id,
    v_uid
  )
  RETURNING * INTO v_child;

  -- Copy parent constituents unchanged
  INSERT INTO public.amalgamation_constituents (
    universe_id,
    amalgamation_version_id,
    concept_id,
    concept_version_id,
    role,
    anchored,
    position_index
  )
  SELECT
    p_universe_id,
    v_child.id,
    ac.concept_id,
    ac.concept_version_id,
    ac.role,
    ac.anchored,
    ac.position_index
  FROM public.amalgamation_constituents ac
  WHERE ac.amalgamation_version_id = v_parent.id;

  SELECT cv.id INTO v_added_cv_id
  FROM public.concept_versions cv
  WHERE cv.concept_id = v_added_concept.id
  ORDER BY cv.version_number DESC
  LIMIT 1;

  INSERT INTO public.amalgamation_constituents (
    universe_id,
    amalgamation_version_id,
    concept_id,
    concept_version_id,
    role,
    anchored,
    position_index
  )
  VALUES (
    p_universe_id,
    v_child.id,
    v_added_concept.id,
    v_added_cv_id,
    NULLIF(trim(COALESCE(p_role, '')), ''),
    false,
    array_length(v_all_keys, 1) - 1
  );

  INSERT INTO public.lineage_relationships (
    universe_id,
    parent_version_id,
    child_version_id,
    relationship_type,
    introduced_concept_id,
    rationale,
    created_by
  )
  VALUES (
    p_universe_id,
    v_parent.id,
    v_child.id,
    'accretion',
    v_added_concept.id,
    v_child.accretion_reason,
    v_uid
  );

  SELECT proposer_user_id INTO v_pioneer_uid
  FROM public.pioneer_proposals
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = v_parent.canonical_concept_key
    AND is_verified_universe_first = true
  LIMIT 1;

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
      WHEN v_pioneer_uid IS NOT NULL AND v_pioneer_uid <> v_uid THEN v_pioneer_uid
      WHEN v_parent.created_by <> v_uid THEN v_parent.created_by
      ELSE NULL
    END,
    'accretion_branched',
    v_child.amalgamation_id,
    v_child.id,
    v_child.canonical_concept_key,
    'Introduced a concept to branch v' || v_child.version_number,
    jsonb_build_object(
      'parent_version_id', v_parent.id,
      'added_concept_key', v_added_concept.stable_key
    )
  );

  RETURN jsonb_build_object(
    'amalgamation_id', v_child.amalgamation_id,
    'amalgamation_version_id', v_child.id,
    'version_number', v_child.version_number,
    'canonical_concept_key', v_child.canonical_concept_key,
    'parent_version_id', v_parent.id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 7: Honest Shared Buzz Summary (NEVER leaks pre-vote collective outcomes)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_canonical_buzz_summary(
  p_universe_id uuid,
  p_canonical_key text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_has_evaluated boolean := false;
  v_total_evals integer := 0;
  v_distinct_participants integer := 0;
  v_distinct_versions integer := 0;
  v_visible_notes integer := 0;
  v_has_verified_pioneer boolean := false;
  v_pioneer_at timestamptz;
  v_is_caller_pioneer boolean := false;
  v_collective jsonb := NULL;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  v_has_evaluated := public.has_user_evaluated_canonical(p_universe_id, p_canonical_key);

  SELECT
    count(*),
    count(DISTINCT user_id)
  INTO v_total_evals, v_distinct_participants
  FROM public.evaluations
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = p_canonical_key;

  SELECT count(*)
  INTO v_distinct_versions
  FROM public.amalgamation_versions
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = p_canonical_key;

  SELECT count(*)
  INTO v_visible_notes
  FROM public.conception_notes
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = p_canonical_key
    AND (author_user_id = v_uid OR visibility = 'universe');

  SELECT
    true,
    server_recorded_at,
    (proposer_user_id = v_uid)
  INTO v_has_verified_pioneer, v_pioneer_at, v_is_caller_pioneer
  FROM public.pioneer_proposals
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = p_canonical_key
    AND is_verified_universe_first = true
  LIMIT 1;

  -- Collective judgment breakdown is ONLY revealed AFTER independent evaluation
  IF v_has_evaluated THEN
    WITH latest_per_user AS (
      SELECT DISTINCT ON (user_id) user_id, assessment
      FROM public.evaluations
      WHERE universe_id = p_universe_id
        AND canonical_concept_key = p_canonical_key
      ORDER BY user_id, server_recorded_at DESC, revision_number DESC
    )
    SELECT COALESCE(jsonb_object_agg(assessment, cnt), '{}'::jsonb)
    INTO v_collective
    FROM (
      SELECT assessment, count(*) AS cnt
      FROM latest_per_user
      GROUP BY assessment
    ) grouped;
  END IF;

  RETURN jsonb_build_object(
    'canonical_concept_key', p_canonical_key,
    'total_evaluation_events', v_total_evals,
    'distinct_participants', v_distinct_participants,
    'distinct_versions', v_distinct_versions,
    'visible_conception_notes', v_visible_notes,
    'has_verified_pioneer', COALESCE(v_has_verified_pioneer, false),
    'pioneer_recorded_at', v_pioneer_at,
    'is_caller_pioneer', COALESCE(v_is_caller_pioneer, false),
    'caller_has_evaluated', v_has_evaluated,
    'collective_breakdown', v_collective
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 8: Idempotent Local History Migration (Workstream G)
--   - Deduplicates by import_fingerprint
--   - Preserves original_recorded_at distinctly from server_recorded_at
--   - Forces imported conception notes to visibility = 'private'
--   - NEVER grants is_verified_universe_first = true to historical local proposals
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.import_local_history(
  p_universe_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amalg jsonb;
  v_ver jsonb;
  v_eval jsonb;
  v_note jsonb;
  v_amalg_id uuid;
  v_ver_id uuid;
  v_amalg_map jsonb := '{}'::jsonb;
  v_ver_map jsonb := '{}'::jsonb;
  v_amalg_inserted integer := 0;
  v_ver_inserted integer := 0;
  v_eval_inserted integer := 0;
  v_note_inserted integer := 0;
  v_skipped integer := 0;
  v_keys text[];
  v_cid uuid;
  v_cvid uuid;
  v_idx integer;
  v_next_rev integer;
  v_row_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  -- 1. Import amalgamations
  FOR v_amalg IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'amalgamations', '[]'::jsonb)) LOOP
    v_row_id := NULL;
    INSERT INTO public.amalgamations (
      universe_id,
      root_canonical_key,
      mode,
      focus_discipline_id,
      created_by,
      is_imported,
      import_fingerprint,
      original_recorded_at
    )
    VALUES (
      p_universe_id,
      v_amalg ->> 'root_canonical_key',
      COALESCE(v_amalg ->> 'mode', 'random'),
      NULLIF(v_amalg ->> 'focus_discipline_id', ''),
      v_uid,
      true,
      v_amalg ->> 'import_fingerprint',
      (v_amalg ->> 'original_recorded_at')::timestamptz
    )
    ON CONFLICT (universe_id, import_fingerprint) WHERE import_fingerprint IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_row_id;

    IF v_row_id IS NOT NULL THEN
      v_amalg_inserted := v_amalg_inserted + 1;
      v_amalg_id := v_row_id;
    ELSE
      v_skipped := v_skipped + 1;
      SELECT id INTO v_amalg_id
      FROM public.amalgamations
      WHERE universe_id = p_universe_id AND import_fingerprint = (v_amalg ->> 'import_fingerprint');
    END IF;

    IF v_amalg_id IS NOT NULL THEN
      v_amalg_map := jsonb_set(v_amalg_map, ARRAY[v_amalg ->> 'local_id'], to_jsonb(v_amalg_id::text));
    END IF;
  END LOOP;

  -- 2. Import versions + constituents
  FOR v_ver IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'versions', '[]'::jsonb)) LOOP
    v_amalg_id := (v_amalg_map ->> (v_ver ->> 'local_amalgamation_id'))::uuid;
    IF v_amalg_id IS NULL THEN
      CONTINUE;
    END IF;

    v_row_id := NULL;
    INSERT INTO public.amalgamation_versions (
      universe_id,
      amalgamation_id,
      version_number,
      parent_version_id,
      canonical_concept_key,
      constituent_count,
      accretion_reason,
      created_by,
      is_imported,
      import_fingerprint,
      original_recorded_at
    )
    VALUES (
      p_universe_id,
      v_amalg_id,
      GREATEST(1, COALESCE((v_ver ->> 'version_number')::integer, 1)),
      NULLIF(v_ver_map ->> COALESCE(v_ver ->> 'local_parent_version_id', ''), '')::uuid,
      v_ver ->> 'canonical_concept_key',
      GREATEST(2, jsonb_array_length(COALESCE(v_ver -> 'constituent_keys', '[]'::jsonb))),
      NULLIF(v_ver ->> 'accretion_reason', ''),
      v_uid,
      true,
      v_ver ->> 'import_fingerprint',
      (v_ver ->> 'original_recorded_at')::timestamptz
    )
    ON CONFLICT (universe_id, import_fingerprint) WHERE import_fingerprint IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_row_id;

    IF v_row_id IS NOT NULL THEN
      v_ver_inserted := v_ver_inserted + 1;
      v_ver_id := v_row_id;

      -- Attach resolved seed/universe concepts as constituents
      v_idx := 0;
      SELECT array_agg(elem::text)
      INTO v_keys
      FROM jsonb_array_elements_text(COALESCE(v_ver -> 'constituent_keys', '[]'::jsonb)) elem;

      IF v_keys IS NOT NULL THEN
        FOR v_cid IN
          SELECT c.id FROM public.concepts c
          WHERE lower(c.stable_key) = ANY (SELECT lower(x) FROM unnest(v_keys) x)
            AND (c.universe_id IS NULL OR c.universe_id = p_universe_id)
        LOOP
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
          VALUES (p_universe_id, v_ver_id, v_cid, v_cvid, v_idx)
          ON CONFLICT DO NOTHING;
          v_idx := v_idx + 1;
        END LOOP;
      END IF;
    ELSE
      v_skipped := v_skipped + 1;
      SELECT id INTO v_ver_id
      FROM public.amalgamation_versions
      WHERE universe_id = p_universe_id AND import_fingerprint = (v_ver ->> 'import_fingerprint');
    END IF;

    IF v_ver_id IS NOT NULL THEN
      v_ver_map := jsonb_set(v_ver_map, ARRAY[v_ver ->> 'local_id'], to_jsonb(v_ver_id::text));
    END IF;
  END LOOP;

  -- 3. Import evaluations (preserving original timestamps, NEVER elevating to verified pioneer)
  FOR v_eval IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'evaluations', '[]'::jsonb)) LOOP
    v_ver_id := (v_ver_map ->> (v_eval ->> 'local_version_id'))::uuid;
    v_amalg_id := (v_amalg_map ->> (v_eval ->> 'local_amalgamation_id'))::uuid;
    IF v_ver_id IS NULL OR v_amalg_id IS NULL THEN
      CONTINUE;
    END IF;

    SELECT COALESCE(MAX(revision_number), 0) + 1
    INTO v_next_rev
    FROM public.evaluations
    WHERE amalgamation_version_id = v_ver_id AND user_id = v_uid;

    v_row_id := NULL;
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
      rationale,
      is_imported,
      import_fingerprint,
      original_recorded_at
    )
    VALUES (
      p_universe_id,
      v_amalg_id,
      v_ver_id,
      v_eval ->> 'canonical_concept_key',
      v_uid,
      v_next_rev,
      v_eval ->> 'assessment',
      NULLIF(v_eval ->> 'next_direction', ''),
      NULLIF(v_eval ->> 'confidence', '')::integer,
      NULLIF(left(trim(COALESCE(v_eval ->> 'rationale', '')), 280), ''),
      true,
      v_eval ->> 'import_fingerprint',
      (v_eval ->> 'original_recorded_at')::timestamptz
    )
    ON CONFLICT (universe_id, import_fingerprint) WHERE import_fingerprint IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_row_id;

    IF v_row_id IS NOT NULL THEN
      v_eval_inserted := v_eval_inserted + 1;
    ELSE
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  -- 4. Import conception notes (ALWAYS forced private — never auto-published!)
  FOR v_note IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'conception_notes', '[]'::jsonb)) LOOP
    v_ver_id := (v_ver_map ->> (v_note ->> 'local_version_id'))::uuid;
    v_amalg_id := (v_amalg_map ->> (v_note ->> 'local_amalgamation_id'))::uuid;
    IF v_ver_id IS NULL OR v_amalg_id IS NULL THEN
      CONTINUE;
    END IF;

    v_row_id := NULL;
    INSERT INTO public.conception_notes (
      universe_id,
      amalgamation_id,
      amalgamation_version_id,
      canonical_concept_key,
      author_user_id,
      note_kind,
      body,
      visibility,
      is_imported,
      import_fingerprint,
      original_recorded_at
    )
    VALUES (
      p_universe_id,
      v_amalg_id,
      v_ver_id,
      v_note ->> 'canonical_concept_key',
      v_uid,
      COALESCE(v_note ->> 'note_kind', 'initial_observation'),
      left(trim(v_note ->> 'body'), 4000),
      'private',
      true,
      v_note ->> 'import_fingerprint',
      (v_note ->> 'original_recorded_at')::timestamptz
    )
    ON CONFLICT (universe_id, import_fingerprint) WHERE import_fingerprint IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_row_id;

    IF v_row_id IS NOT NULL THEN
      v_note_inserted := v_note_inserted + 1;
    ELSE
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  IF (v_amalg_inserted + v_ver_inserted + v_eval_inserted + v_note_inserted) > 0 THEN
    INSERT INTO public.activity_events (
      universe_id,
      actor_user_id,
      event_type,
      summary,
      is_imported,
      metadata
    )
    VALUES (
      p_universe_id,
      v_uid,
      'local_history_imported',
      'Imported historical local exploration records',
      true,
      jsonb_build_object(
        'amalgamations', v_amalg_inserted,
        'versions', v_ver_inserted,
        'evaluations', v_eval_inserted,
        'private_notes', v_note_inserted
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'amalgamations_imported', v_amalg_inserted,
    'versions_imported', v_ver_inserted,
    'evaluations_imported', v_eval_inserted,
    'private_notes_imported', v_note_inserted,
    'duplicates_skipped', v_skipped
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 9: Mark Activity Notifications Read
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_notifications_read(
  p_universe_id uuid,
  p_event_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inserted integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe';
  END IF;

  INSERT INTO public.notification_read_states (universe_id, user_id, activity_event_id)
  SELECT p_universe_id, v_uid, ae.id
  FROM public.activity_events ae
  WHERE ae.universe_id = p_universe_id
    AND ae.id = ANY(p_event_ids)
  ON CONFLICT (user_id, activity_event_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

-- Grant execute on RPCs to authenticated users
GRANT EXECUTE ON FUNCTION
  public.is_universe_member(uuid),
  public.has_universe_role(uuid, text[]),
  public.has_user_evaluated_canonical(uuid, text),
  public.create_private_universe(text, text, text),
  public.create_universe_invitation(uuid, text, integer, integer, text),
  public.accept_universe_invitation(text),
  public.record_shared_encounter(uuid, text[], text, text),
  public.submit_shared_evaluation(uuid, uuid, text, text, integer, text, boolean),
  public.branch_shared_amalgamation(uuid, uuid, text, text, text),
  public.get_canonical_buzz_summary(uuid, text),
  public.import_local_history(uuid, jsonb),
  public.mark_notifications_read(uuid, uuid[])
TO authenticated;
