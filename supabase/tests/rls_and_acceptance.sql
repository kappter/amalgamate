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

  SELECT count(*) INTO v_count
  FROM public.activity_events ae
  LEFT JOIN public.notification_read_states nrs
    ON nrs.activity_event_id = ae.id AND nrs.user_id = v_user_a
  WHERE ae.universe_id = v_univ.id
    AND ae.target_user_id = v_user_a
    AND ae.actor_user_id = v_user_b
    AND nrs.id IS NULL;
  ASSERT v_count >= 2, format('Expected unread notifications for A from B (join + evaluation), got %s', v_count);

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
  SELECT count(*) INTO v_count FROM public.activity_events WHERE universe_id = v_univ.id;
  ASSERT v_count = 0, 'SECURITY BREACH: Outsider C read activity events!';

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
  RAISE NOTICE 'ALL MILESTONE 1 + 1.1 POSTGRESQL MIGRATION, RLS, SECURITY, EVIDENCE, REVISITS & BADGE ASSERTIONS PASSED!';
END;
$$;

ROLLBACK;
