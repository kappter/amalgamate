BEGIN;
SET LOCAL plpgsql.check_asserts = on;
-- ============================================================================
-- Amalgamator — Milestone 1 ("First Contact")
-- Real PostgreSQL Verification Suite: RLS Isolation, Transactional Pioneer
-- Attribution, Local History Migration, and Workstream H (Steps 1–10)
--
-- Simulates three independent authenticated sessions:
--   - Participant A (Universe Owner & Pioneer)
--   - Participant B (Invited Member)
--   - Participant C (Unauthorized Outsider — NOT a member)
-- ============================================================================

DO $$
DECLARE
  v_user_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_user_c uuid := gen_random_uuid();
  v_anon_u uuid := gen_random_uuid();

  v_univ public.universes;
  v_invite jsonb;
  v_join jsonb;
  v_enc_a jsonb;
  v_enc_b jsonb;
  v_eval_a jsonb;
  v_eval_b jsonb;
  v_eval_b_pioneer jsonb;
  v_branch_b jsonb;
  v_buzz_before jsonb;
  v_buzz_after jsonb;
  v_import_1 jsonb;
  v_import_2 jsonb;

  v_count integer;
  v_c_error boolean := false;
  v_anon_cap_error boolean := false;
  v_ev_enc_a jsonb;
  v_ev_eval_a jsonb;
  v_ev_1 public.existence_evidence;
  v_ev_2 public.existence_evidence;
  v_ev_b_3 public.existence_evidence;
  v_ev_feed_before jsonb;
  v_ev_feed_after jsonb;
  v_ev_report jsonb;
  v_ev_reviewed public.existence_evidence;
  v_unsafe_url_blocked boolean := false;
  v_ssrf_url_blocked boolean := false;
  v_self_verify_blocked boolean := false;
  v_outsider_ev_blocked boolean := false;
  v_delete_blocked boolean := false;
  v_revisit_1 jsonb;
  v_revisit_dup jsonb;
  v_revisit_2 jsonb;
  v_passport_a jsonb;
  v_passport_outsider_blocked boolean := false;
BEGIN
  -- 0. Create auth.users entries (simulating Supabase Auth: registered A, B, C + anon D)
  INSERT INTO auth.users (id, email, is_anonymous, raw_user_meta_data)
  VALUES
    (v_user_a, ('alice-' || v_user_a::text || '@example.org'), false, '{"display_name":"Participant A"}'::jsonb),
    (v_user_b, ('bob-' || v_user_b::text || '@example.org'), false, '{"display_name":"Participant B"}'::jsonb),
    (v_user_c, ('charlie-' || v_user_c::text || '@example.org'), false, '{"display_name":"Outsider C"}'::jsonb),
    (v_anon_u, NULL, true, '{}'::jsonb)
  ON CONFLICT (id) DO NOTHING;

  -- Verify trigger populated profiles automatically
  SELECT count(*) INTO v_count FROM public.profiles WHERE id IN (v_user_a, v_user_b, v_user_c, v_anon_u);
  ASSERT v_count = 4, format('Expected 4 auto-synced profiles, got %s', v_count);

  -- Verify anonymous-to-registered upgrade preserves UUID & sets upgraded_at
  UPDATE auth.users SET email = ('upgraded-' || v_anon_u::text || '@example.org'), is_anonymous = false WHERE id = v_anon_u;
  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_anon_u AND is_anonymous = false AND upgraded_at IS NOT NULL;
  ASSERT v_count = 1, 'Anonymous account upgrade did not preserve profile or record upgraded_at';

  -- Reset anonymous user back to anonymous to test universe-creation abuse cap
  UPDATE public.profiles SET is_anonymous = true, upgraded_at = NULL WHERE id = v_anon_u;

  -- Verify seed bank loaded 10 disciplines and 100 concepts
  SELECT count(*) INTO v_count FROM public.disciplines;
  ASSERT v_count = 11, format('Expected 11 seeded disciplines (10 curated + custom), got %s', v_count);
  SELECT count(*) INTO v_count FROM public.concepts WHERE universe_id IS NULL;
  ASSERT v_count >= 100, format('Expected >= 100 seeded concepts, got %s', v_count);

  -- ==========================================================================
  -- Step 1 (Participant A): Create a private universe & invitation
  -- ==========================================================================
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_univ := public.create_private_universe('Observatory Alpha', 'Private research universe', '1.0.0');
  ASSERT v_univ.id IS NOT NULL, 'Universe creation failed';

  v_invite := public.create_universe_invitation(v_univ.id, 'participant', 5, 48, 'Welcome B');
  ASSERT (v_invite ->> 'token') IS NOT NULL, 'Invitation token was not returned';

  -- ==========================================================================
  -- Step 2 (Participant B): Join through invitation
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_join := public.accept_universe_invitation(v_invite ->> 'token');
  ASSERT (v_join ->> 'universe_id')::uuid = v_univ.id, 'Participant B failed to join universe';
  ASSERT (v_join ->> 'role') = 'participant', 'Unexpected role for Participant B';

  -- ==========================================================================
  -- Step 3 (Participant A): Encounter 2 concepts, write private note, submit Pioneer Proposal
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_enc_a := public.record_shared_encounter(
    v_univ.id,
    ARRAY['concept_bio_biomimicry', 'concept_art_negative_space'],
    'random',
    NULL
  );

  INSERT INTO public.conception_notes (
    universe_id, amalgamation_id, amalgamation_version_id, canonical_concept_key,
    author_user_id, note_kind, body, visibility
  )
  VALUES (
    v_univ.id,
    (v_enc_a ->> 'amalgamation_id')::uuid,
    (v_enc_a ->> 'amalgamation_version_id')::uuid,
    v_enc_a ->> 'canonical_concept_key',
    v_user_a,
    'initial_observation',
    'Private hunch from A: structural voids in bone trabeculae.',
    'private'
  );

  v_eval_a := public.submit_shared_evaluation(
    v_univ.id,
    (v_enc_a ->> 'amalgamation_version_id')::uuid,
    'potentially_novel_meaningful',
    'introduce_concepts',
    4,
    'Intentional voids act as load-bearing structural geometry.',
    true
  );
  ASSERT (v_eval_a ->> 'pioneer_recorded')::boolean = true, 'Participant A pioneer proposal should succeed';

  -- ==========================================================================
  -- Step 4 (Participant B): Encounter IDENTICAL configuration in REVERSE ORDER
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_enc_b := public.record_shared_encounter(
    v_univ.id,
    ARRAY['concept_art_negative_space', 'concept_bio_biomimicry'],
    'random',
    NULL
  );
  ASSERT (v_enc_b ->> 'reused_existing')::boolean = true, 'Order-independent canonical match should reuse shared configuration';
  ASSERT (v_enc_b ->> 'amalgamation_version_id') = (v_enc_a ->> 'amalgamation_version_id'),
    'Canonical key mismatch across reversed constituent order';

  -- BLINDNESS CHECK BEFORE B EVALUATES:
  -- 1) B cannot read A's evaluation via direct SELECT (RLS blind-until-evaluated!)
  SELECT count(*) INTO v_count
  FROM public.evaluations
  WHERE universe_id = v_univ.id AND canonical_concept_key = (v_enc_b ->> 'canonical_concept_key');
  ASSERT v_count = 0, format('RLS LEAK: Participant B saw %s evaluations before evaluating!', v_count);

  -- 2) B cannot read A's private conception note!
  SELECT count(*) INTO v_count
  FROM public.conception_notes
  WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, format('RLS LEAK: Participant B saw %s private conception notes!', v_count);

  -- 3) Buzz summary shows genuine activity counts WITHOUT revealing collective breakdown!
  v_buzz_before := public.get_canonical_buzz_summary(v_univ.id, v_enc_b ->> 'canonical_concept_key');
  ASSERT (v_buzz_before ->> 'total_evaluation_events')::integer = 1, 'Buzz count mismatch before B evaluates';
  ASSERT (v_buzz_before ->> 'distinct_participants')::integer = 1, 'Buzz participants mismatch';
  ASSERT (v_buzz_before ->> 'caller_has_evaluated')::boolean = false, 'Caller should not be marked evaluated yet';
  ASSERT (v_buzz_before -> 'collective_breakdown') = 'null'::jsonb, 'LEAK: Collective breakdown revealed before evaluation!';

  -- ==========================================================================
  -- Step 5 (Participant B): Evaluate independently + attempt competing Pioneer Claim
  -- ==========================================================================
  v_eval_b_pioneer := public.submit_shared_evaluation(
    v_univ.id,
    (v_enc_b ->> 'amalgamation_version_id')::uuid,
    'potentially_novel_meaningful',
    'continue_investigating',
    4,
    'Independent confirmation of void-driven structural topology.',
    true -- Attempt competing pioneer claim; MUST be rejected transactionally!
  );
  ASSERT (v_eval_b_pioneer ->> 'pioneer_recorded')::boolean = false,
    'Competing pioneer claim MUST NOT create a second verified universe-first record!';

  -- Now that B has evaluated, B CAN read collective breakdown & shared evaluations (still NOT private notes!)
  v_buzz_after := public.get_canonical_buzz_summary(v_univ.id, v_enc_b ->> 'canonical_concept_key');
  ASSERT (v_buzz_after ->> 'total_evaluation_events')::integer = 2, 'Expected 2 evaluation events after B evaluates';
  ASSERT (v_buzz_after ->> 'distinct_participants')::integer = 2, 'Expected 2 distinct participants';
  ASSERT (v_buzz_after ->> 'caller_has_evaluated')::boolean = true, 'Caller should now be evaluated';
  ASSERT (v_buzz_after -> 'collective_breakdown' ->> 'potentially_novel_meaningful')::integer = 2,
    'Collective breakdown should now show 2 novel judgments';

  SELECT count(*) INTO v_count FROM public.conception_notes WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'Private conception notes must remain private even after B evaluates';

  -- ==========================================================================
  -- Step 6 (Participant A): Receives genuine unread activity notification
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- After M1.2 epistemic hardening, clients read activity ONLY via get_universe_activity_since
  v_count := (public.get_universe_activity_since(v_univ.id, NULL, 50) ->> 'unread_count')::integer;
  ASSERT v_count >= 2, format('Expected unread notifications for A from B (join + evaluation) via RPC, got %s', v_count);

  -- ==========================================================================
  -- Step 7 & 8 (Participant B): Introduce 3rd concept (Accretion) & shared lineage
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_branch_b := public.branch_shared_amalgamation(
    v_univ.id,
    (v_enc_b ->> 'amalgamation_version_id')::uuid,
    'concept_phys_resonance',
    'catalyst',
    'Acoustic resonance interacts directly with porous cavities.'
  );
  ASSERT (v_branch_b ->> 'version_number')::integer = 2, 'Accretion branch should be v2';

  -- Verify both B and A can inspect the shared lineage relationship
  SELECT count(*) INTO v_count FROM public.lineage_relationships WHERE universe_id = v_univ.id;
  ASSERT v_count = 1, 'Participant B should see 1 lineage edge';

  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_count FROM public.lineage_relationships WHERE universe_id = v_univ.id;
  ASSERT v_count = 1, 'Participant A should see shared lineage edge created by B';

  SELECT count(*) INTO v_count FROM public.amalgamation_versions WHERE universe_id = v_univ.id;
  ASSERT v_count = 2, 'Both v1 and v2 must be preserved in shared universe';

  -- ==========================================================================
  -- Step 9 (Unauthorized Outsider C): ZERO access to A's universe across ALL tables
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_count FROM public.universes WHERE id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read private universe!';
  SELECT count(*) INTO v_count FROM public.universe_memberships WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read memberships!';
  SELECT count(*) INTO v_count FROM public.invitations WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read invitations!';
  SELECT count(*) INTO v_count FROM public.amalgamations WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read amalgamations!';
  SELECT count(*) INTO v_count FROM public.amalgamation_versions WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read amalgamation_versions!';
  SELECT count(*) INTO v_count FROM public.evaluations WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read evaluations!';
  SELECT count(*) INTO v_count FROM public.pioneer_proposals WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read pioneer proposals!';
  SELECT count(*) INTO v_count FROM public.conception_notes WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read conception notes!';
  -- Direct table SELECT on activity_events MUST be denied (42501) for Outsider C
  v_c_error := false;
  BEGIN
    PERFORM 1 FROM public.activity_events WHERE universe_id = v_univ.id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_c_error := true;
  END;
  ASSERT v_c_error = true, 'SECURITY BREACH: Outsider C was not denied direct SELECT on activity_events!';
  -- Outsider C must also see 0 rows in sanitized universe_heartbeat_pulses
  SELECT count(*) INTO v_count FROM public.universe_heartbeat_pulses WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read universe_heartbeat_pulses!';
  v_c_error := false;

  -- Outsider C calling Buzz RPC must raise authorization exception
  BEGIN
    PERFORM public.get_canonical_buzz_summary(v_univ.id, v_enc_a ->> 'canonical_concept_key');
  EXCEPTION WHEN OTHERS THEN
    v_c_error := true;
  END;
  ASSERT v_c_error = true, 'SECURITY BREACH: Outsider C called get_canonical_buzz_summary without error!';

  -- ==========================================================================
  -- Workstream G: Idempotent Local History Migration (dedup + private + no verified pioneer)
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_import_1 := public.import_local_history(
    v_univ.id,
    jsonb_build_object(
      'amalgamations', jsonb_build_array(
        jsonb_build_object(
          'local_id', 'local_a1',
          'root_canonical_key', 'concept_cs_recursion::concept_math_fractal',
          'mode', 'random',
          'import_fingerprint', 'fp_amalg_1',
          'original_recorded_at', '2026-12-01T12:00:00Z'
        )
      ),
      'versions', jsonb_build_array(
        jsonb_build_object(
          'local_id', 'local_v1',
          'local_amalgamation_id', 'local_a1',
          'version_number', 1,
          'canonical_concept_key', 'concept_cs_recursion::concept_math_fractal',
          'constituent_keys', jsonb_build_array('concept_cs_recursion', 'concept_math_fractal'),
          'import_fingerprint', 'fp_ver_1',
          'original_recorded_at', '2026-12-01T12:00:00Z'
        )
      ),
      'evaluations', jsonb_build_array(
        jsonb_build_object(
          'local_amalgamation_id', 'local_a1',
          'local_version_id', 'local_v1',
          'canonical_concept_key', 'concept_cs_recursion::concept_math_fractal',
          'assessment', 'already_established',
          'rationale', 'Self-similarity generated by recursive rules.',
          'import_fingerprint', 'fp_eval_1',
          'original_recorded_at', '2026-12-01T12:05:00Z'
        )
      ),
      'conception_notes', jsonb_build_array(
        jsonb_build_object(
          'local_amalgamation_id', 'local_a1',
          'local_version_id', 'local_v1',
          'canonical_concept_key', 'concept_cs_recursion::concept_math_fractal',
          'note_kind', 'initial_observation',
          'body', 'Historical private note from M0.1.',
          'import_fingerprint', 'fp_note_1',
          'original_recorded_at', '2026-12-01T12:02:00Z'
        )
      )
    )
  );
  ASSERT (v_import_1 ->> 'amalgamations_imported')::integer = 1, 'Expected 1 imported amalgamation';
  ASSERT (v_import_1 ->> 'evaluations_imported')::integer = 1, 'Expected 1 imported evaluation';
  ASSERT (v_import_1 ->> 'private_notes_imported')::integer = 1, 'Expected 1 imported private note';

  -- Run IDENTICAL import a second time -> MUST skip all duplicates!
  v_import_2 := public.import_local_history(
    v_univ.id,
    jsonb_build_object(
      'amalgamations', jsonb_build_array(
        jsonb_build_object(
          'local_id', 'local_a1',
          'root_canonical_key', 'concept_cs_recursion::concept_math_fractal',
          'mode', 'random',
          'import_fingerprint', 'fp_amalg_1',
          'original_recorded_at', '2026-12-01T12:00:00Z'
        )
      ),
      'versions', jsonb_build_array(
        jsonb_build_object(
          'local_id', 'local_v1',
          'local_amalgamation_id', 'local_a1',
          'version_number', 1,
          'canonical_concept_key', 'concept_cs_recursion::concept_math_fractal',
          'constituent_keys', jsonb_build_array('concept_cs_recursion', 'concept_math_fractal'),
          'import_fingerprint', 'fp_ver_1',
          'original_recorded_at', '2026-12-01T12:00:00Z'
        )
      ),
      'evaluations', jsonb_build_array(
        jsonb_build_object(
          'local_amalgamation_id', 'local_a1',
          'local_version_id', 'local_v1',
          'canonical_concept_key', 'concept_cs_recursion::concept_math_fractal',
          'assessment', 'already_established',
          'rationale', 'Self-similarity generated by recursive rules.',
          'import_fingerprint', 'fp_eval_1',
          'original_recorded_at', '2026-12-01T12:05:00Z'
        )
      ),
      'conception_notes', jsonb_build_array(
        jsonb_build_object(
          'local_amalgamation_id', 'local_a1',
          'local_version_id', 'local_v1',
          'canonical_concept_key', 'concept_cs_recursion::concept_math_fractal',
          'note_kind', 'initial_observation',
          'body', 'Historical private note from M0.1.',
          'import_fingerprint', 'fp_note_1',
          'original_recorded_at', '2026-12-01T12:02:00Z'
        )
      )
    )
  );
  ASSERT (v_import_2 ->> 'amalgamations_imported')::integer = 0, 'Duplicate amalgamation was not skipped';
  ASSERT (v_import_2 ->> 'evaluations_imported')::integer = 0, 'Duplicate evaluation was not skipped';
  ASSERT (v_import_2 ->> 'duplicates_skipped')::integer = 4, 'Expected 4 duplicates skipped on repeat import';

  -- Confirm imported note preserved original_recorded_at != server_recorded_at & is strictly private
  SELECT count(*) INTO v_count
  FROM public.conception_notes
  WHERE import_fingerprint = 'fp_note_1'
    AND universe_id = v_univ.id
    AND author_user_id = v_user_a
    AND visibility = 'private'
    AND is_imported = true
    AND original_recorded_at = '2026-12-01T12:02:00Z'::timestamptz
    AND server_recorded_at > original_recorded_at;
  ASSERT v_count = 1, 'Imported note did not preserve private visibility and distinct historical timestamp';

  -- Confirm NO verified pioneer proposal was auto-created during import
  SELECT count(*) INTO v_count
  FROM public.pioneer_proposals
  WHERE universe_id = v_univ.id
    AND canonical_concept_key = 'concept_cs_recursion::concept_math_fractal';
  ASSERT v_count = 0, 'Historical import must never create verified universe-first pioneer proposals';

  -- ==========================================================================
  -- Abuse Prevention Check: Anonymous user capped at 1 owned universe
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_anon_u::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  PERFORM public.create_private_universe('Guest Space 1', 'First guest universe', '1.0.0');
  BEGIN
    PERFORM public.create_private_universe('Guest Space 2', 'Should fail abuse cap', '1.0.0');
  EXCEPTION WHEN OTHERS THEN
    v_anon_cap_error := true;
  END;
  ASSERT v_anon_cap_error = true, 'Anonymous user universe cap did not trigger';

  -- ==========================================================================
  -- Milestone 1 Addendum: Evidence of Existence (RLS, SSRF, Blindness, Reports)
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- Participant A encounters a fresh canonical pair and evaluates "Already in existence"
  v_ev_enc_a := public.record_shared_encounter(
    v_univ.id,
    ARRAY['concept_bio_symbiosis', 'concept_bio_homeostasis'],
    'random',
    NULL
  );
  v_ev_eval_a := public.submit_shared_evaluation(
    v_univ.id,
    (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
    'already_established',
    'link_existing_entity',
    5,
    'Homeostatic biological symbiosis operates via coupled feedback loops.',
    false
  );

  -- Reject unsafe protocol (javascript:) and SSRF target (169.254.169.254) at DB layer
  BEGIN
    PERFORM public.submit_existence_evidence(
      v_univ.id,
      (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
      'XSS Attempt',
      'javascript:alert(1)',
      'Should be blocked by PostgreSQL URL safety validator.',
      (v_ev_eval_a ->> 'evaluation_id')::uuid
    );
  EXCEPTION WHEN OTHERS THEN
    v_unsafe_url_blocked := true;
  END;
  ASSERT v_unsafe_url_blocked = true, 'Unsafe javascript: URL was not blocked in PostgreSQL';

  BEGIN
    PERFORM public.submit_existence_evidence(
      v_univ.id,
      (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
      'Cloud Metadata SSRF Attempt',
      'https://169.254.169.254/latest/meta-data/',
      'Should be blocked by PostgreSQL anti-SSRF validator.',
      (v_ev_eval_a ->> 'evaluation_id')::uuid
    );
  EXCEPTION WHEN OTHERS THEN
    v_ssrf_url_blocked := true;
  END;
  ASSERT v_ssrf_url_blocked = true, 'SSRF cloud metadata URL was not blocked in PostgreSQL';

  -- Submit TWO evidence entries linked to the SAME amalgamation & evaluation
  v_ev_1 := public.submit_existence_evidence(
    v_univ.id,
    (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
    'Mycorrhizal Nutrient Exchange Feedback',
    'https://en.wikipedia.org/wiki/Mycorrhiza',
    'Fungal-plant symbiosis regulates carbon and phosphorus exchange through reciprocal feedback.',
    (v_ev_eval_a ->> 'evaluation_id')::uuid,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/4/45/Mycorrhiza.jpg/320px-Mycorrhiza.jpg',
    'Wikipedia',
    '{"siteName":"Wikipedia (EN)","sourceKind":"Wikipedia"}'::jsonb
  );
  v_ev_2 := public.submit_existence_evidence(
    v_univ.id,
    (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
    'Holobiont Homeostasis Review',
    'https://arxiv.org/abs/2301.00001',
    'Reviews multi-species regulatory feedback loops stabilizing symbiotic consortia.',
    (v_ev_eval_a ->> 'evaluation_id')::uuid
  );

  ASSERT v_ev_1.verification_status = 'user_submitted', 'Evidence must default to user_submitted';
  ASSERT v_ev_1.source_domain = 'en.wikipedia.org', 'Derived source_domain mismatch';
  ASSERT v_ev_2.evaluation_id = v_ev_1.evaluation_id, 'Multiple evidence rows must link to same evaluation';

  -- Owner A cannot self-verify their own submission
  BEGIN
    PERFORM public.review_existence_evidence(
      v_univ.id,
      v_ev_1.id,
      'independently_verified',
      'Attempting self-verification'
    );
  EXCEPTION WHEN OTHERS THEN
    v_self_verify_blocked := true;
  END;
  ASSERT v_self_verify_blocked = true, 'Contributor must not be allowed to self-verify own evidence';

  -- Immutable history: Participant A cannot hard-delete submitted evidence
  BEGIN
    DELETE FROM public.existence_evidence WHERE id = v_ev_1.id;
  EXCEPTION WHEN OTHERS THEN
    v_delete_blocked := true;
  END;
  ASSERT v_delete_blocked = true, 'Direct DELETE on existence_evidence must be denied to preserve history';

  -- Participant B (valid universe member) has NOT evaluated yet -> collective evidence MUST stay hidden!
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  v_ev_feed_before := public.get_amalgamation_evidence(
    v_univ.id,
    'concept_bio_homeostasis::concept_bio_symbiosis'
  );
  ASSERT (v_ev_feed_before ->> 'unlocked')::boolean = false,
    'Collective evidence must stay locked prior to Participant B independent evaluation';
  ASSERT jsonb_array_length(v_ev_feed_before -> 'evidence') = 0,
    'Zero evidence entries may be returned prior to independent evaluation';

  -- Even direct RLS SELECT on public.existence_evidence returns 0 rows before evaluation!
  SELECT count(*) INTO v_count
  FROM public.existence_evidence
  WHERE universe_id = v_univ.id
    AND canonical_concept_key = 'concept_bio_homeostasis::concept_bio_symbiosis';
  ASSERT v_count = 0, format('RLS leaked %s evidence rows before Participant B evaluated!', v_count);

  -- Participant B submits their OWN independent evaluation -> evidence unlocks!
  PERFORM public.submit_shared_evaluation(
    v_univ.id,
    (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
    'already_established',
    'continue_investigating',
    4,
    'Independent confirmation of biological feedback.',
    false
  );

  v_ev_feed_after := public.get_amalgamation_evidence(
    v_univ.id,
    'concept_bio_homeostasis::concept_bio_symbiosis'
  );
  ASSERT (v_ev_feed_after ->> 'unlocked')::boolean = true,
    'Collective evidence did not unlock after Participant B evaluated';
  ASSERT jsonb_array_length(v_ev_feed_after -> 'evidence') = 2,
    format('Expected 2 unlocked evidence entries, got %s', jsonb_array_length(v_ev_feed_after -> 'evidence'));

  -- Participant B submits a 3rd evidence entry on the same amalgamation & reports v_ev_2
  v_ev_b_3 := public.submit_existence_evidence(
    v_univ.id,
    (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
    'Lichens Ecological Regulation',
    'https://plato.stanford.edu/entries/biological-individuals/',
    'Discusses symbiotic organisms maintained through feedback.',
    NULL
  );
  v_ev_report := public.report_existence_evidence(
    v_univ.id,
    v_ev_2.id,
    'broken_link',
    'arXiv placeholder ID does not resolve to this topic.'
  );
  ASSERT (v_ev_report ->> 'report_count')::integer = 1, 'Expected report_count = 1';

  -- Owner A can independently verify Participant B's submission (not their own!)
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ev_reviewed := public.review_existence_evidence(
    v_univ.id,
    v_ev_b_3.id,
    'independently_verified',
    'Verified source matches symbiotic feedback claims.'
  );
  ASSERT v_ev_reviewed.verification_status = 'independently_verified',
    'Independent owner review did not mark Participant B evidence as independently_verified';

  -- Outsider C (NOT a universe member) CANNOT read or submit evidence
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_count FROM public.existence_evidence WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, format('Outsider C saw %s evidence rows via RLS!', v_count);

  BEGIN
    PERFORM public.get_amalgamation_evidence(v_univ.id, 'concept_bio_homeostasis::concept_bio_symbiosis');
  EXCEPTION WHEN OTHERS THEN
    v_outsider_ev_blocked := true;
  END;
  ASSERT v_outsider_ev_blocked = true, 'Outsider C was not blocked by get_amalgamation_evidence';

  -- ==========================================================================
  -- Milestone 1.1 ("The Art of Exploration"): Revisits (E05) & Badges (E03)
  -- ==========================================================================
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- 1) Revisit a previously encountered canonical pair in REVERSED order -> is_revisit = true!
  v_revisit_1 := public.record_shared_encounter(
    v_univ.id,
    ARRAY['concept_bio_homeostasis', 'concept_bio_symbiosis'],
    'random',
    NULL,
    'visit_key_m11_1'
  );
  ASSERT (v_revisit_1 ->> 'is_revisit')::boolean = true,
    'Expected order-independent canonical revisit to be flagged is_revisit = true';
  ASSERT (v_revisit_1 ->> 'user_revisit_count')::integer = 1,
    'Expected user_revisit_count = 1 after first revisit';

  -- 2) Simulate accidental page refresh with the SAME client_visit_key -> deduplicated!
  v_revisit_dup := public.record_shared_encounter(
    v_univ.id,
    ARRAY['concept_bio_symbiosis', 'concept_bio_homeostasis'],
    'random',
    NULL,
    'visit_key_m11_1'
  );
  ASSERT (v_revisit_dup ->> 'deduplicated_refresh')::boolean = true,
    'Expected identical client_visit_key to deduplicate refresh';
  ASSERT (v_revisit_dup ->> 'user_revisit_count')::integer = 1,
    'Refresh must NOT inflate user_revisit_count';

  -- 3) Second genuine revisit with a NEW client_visit_key -> user_revisit_count = 2!
  v_revisit_2 := public.record_shared_encounter(
    v_univ.id,
    ARRAY['concept_bio_symbiosis', 'concept_bio_homeostasis'],
    'random',
    NULL,
    'visit_key_m11_2'
  );
  ASSERT (v_revisit_2 ->> 'user_revisit_count')::integer = 2,
    'Expected user_revisit_count = 2 after second genuine revisit';

  -- 4) Shared Universe Passport & Participation Badges (E03)
  v_passport_a := public.get_my_universe_passport_summary(v_univ.id);
  ASSERT (v_passport_a ->> 'revisit_count')::integer = 2,
    format('Expected passport revisit_count = 2, got %s', v_passport_a ->> 'revisit_count');
  ASSERT (v_passport_a ->> 'distinct_configurations_evaluated')::integer >= 2,
    'Expected Participant A to have at least 2 distinct evaluated configurations';
  ASSERT jsonb_array_length(v_passport_a -> 'earned_badges') = 1,
    format('Expected exactly 1 earned badge (first_contact), got %s', jsonb_array_length(v_passport_a -> 'earned_badges'));
  ASSERT (v_passport_a -> 'earned_badges' -> 0 ->> 'badge_id') = 'first_contact',
    'Expected first_contact badge to be earned';

  -- Re-evaluating the same configuration again must NEVER duplicate participant_badges!
  PERFORM public.submit_shared_evaluation(
    v_univ.id,
    (v_ev_enc_a ->> 'amalgamation_version_id')::uuid,
    'potentially_novel_meaningful',
    'continue_investigating',
    4,
    'Reconsidered upon revisit.',
    false
  );
  SELECT count(*) INTO v_count
  FROM public.participant_badges
  WHERE universe_id = v_univ.id AND user_id = v_user_a;
  ASSERT v_count = 1, format('Duplicate badge awarded on re-evaluation! count=%s', v_count);

  -- 5) Outsider C MUST NOT read Participant A badges or call get_my_universe_passport_summary
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_count FROM public.participant_badges WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, format('Outsider C saw %s badge rows via RLS!', v_count);

  BEGIN
    PERFORM public.get_my_universe_passport_summary(v_univ.id);
  EXCEPTION WHEN OTHERS THEN
    v_passport_outsider_blocked := true;
  END;
  ASSERT v_passport_outsider_blocked = true, 'Outsider C was not blocked by get_my_universe_passport_summary';

  EXECUTE 'RESET ROLE';

  -- ==========================================================================
  -- MILESTONE 1.2 ("THE BUZZ AND THE BIRTH") ACCEPTANCE TESTS (B01 - B08)
  -- ==========================================================================
  DECLARE
    v_m12_enc_a jsonb;
    v_m12_enc_b jsonb;
    v_m12_amalg_id uuid;
    v_m12_ver_id uuid;
    v_m12_univ2 public.universes;
    v_m12_enc_u2 jsonb;
    v_m12_eval_a1 jsonb;
    v_m12_eval_a2 jsonb;
    v_m12_eval_b jsonb;
    v_m12_name_a jsonb;
    v_m12_name_b jsonb;
    v_m12_name_b_withdraw jsonb;
    v_m12_comment_a jsonb;
    v_m12_comment_b jsonb;
    v_m12_buzz_b_before jsonb;
    v_m12_buzz_b_after jsonb;
    v_m12_buzz_b_quarantined jsonb;
    v_m12_buzz_b_restored jsonb;
    v_m12_heartbeat_before jsonb;
    v_m12_heartbeat_after jsonb;
    v_m12_birth_1 jsonb;
    v_m12_birth_2 jsonb;
    v_m12_born_key text;
    v_m12_universe_concepts jsonb;
    v_m12_subsequent_enc jsonb;
    v_m12_audit jsonb;
    v_m12_deeplink jsonb;
    v_m12_blocked boolean;
    v_m12_birth_events integer;
  BEGIN
    -- B01: Persistent universe-specific identity (Alice & Bob encounter reversed order -> same amalgamation_id)
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_m12_enc_a := public.record_shared_encounter(
      v_univ.id,
      ARRAY['concept_phys_resonance', 'concept_mus_counterpoint'],
      'random',
      NULL,
      'm12_visit_a1'
    );
    v_m12_amalg_id := (v_m12_enc_a ->> 'amalgamation_id')::uuid;
    v_m12_ver_id := (v_m12_enc_a ->> 'amalgamation_version_id')::uuid;
    ASSERT (v_m12_enc_a ->> 'encounter_event_id') IS NOT NULL, 'Expected distinct encounter_event_id';

    -- Separate universe must produce an independent amalgamation_id for the exact same canonical pair
    v_m12_univ2 := public.create_private_universe('M1.2 Second Independent Universe', 'Divergent ecosystem', '1.0.0');
    v_m12_enc_u2 := public.record_shared_encounter(
      v_m12_univ2.id,
      ARRAY['concept_phys_resonance', 'concept_mus_counterpoint'],
      'random',
      NULL,
      'm12_visit_u2'
    );
    ASSERT (v_m12_enc_u2 ->> 'amalgamation_id')::uuid <> v_m12_amalg_id,
      'Different universes MUST maintain independent amalgamation identities';

    -- Bob encounters reversed concept order in Universe 1 -> MUST resolve to exact same amalgamation_id!
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_m12_enc_b := public.record_shared_encounter(
      v_univ.id,
      ARRAY['concept_mus_counterpoint', 'concept_phys_resonance'],
      'random',
      NULL,
      'm12_visit_b1'
    );
    ASSERT (v_m12_enc_b ->> 'amalgamation_id')::uuid = v_m12_amalg_id,
      'Reversed-order encounter by Bob must resolve to Alice''s exact universe amalgamation_id';
    ASSERT (v_m12_enc_b ->> 'reused_existing')::boolean = true,
      'Expected reused_existing = true for second participant';

    -- Alice evaluates as potentially_novel_meaningful (1st recognizer), proposes a name, and posts a comment
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_m12_eval_a1 := public.submit_shared_evaluation(
      v_univ.id,
      v_m12_ver_id,
      'potentially_novel_meaningful',
      'continue_investigating',
      4,
      'Acoustic resonance paired with polyphonic voice independence.',
      true
    );
    ASSERT (v_m12_eval_a1 ->> 'convergence_reached')::boolean = false,
      'Single participant recognition must NOT emit convergence';
    ASSERT (v_m12_eval_a1 ->> 'distinct_recognizers')::integer = 1,
      'Expected 1 distinct recognizer after Alice';

    -- Alice re-evaluating MUST NOT artificially inflate convergence!
    v_m12_eval_a2 := public.submit_shared_evaluation(
      v_univ.id,
      v_m12_ver_id,
      'potentially_novel_meaningful',
      'consider_crystallization',
      5,
      'Confirmed after reflection.',
      false
    );
    ASSERT (v_m12_eval_a2 ->> 'convergence_reached')::boolean = false,
      'Repeated evaluation by same participant MUST NOT trigger convergence';
    ASSERT (v_m12_eval_a2 ->> 'distinct_recognizers')::integer = 1,
      'Repeated evaluation by same participant MUST keep distinct_recognizers = 1';

    v_m12_name_a := public.propose_amalgamation_name(
      v_univ.id,
      v_m12_amalg_id,
      'Resonant Counterpoint',
      'Captures coupled harmonic interference across independent melodic lines.'
    );
    ASSERT (v_m12_name_a ->> 'proposed_name') = 'Resonant Counterpoint', 'Expected proposed name saved';

    v_m12_comment_a := public.post_amalgamation_comment(
      v_univ.id,
      v_m12_amalg_id,
      'Worth exploring sympathetic string acoustics in Baroque counterpoint.',
      v_m12_ver_id
    );
    ASSERT (v_m12_comment_a ->> 'id') IS NOT NULL, 'Expected Alice comment persisted';

    -- B04 & B05 Blindness: Before Bob evaluates, Alice's comment, peer name, and convergence MUST stay concealed!
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    SELECT count(*) INTO v_count
    FROM public.amalgamation_comments
    WHERE amalgamation_id = v_m12_amalg_id;
    ASSERT v_count = 0, format('Bob saw %s comments via direct RLS before evaluating!', v_count);

    SELECT count(*) INTO v_count
    FROM public.proposed_names
    WHERE amalgamation_id = v_m12_amalg_id;
    ASSERT v_count = 0, format('Bob saw %s peer proposed names via direct RLS before evaluating!', v_count);

    -- Bob CAN propose his OWN name before evaluating without seeing Alice's!
    v_m12_name_b := public.propose_amalgamation_name(
      v_univ.id,
      v_m12_amalg_id,
      'Harmonic Loom',
      'Independent naming impression before seeing peers.'
    );
    v_m12_buzz_b_before := public.get_amalgamation_buzz_detail(v_univ.id, v_m12_amalg_id);
    ASSERT (v_m12_buzz_b_before ->> 'unlocked')::boolean = false,
      'Buzz detail must remain locked for Bob before evaluation';
    ASSERT jsonb_array_length(v_m12_buzz_b_before -> 'comments') = 0,
      'Comments must be empty before Bob evaluates';
    ASSERT jsonb_array_length(v_m12_buzz_b_before -> 'proposed_names') = 0,
      'Peer proposed names must stay concealed before Bob evaluates';
    ASSERT jsonb_array_length(v_m12_buzz_b_before -> 'my_proposed_names') = 1,
      'Bob must still see his own independently proposed name';

    -- Bob CANNOT post a comment before evaluating!
    v_m12_blocked := false;
    BEGIN
      PERFORM public.post_amalgamation_comment(v_univ.id, v_m12_amalg_id, 'Premature comment', v_m12_ver_id);
    EXCEPTION WHEN OTHERS THEN
      v_m12_blocked := true;
    END;
    ASSERT v_m12_blocked = true, 'Bob was allowed to comment before evaluating!';

    -- Heartbeat check before Bob evaluates: masks outcome-revealing summary!
    v_m12_heartbeat_before := public.get_universe_activity_since(v_univ.id, NULL, 50);
    ASSERT (v_m12_heartbeat_before ->> 'unread_count')::integer > 0,
      'Bob should have unread activity from Alice';

    -- Bob independently evaluates as potentially_novel_meaningful -> CONVERGENCE REACHED!
    v_m12_eval_b := public.submit_shared_evaluation(
      v_univ.id,
      v_m12_ver_id,
      'potentially_novel_meaningful',
      'consider_crystallization',
      5,
      'Independently see strong generative potential here.',
      false
    );
    ASSERT (v_m12_eval_b ->> 'convergence_reached')::boolean = true,
      'Second independent recognizer MUST emit convergence_reached = true';
    ASSERT (v_m12_eval_b ->> 'distinct_recognizers')::integer = 2,
      'Expected distinct_recognizers = 2';

    -- Now Buzz detail unlocks BOTH names, Alice's comment, and review_ready = true!
    v_m12_buzz_b_after := public.get_amalgamation_buzz_detail(v_univ.id, v_m12_amalg_id);
    ASSERT (v_m12_buzz_b_after ->> 'unlocked')::boolean = true, 'Buzz detail must unlock after Bob evaluates';
    ASSERT jsonb_array_length(v_m12_buzz_b_after -> 'proposed_names') = 2,
      format('Expected 2 proposed names after unlock, got %s', jsonb_array_length(v_m12_buzz_b_after -> 'proposed_names'));
    ASSERT jsonb_array_length(v_m12_buzz_b_after -> 'comments') = 1,
      'Expected Alice comment visible after unlock';
    ASSERT (v_m12_buzz_b_after -> 'convergence' ->> 'review_ready')::boolean = true,
      'Expected review_ready = true once 2 distinct participants independently recognized potential';

    -- Bob posts a comment and withdraws a temporary proposed name (retaining naming history!)
    v_m12_comment_b := public.post_amalgamation_comment(
      v_univ.id,
      v_m12_amalg_id,
      'Agree the acoustic interference mechanism is fascinating to model.',
      v_m12_ver_id
    );
    v_m12_name_b_withdraw := public.withdraw_proposed_name(v_univ.id, (v_m12_name_b ->> 'id')::uuid);
    ASSERT (v_m12_name_b_withdraw ->> 'status') = 'withdrawn', 'Withdrawn name must keep status=withdrawn in history';

    -- Deep link resolver works for Bob in Universe 1
    v_m12_deeplink := public.get_shared_amalgamation_by_id(v_univ.id, v_m12_amalg_id);
    ASSERT (v_m12_deeplink ->> 'amalgamation_id')::uuid = v_m12_amalg_id, 'Deep link must resolve exact amalgamation';

    -- Unauthorized actions by ordinary participant Bob MUST FAIL (birth & moderation)
    v_m12_blocked := false;
    BEGIN
      PERFORM public.approve_conceptual_birth(
        v_univ.id,
        v_m12_amalg_id,
        (v_m12_name_a ->> 'id')::uuid,
        'Unauthorized birth attempt by participant.',
        'music',
        'Should fail'
      );
    EXCEPTION WHEN OTHERS THEN
      v_m12_blocked := true;
    END;
    ASSERT v_m12_blocked = true, 'Ordinary participant Bob MUST NOT authorize conceptual birth';

    v_m12_blocked := false;
    BEGIN
      PERFORM public.moderate_shared_content(
        v_univ.id,
        'comment',
        (v_m12_comment_a ->> 'id')::uuid,
        'quarantine',
        'Unauthorized moderation'
      );
    EXCEPTION WHEN OTHERS THEN
      v_m12_blocked := true;
    END;
    ASSERT v_m12_blocked = true, 'Ordinary participant Bob MUST NOT quarantine content';

    -- Bob reports a comment (allowed for evaluated member)
    PERFORM public.report_shared_content(
      v_univ.id,
      'comment',
      (v_m12_comment_a ->> 'id')::uuid,
      'other',
      'Testing stewardship report flow'
    );

    -- Outsider C (Mallory) MUST be completely isolated from Universe 1 deep links, comments, names, heartbeat, concepts!
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    SELECT count(*) INTO v_count FROM public.amalgamation_comments WHERE universe_id = v_univ.id;
    ASSERT v_count = 0, 'Outsider C saw private comments!';
    SELECT count(*) INTO v_count FROM public.proposed_names WHERE universe_id = v_univ.id;
    ASSERT v_count = 0, 'Outsider C saw private proposed names!';
    SELECT count(*) INTO v_count FROM public.conceptual_births WHERE universe_id = v_univ.id;
    ASSERT v_count = 0, 'Outsider C saw private conceptual births!';
    SELECT count(*) INTO v_count FROM public.moderation_audit_log WHERE universe_id = v_univ.id;
    ASSERT v_count = 0, 'Outsider C saw moderation audit log!';

    v_m12_blocked := false;
    BEGIN
      PERFORM public.get_shared_amalgamation_by_id(v_univ.id, v_m12_amalg_id);
    EXCEPTION WHEN OTHERS THEN
      v_m12_blocked := true;
    END;
    ASSERT v_m12_blocked = true, 'Outsider C was not blocked on cross-universe deep link!';

    -- Alice (Owner) checks incremental heartbeat, quarantines & restores Bob's comment, and approves Conceptual Birth!
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_m12_heartbeat_after := public.get_universe_activity_since(v_univ.id, NULL, 50);
    ASSERT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_m12_heartbeat_after -> 'events') ev
      WHERE ev ->> 'event_type' = 'convergence_reached'
        AND ev ->> 'sound_cue' = 'convergence'
    ), 'Expected convergence_reached event with convergence sound cue in Alice heartbeat';

    -- B08 Quarantine -> hidden from Bob's reads -> Restore -> visible again!
    PERFORM public.moderate_shared_content(
      v_univ.id,
      'comment',
      (v_m12_comment_b ->> 'id')::uuid,
      'quarantine',
      'Temporary quarantine test'
    );

    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    v_m12_buzz_b_quarantined := public.get_amalgamation_buzz_detail(v_univ.id, v_m12_amalg_id);
    ASSERT jsonb_array_length(v_m12_buzz_b_quarantined -> 'comments') = 1,
      'Quarantined comment MUST be hidden from normal participant reads';

    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.moderate_shared_content(
      v_univ.id,
      'comment',
      (v_m12_comment_b ->> 'id')::uuid,
      'restore',
      'Verified legitimate academic discussion'
    );

    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    v_m12_buzz_b_restored := public.get_amalgamation_buzz_detail(v_univ.id, v_m12_amalg_id);
    ASSERT jsonb_array_length(v_m12_buzz_b_restored -> 'comments') = 2,
      'Restored comment MUST reappear in participant reads';

    -- B07 Authorized Conceptual Birth (Transactional & Idempotent)
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_m12_birth_1 := public.approve_conceptual_birth(
      v_univ.id,
      v_m12_amalg_id,
      (v_m12_name_a ->> 'id')::uuid,
      'An emergent compositional principle uniting physical acoustic resonance with independent polyphonic voice leading.',
      'music',
      'Admitted after independent convergence and review.'
    );
    ASSERT (v_m12_birth_1 ->> 'already_born')::boolean = false, 'First birth must create new concept';
    v_m12_born_key := v_m12_birth_1 ->> 'born_concept_stable_key';
    ASSERT v_m12_born_key LIKE 'born_%', 'Born concept must receive a stable key';

    -- Idempotency: second call returns already_born=true and does NOT emit duplicate birth event!
    v_m12_birth_2 := public.approve_conceptual_birth(
      v_univ.id,
      v_m12_amalg_id,
      (v_m12_name_a ->> 'id')::uuid,
      'Duplicate attempt',
      'music',
      'Should be idempotent'
    );
    ASSERT (v_m12_birth_2 ->> 'already_born')::boolean = true, 'Second birth call must be idempotent';
    ASSERT (v_m12_birth_2 ->> 'born_concept_id') = (v_m12_birth_1 ->> 'born_concept_id'),
      'Idempotent birth must return the exact same born_concept_id';

    -- Verify exactly 1 conceptual_birth event exists (via RPC for authenticated member AND table check as owner)
    v_m12_heartbeat_after := public.get_universe_activity_since(v_univ.id, NULL, 60);
    SELECT count(*) INTO v_m12_birth_events
    FROM jsonb_array_elements(v_m12_heartbeat_after -> 'events') ev
    WHERE ev ->> 'event_type' = 'conceptual_birth'
      AND (ev ->> 'amalgamation_id')::uuid = v_m12_amalg_id
      AND ev ->> 'sound_cue' = 'birth';
    ASSERT v_m12_birth_events = 1, format('Expected exactly 1 birth event via RPC, got %s', v_m12_birth_events);

    EXECUTE 'RESET ROLE';
    SELECT count(*) INTO v_m12_birth_events
    FROM public.activity_events
    WHERE universe_id = v_univ.id
      AND amalgamation_id = v_m12_amalg_id
      AND event_type = 'conceptual_birth';
    ASSERT v_m12_birth_events = 1, format('Expected exactly 1 birth event in activity_events, got %s', v_m12_birth_events);
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    -- Verify born concept is strictly universe-scoped (NOT promoted to global seed bank!)
    SELECT count(*) INTO v_count
    FROM public.concepts
    WHERE stable_key = v_m12_born_key AND universe_id IS NULL;
    ASSERT v_count = 0, 'Born concept MUST NOT be promoted into the global seed bank!';

    -- Audit log has approve_birth, quarantine, and restore entries
    v_m12_audit := public.list_moderation_audit_log(v_univ.id, 20);
    ASSERT jsonb_array_length(v_m12_audit) >= 3, 'Expected >= 3 moderation audit entries';

    -- Bob lists universe concepts -> sees born concept -> pairs it in a SUBSEQUENT ENCOUNTER!
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_m12_universe_concepts := public.list_universe_concepts(v_univ.id);
    ASSERT jsonb_array_length(v_m12_universe_concepts) >= 1,
      'Bob must see newly born concept in list_universe_concepts';

    v_m12_subsequent_enc := public.record_shared_encounter(
      v_univ.id,
      ARRAY[v_m12_born_key, 'concept_cs_feedback_loop'],
      'random',
      NULL,
      'm12_born_reuse_1'
    );
    ASSERT (v_m12_subsequent_enc ->> 'amalgamation_id') IS NOT NULL,
      'Newly born concept MUST be usable in subsequent universe encounters!';

    EXECUTE 'RESET ROLE';
  END;

  -- ==========================================================================
  -- Milestone 1.2 Adversarial Epistemic-Independence & Realtime Security Suite
  --   S1: Direct table access bypass on public.activity_events blocked (42501)
  --   S2: Forged birth, convergence, recognition, pulse & pioneer inserts blocked
  --   S3: Realtime publication excludes raw activity_events; publishes only
  --       sanitized universe_heartbeat_pulses with zero target/verdict columns
  --   S4: Pre-evaluation target/actor/outcome masking in get_universe_activity_since
  --       for recognition_recorded & convergence_reached, with unmasking only
  --       after independent evaluation, while preserving all 3 acoustic cues
  -- ==========================================================================
  DECLARE
    v_user_d uuid := gen_random_uuid();
    v_invite_d jsonb;
    v_blind_enc jsonb;
    v_blind_amalg_id uuid;
    v_blind_ver_id uuid;
    v_blind_key text;
    v_d_heartbeat_before jsonb;
    v_d_heartbeat_after jsonb;
    v_denied boolean := false;
    v_bad_cols integer := 0;
    v_pulse_count integer := 0;
    v_leaked_events integer := 0;
    v_masked_recog_count integer := 0;
    v_masked_conv_count integer := 0;
    v_unmasked_after_count integer := 0;
    v_birth_visible_count integer := 0;
  BEGIN
    -- Provision 3rd universe member D (un-evaluated blind observer)
    EXECUTE 'RESET ROLE';
    INSERT INTO auth.users (id, email, raw_user_meta_data, is_anonymous)
    VALUES (v_user_d, 'david@example.edu', '{"display_name":"David Observer"}', false);
    INSERT INTO public.profiles (id, display_name, is_anonymous)
    VALUES (v_user_d, 'David Observer', false)
    ON CONFLICT (id) DO NOTHING;

    -- Owner A invites D into v_univ and starts a fresh configuration A_blind
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_invite_d := public.create_universe_invitation(v_univ.id, 'participant', 2, 24, 'Blind Observer Invite');
    v_blind_enc := public.record_shared_encounter(
      v_univ.id,
      ARRAY['concept_phys_entropy', 'concept_phys_buoyancy'],
      'random',
      NULL,
      'sec_blind_a1'
    );
    v_blind_amalg_id := (v_blind_enc ->> 'amalgamation_id')::uuid;
    v_blind_ver_id := (v_blind_enc ->> 'amalgamation_version_id')::uuid;
    v_blind_key := v_blind_enc ->> 'canonical_concept_key';

    -- Alice recognizes A_blind (emits recognition_recorded), proposes a name, and comments
    PERFORM public.submit_shared_evaluation(
      v_univ.id,
      v_blind_ver_id,
      'potentially_novel_meaningful',
      'continue_investigating',
      5,
      'Mutualistic commons governance dynamics.',
      true
    );
    PERFORM public.propose_amalgamation_name(
      v_univ.id,
      v_blind_amalg_id,
      'Symbiotic Commons',
      'Captures biological mutualism applied to shared resource stewardship.'
    );
    PERFORM public.post_amalgamation_comment(
      v_univ.id,
      v_blind_amalg_id,
      'Strong structural parallel to Ostrom polycentric governance.',
      v_blind_ver_id
    );

    -- Bob independently recognizes A_blind (emits convergence_reached!)
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    PERFORM public.submit_shared_evaluation(
      v_univ.id,
      v_blind_ver_id,
      'potentially_novel_meaningful',
      'consider_crystallization',
      5,
      'Independently converged on novel institutional mutualism.',
      false
    );

    -- David joins v_univ (valid authenticated member who has NOT evaluated A_blind!)
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', v_user_d::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.accept_universe_invitation(v_invite_d ->> 'token');

    -- S1: Direct SELECT bypass on public.activity_events MUST fail with insufficient_privilege
    v_denied := false;
    BEGIN
      PERFORM * FROM public.activity_events WHERE universe_id = v_univ.id;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    ASSERT v_denied = true, 'ADVERSARIAL BREACH (S1): Authenticated member read public.activity_events directly!';

    -- S2a: Direct INSERT forging conceptual_birth on activity_events MUST fail
    v_denied := false;
    BEGIN
      INSERT INTO public.activity_events (
        universe_id, actor_user_id, event_type, amalgamation_id,
        canonical_concept_key, summary, metadata
      ) VALUES (
        v_univ.id, v_user_d, 'conceptual_birth', v_blind_amalg_id,
        v_blind_key, 'Forged Conceptual Birth', jsonb_build_object('sound_cue', 'birth')
      );
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    ASSERT v_denied = true, 'ADVERSARIAL BREACH (S2a): Member forged conceptual_birth into activity_events!';

    -- S2b: Direct INSERT forging convergence_reached on activity_events MUST fail
    v_denied := false;
    BEGIN
      INSERT INTO public.activity_events (
        universe_id, actor_user_id, event_type, amalgamation_id,
        canonical_concept_key, summary, metadata
      ) VALUES (
        v_univ.id, v_user_d, 'convergence_reached', v_blind_amalg_id,
        v_blind_key, 'Forged Convergence', jsonb_build_object('sound_cue', 'convergence', 'distinct_recognizers_reached', 99)
      );
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    ASSERT v_denied = true, 'ADVERSARIAL BREACH (S2b): Member forged convergence_reached into activity_events!';

    -- S2c: Direct INSERT forging recognition_recorded on activity_events MUST fail
    v_denied := false;
    BEGIN
      INSERT INTO public.activity_events (
        universe_id, actor_user_id, event_type, amalgamation_id,
        canonical_concept_key, summary, metadata
      ) VALUES (
        v_univ.id, v_user_d, 'recognition_recorded', v_blind_amalg_id,
        v_blind_key, 'Forged Recognition', jsonb_build_object('sound_cue', 'recognition')
      );
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    ASSERT v_denied = true, 'ADVERSARIAL BREACH (S2c): Member forged recognition_recorded into activity_events!';

    -- S2d: Direct INSERT forging sanitized Realtime pulse on universe_heartbeat_pulses MUST fail
    v_denied := false;
    BEGIN
      INSERT INTO public.universe_heartbeat_pulses (universe_id, pulse_kind, sound_cue)
      VALUES (v_univ.id, 'birth', 'birth');
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    ASSERT v_denied = true, 'ADVERSARIAL BREACH (S2d): Member forged a Realtime pulse into universe_heartbeat_pulses!';

    -- S2e: Direct INSERT forging verified pioneer_proposals MUST fail
    v_denied := false;
    BEGIN
      INSERT INTO public.pioneer_proposals (
        universe_id, amalgamation_id, amalgamation_version_id, canonical_concept_key,
        proposer_user_id, is_verified_universe_first, rationale
      ) VALUES (
        v_univ.id, v_blind_amalg_id, v_blind_ver_id, v_blind_key,
        v_user_d, true, 'Forged pioneer claim'
      );
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    ASSERT v_denied = true, 'ADVERSARIAL BREACH (S2e): Member forged a verified pioneer proposal!';

    -- S2f: Direct INSERT forging conceptual_births MUST fail
    v_denied := false;
    BEGIN
      INSERT INTO public.conceptual_births (
        universe_id, amalgamation_id, amalgamation_version_id, canonical_concept_key,
        born_concept_id, accepted_name, definition, discipline_id, approved_by
      ) VALUES (
        v_univ.id, v_blind_amalg_id, v_blind_ver_id, v_blind_key,
        gen_random_uuid(), 'Forged Birth', 'Forged definition bypassing governance.', 'custom', v_user_d
      );
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    ASSERT v_denied = true, 'ADVERSARIAL BREACH (S2f): Member forged a conceptual_births row!';

    -- S3: Realtime publication & sanitized pulse verification
    -- Member D CAN read sanitized pulses in own universe (proving Realtime RLS visibility works!)
    SELECT count(*) INTO v_pulse_count
    FROM public.universe_heartbeat_pulses
    WHERE universe_id = v_univ.id
      AND sound_cue IN ('recognition', 'convergence', 'birth');
    ASSERT v_pulse_count >= 3,
      format('Expected >= 3 sanitized Realtime pulses (recognition/convergence/birth) visible to member D, got %s', v_pulse_count);

    -- Verify all 3 original acoustic cues are represented in universe_heartbeat_pulses
    ASSERT EXISTS (SELECT 1 FROM public.universe_heartbeat_pulses WHERE universe_id = v_univ.id AND sound_cue = 'recognition'),
      'Missing recognition acoustic cue pulse in universe_heartbeat_pulses';
    ASSERT EXISTS (SELECT 1 FROM public.universe_heartbeat_pulses WHERE universe_id = v_univ.id AND sound_cue = 'convergence'),
      'Missing convergence acoustic cue pulse in universe_heartbeat_pulses';
    ASSERT EXISTS (SELECT 1 FROM public.universe_heartbeat_pulses WHERE universe_id = v_univ.id AND sound_cue = 'birth'),
      'Missing birth acoustic cue pulse in universe_heartbeat_pulses';

    -- Check catalog metadata as owner: no raw activity_events policies, no raw activity_events in supabase_realtime,
    -- universe_heartbeat_pulses IS in supabase_realtime and has ZERO target/verdict/actor/metadata columns!
    EXECUTE 'RESET ROLE';
    ASSERT NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'activity_events'
        AND policyname IN ('activity_events_select_member', 'activity_events_insert_self')
    ), 'ADVERSARIAL BREACH (S1): Legacy permissive activity_events RLS policies still exist!';

    ASSERT NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'activity_events'
    ), 'ADVERSARIAL BREACH (S3): Raw public.activity_events is STILL published in supabase_realtime!';

    ASSERT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'universe_heartbeat_pulses'
    ), 'Expected sanitized public.universe_heartbeat_pulses to be registered in supabase_realtime!';

    SELECT count(*) INTO v_bad_cols
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'universe_heartbeat_pulses'
      AND column_name NOT IN ('id', 'universe_id', 'pulse_kind', 'sound_cue', 'server_recorded_at');
    ASSERT v_bad_cols = 0,
      format('ADVERSARIAL BREACH (S3): universe_heartbeat_pulses contains %s unexpected columns!', v_bad_cols);

    -- S4: Pre-evaluation target/actor/outcome leakage check in get_universe_activity_since for David
    PERFORM set_config('request.jwt.claim.sub', v_user_d::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_d_heartbeat_before := public.get_universe_activity_since(v_univ.id, NULL, 60);

    -- Zero events for un-evaluated configurations may reveal A_blind's amalgamation_id,
    -- canonical_concept_key, proposed name, or raw metadata!
    SELECT count(*) INTO v_leaked_events
    FROM jsonb_array_elements(v_d_heartbeat_before -> 'events') ev
    WHERE ev ->> 'event_type' IN (
            'recognition_recorded',
            'convergence_reached',
            'pioneer_proposal_recorded',
            'evaluation_recorded',
            'name_proposed',
            'comment_posted',
            'evidence_submitted',
            'evidence_reported'
          )
      AND (
        ev ->> 'amalgamation_id' IS NOT NULL
        OR ev ->> 'amalgamation_version_id' IS NOT NULL
        OR ev ->> 'canonical_concept_key' IS NOT NULL
        OR ev ->> 'actor_user_id' IS NOT NULL
        OR ev ->> 'target_user_id' IS NOT NULL
        OR (ev -> 'metadata') IS NOT NULL
        OR COALESCE((ev ->> 'target_masked')::boolean, false) = false
        OR position('Symbiotic Commons' in COALESCE(ev ->> 'summary', '')) > 0
        OR position(v_blind_key in COALESCE(ev ->> 'summary', '')) > 0
      );
    ASSERT v_leaked_events = 0,
      format('ADVERSARIAL BREACH (S4): %s pre-evaluation events leaked target/actor/metadata to un-evaluated member David!', v_leaked_events);

    -- Yet universe-level recognition AND convergence announcements + acoustic cues ARE preserved!
    SELECT count(*) INTO v_masked_recog_count
    FROM jsonb_array_elements(v_d_heartbeat_before -> 'events') ev
    WHERE ev ->> 'event_type' = 'recognition_recorded'
      AND ev ->> 'sound_cue' = 'recognition'
      AND ev ->> 'amalgamation_id' IS NULL
      AND (ev ->> 'target_masked')::boolean = true;
    ASSERT v_masked_recog_count >= 1,
      'Expected masked universe-level recognition_recorded event with recognition sound_cue for David';

    SELECT count(*) INTO v_masked_conv_count
    FROM jsonb_array_elements(v_d_heartbeat_before -> 'events') ev
    WHERE ev ->> 'event_type' = 'convergence_reached'
      AND ev ->> 'sound_cue' = 'convergence'
      AND ev ->> 'amalgamation_id' IS NULL
      AND (ev ->> 'target_masked')::boolean = true;
    ASSERT v_masked_conv_count >= 1,
      'Expected masked universe-level convergence_reached event with convergence sound_cue for David';

    -- Admitted conceptual_birth IS visible with target + birth cue even to David!
    SELECT count(*) INTO v_birth_visible_count
    FROM jsonb_array_elements(v_d_heartbeat_before -> 'events') ev
    WHERE ev ->> 'event_type' = 'conceptual_birth'
      AND ev ->> 'sound_cue' = 'birth'
      AND ev ->> 'amalgamation_id' IS NOT NULL
      AND (ev ->> 'target_masked')::boolean = false;
    ASSERT v_birth_visible_count = 1,
      format('Expected admitted conceptual_birth to remain visible with birth cue for David, got %s', v_birth_visible_count);

    -- Now David independently evaluates A_blind -> events for A_blind immediately unmask!
    PERFORM public.submit_shared_evaluation(
      v_univ.id,
      v_blind_ver_id,
      'insufficient_information',
      'continue_investigating',
      3,
      'Interesting analogy; needs further boundary conditions.',
      false
    );

    v_d_heartbeat_after := public.get_universe_activity_since(v_univ.id, NULL, 60);
    SELECT count(*) INTO v_unmasked_after_count
    FROM jsonb_array_elements(v_d_heartbeat_after -> 'events') ev
    WHERE ev ->> 'event_type' IN ('recognition_recorded', 'convergence_reached')
      AND (ev ->> 'amalgamation_id')::uuid = v_blind_amalg_id
      AND ev ->> 'canonical_concept_key' = v_blind_key
      AND (ev ->> 'caller_has_evaluated')::boolean = true
      AND (ev ->> 'target_masked')::boolean = false;
    ASSERT v_unmasked_after_count >= 2,
      format('Expected recognition & convergence events for A_blind to unmask after David evaluates, got %s', v_unmasked_after_count);

    EXECUTE 'RESET ROLE';
  END;

  RAISE NOTICE 'ALL MILESTONE 1 + 1.1 + 1.2 + ADVERSARIAL EPISTEMIC-INDEPENDENCE SECURITY ASSERTIONS PASSED!';
END;
$$;

ROLLBACK;
