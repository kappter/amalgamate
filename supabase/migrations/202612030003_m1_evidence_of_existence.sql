-- ============================================================================
-- Amalgamator — Milestone 1 Addendum: Evidence of Existence
-- Migration 0003: Dedicated Evidence Tables, URL/SSRF Guards, RLS & RPCs
--
-- Security & Epistemic Guarantees Enforced at PostgreSQL Layer:
--   1. Dedicated `existence_evidence` and `evidence_reports` tables with full
--      universe tenant isolation and Row-Level Security (RLS).
--   2. Strict HTTPS-only external URL validation rejecting unsafe protocols
--      (http, javascript, data, file, vbscript, blob), embedded credentials,
--      control/XSS characters, localhost, private RFC1918/RFC4193 ranges,
--      link-local / cloud metadata IPs (169.254.169.254), and non-public hosts.
--   3. Epistemic independence (blind-until-evaluated): collective evidence for
--      an amalgamation is unreadable via BOTH RPCs and direct RLS SELECT until
--      the participant has recorded their own independent evaluation on that
--      canonical configuration (contributors can always view their own records).
--   4. Explicit distinction between `user_submitted` and `independently_verified`
--      evidence: participants cannot self-verify submissions; a submitted URL
--      never automatically establishes evaluation validity.
--   5. Immutable submission history (no participant hard deletes) plus
--      structured participant reporting for broken, irrelevant, or misleading
--      sources.
--   6. Zero image downloading, uploading, caching, or binary storage in DB.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SQL-Level External HTTPS & Anti-SSRF URL Validation Helpers
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.extract_https_hostname(p_url text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_trimmed text;
  v_rest text;
  v_authority text;
  v_host text;
BEGIN
  IF p_url IS NULL THEN
    RETURN NULL;
  END IF;

  v_trimmed := btrim(p_url);
  IF v_trimmed !~* '^https://' THEN
    RETURN NULL;
  END IF;

  v_rest := substr(v_trimmed, 9);
  -- Extract authority before first /, ?, or #
  v_authority := split_part(split_part(split_part(v_rest, '/', 1), '?', 1), '#', 1);
  IF v_authority = '' THEN
    RETURN NULL;
  END IF;

  -- Reject embedded credentials (user:pass@host) or brackets (IPv6 literals)
  IF position('@' IN v_authority) > 0
     OR position('[' IN v_authority) > 0
     OR position(']' IN v_authority) > 0 THEN
    RETURN NULL;
  END IF;

  -- Strip optional port if present (only allow standard 443 if specified)
  IF position(':' IN v_authority) > 0 THEN
    IF split_part(v_authority, ':', 2) <> '443'
       OR array_length(string_to_array(v_authority, ':'), 1) <> 2 THEN
      RETURN NULL;
    END IF;
    v_host := lower(split_part(v_authority, ':', 1));
  ELSE
    v_host := lower(v_authority);
  END IF;

  RETURN NULLIF(v_host, '');
END;
$$;

CREATE OR REPLACE FUNCTION public.is_safe_external_https_url(p_url text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_trimmed text;
  v_host text;
  v_octets text[];
  v_o1 integer;
  v_o2 integer;
BEGIN
  IF p_url IS NULL THEN
    RETURN false;
  END IF;

  v_trimmed := btrim(p_url);

  -- Length bounds
  IF char_length(v_trimmed) < 12 OR char_length(v_trimmed) > 2048 THEN
    RETURN false;
  END IF;

  -- Strictly require https:// scheme (rejects http:, javascript:, data:, vbscript:, file:, blob:, ftp:, //)
  IF v_trimmed !~* '^https://' THEN
    RETURN false;
  END IF;

  -- Reject whitespace, ASCII control chars, backslashes, and HTML/XSS quote delimiters
  IF v_trimmed ~ E'[\\x00-\\x20\\x7F<>\"''`\\\\]' THEN
    RETURN false;
  END IF;

  v_host := public.extract_https_hostname(v_trimmed);
  IF v_host IS NULL OR char_length(v_host) > 253 THEN
    RETURN false;
  END IF;

  -- Reject localhost, internal, local, and cloud metadata hostnames
  IF v_host IN ('localhost', 'localhost.localdomain', 'metadata', 'metadata.google.internal', 'instance-data')
     OR v_host ~ '\.(localhost|local|internal|localdomain|home\.arpa|lan|corp|intranet)$' THEN
    RETURN false;
  END IF;

  -- Reject raw IPv4 literals (and specifically block loopback, RFC1918, link-local, CGNAT, 0.0.0.0/8)
  IF v_host ~ '^[0-9]+(\.[0-9]+){1,3}$' THEN
    v_octets := string_to_array(v_host, '.');
    IF array_length(v_octets, 1) = 4 THEN
      v_o1 := v_octets[1]::integer;
      v_o2 := v_octets[2]::integer;
      IF v_o1 IN (0, 10, 127)
         OR (v_o1 = 169 AND v_o2 = 254)
         OR (v_o1 = 172 AND v_o2 BETWEEN 16 AND 31)
         OR (v_o1 = 192 AND v_o2 = 168)
         OR (v_o1 = 100 AND v_o2 BETWEEN 64 AND 127) THEN
        RETURN false;
      END IF;
    END IF;
    -- Also reject all bare numeric/IPv4 literals to eliminate SSRF & IP-obfuscation vectors
    RETURN false;
  END IF;

  -- Reject hex / octal single-label or obfuscated numeric hostnames (require valid DNS labels + alphabetic TLD)
  IF v_host !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$' THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Table 19: Existence Evidence (dedicated append-only evidence records)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.existence_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  amalgamation_id uuid NOT NULL REFERENCES public.amalgamations(id) ON DELETE CASCADE,
  amalgamation_version_id uuid NOT NULL REFERENCES public.amalgamation_versions(id) ON DELETE CASCADE,
  canonical_concept_key text NOT NULL,
  evaluation_id uuid REFERENCES public.evaluations(id) ON DELETE SET NULL,
  contributor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  artifact_name text NOT NULL,
  source_url text NOT NULL,
  source_domain text NOT NULL,
  thumbnail_url text,
  explanation text NOT NULL,
  attribution_label text,
  preview_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  verification_status text NOT NULL DEFAULT 'user_submitted',
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  verification_note text,
  is_imported boolean NOT NULL DEFAULT false,
  import_fingerprint text,
  original_recorded_at timestamptz,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT existence_evidence_artifact_len CHECK (char_length(btrim(artifact_name)) BETWEEN 2 AND 160),
  CONSTRAINT existence_evidence_source_url_safe CHECK (public.is_safe_external_https_url(source_url)),
  CONSTRAINT existence_evidence_thumbnail_url_safe CHECK (
    thumbnail_url IS NULL OR public.is_safe_external_https_url(thumbnail_url)
  ),
  CONSTRAINT existence_evidence_explanation_len CHECK (char_length(btrim(explanation)) BETWEEN 5 AND 2000),
  CONSTRAINT existence_evidence_attribution_len CHECK (
    attribution_label IS NULL OR char_length(btrim(attribution_label)) <= 160
  ),
  CONSTRAINT existence_evidence_verification_status_check CHECK (
    verification_status IN ('user_submitted', 'independently_verified', 'disputed')
  ),
  CONSTRAINT existence_evidence_verification_audit_check CHECK (
    (verification_status = 'user_submitted' AND verified_by IS NULL AND verified_at IS NULL)
    OR (verification_status IN ('independently_verified', 'disputed') AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
  ),
  CONSTRAINT existence_evidence_no_self_verify CHECK (
    verified_by IS NULL OR verified_by <> contributor_user_id
  ),
  CONSTRAINT existence_evidence_imported_not_verified CHECK (
    NOT (is_imported = true AND verification_status = 'independently_verified')
  ),
  CONSTRAINT existence_evidence_preview_metadata_obj CHECK (jsonb_typeof(preview_metadata) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_existence_evidence_universe_canonical
  ON public.existence_evidence(universe_id, canonical_concept_key, server_recorded_at ASC);
CREATE INDEX IF NOT EXISTS idx_existence_evidence_amalgamation
  ON public.existence_evidence(amalgamation_id, server_recorded_at ASC);
CREATE INDEX IF NOT EXISTS idx_existence_evidence_evaluation
  ON public.existence_evidence(evaluation_id)
  WHERE evaluation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_existence_evidence_contributor
  ON public.existence_evidence(universe_id, contributor_user_id, server_recorded_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_existence_evidence_import_dedup
  ON public.existence_evidence(universe_id, import_fingerprint)
  WHERE import_fingerprint IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Table 20: Evidence Reports (broken, irrelevant, misleading, unsafe/spam)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.evidence_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  evidence_id uuid NOT NULL REFERENCES public.existence_evidence(id) ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  details text,
  server_recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT evidence_reports_reason_check CHECK (
    reason IN ('broken_link', 'irrelevant', 'misleading', 'unsafe_or_spam')
  ),
  CONSTRAINT evidence_reports_details_len CHECK (
    details IS NULL OR char_length(btrim(details)) <= 1000
  ),
  CONSTRAINT evidence_reports_unique_user_reason UNIQUE (evidence_id, reporter_user_id, reason)
);

CREATE INDEX IF NOT EXISTS idx_evidence_reports_evidence
  ON public.evidence_reports(evidence_id, server_recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_evidence_reports_universe
  ON public.evidence_reports(universe_id, server_recorded_at DESC);

-- ----------------------------------------------------------------------------
-- 4. Extend Activity Events Types (neutral, non-leaking event metadata)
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
      'evidence_submitted',
      'evidence_reported'
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Enable Row-Level Security & Grants on New Tables
-- ----------------------------------------------------------------------------

ALTER TABLE public.existence_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_reports ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.existence_evidence TO authenticated;
GRANT SELECT, INSERT ON public.evidence_reports TO authenticated;

-- Epistemic Independence Policy on existence_evidence:
-- Universe members may read their OWN evidence rows at any time, OR read
-- collective universe evidence ONLY AFTER they have recorded at least one
-- independent evaluation on the same canonical configuration in that universe.
DROP POLICY IF EXISTS existence_evidence_select_after_eval ON public.existence_evidence;
CREATE POLICY existence_evidence_select_after_eval
  ON public.existence_evidence FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      contributor_user_id = auth.uid()
      OR public.has_user_evaluated_canonical(universe_id, canonical_concept_key)
    )
  );

-- Participants may only insert their own rows as `user_submitted` (unverified).
DROP POLICY IF EXISTS existence_evidence_insert_member ON public.existence_evidence;
CREATE POLICY existence_evidence_insert_member
  ON public.existence_evidence FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_universe_member(universe_id)
    AND contributor_user_id = auth.uid()
    AND verification_status = 'user_submitted'
    AND verified_by IS NULL
    AND verified_at IS NULL
  );

-- Note: No UPDATE or DELETE policies for direct table writes on existence_evidence.
-- This preserves immutable submission history; independent verification is performed
-- solely through the audited `review_existence_evidence` SECURITY DEFINER RPC.

-- Evidence Reports RLS:
-- Members can see their own reports, and once they have evaluated the evidence's
-- canonical configuration (or are universe admin/owner), they can view aggregate
-- report records for that configuration.
DROP POLICY IF EXISTS evidence_reports_select_member ON public.evidence_reports;
CREATE POLICY evidence_reports_select_member
  ON public.evidence_reports FOR SELECT
  TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND (
      reporter_user_id = auth.uid()
      OR public.has_universe_role(universe_id, ARRAY['owner', 'administrator'])
      OR EXISTS (
        SELECT 1
        FROM public.existence_evidence ev
        WHERE ev.id = evidence_reports.evidence_id
          AND public.has_user_evaluated_canonical(ev.universe_id, ev.canonical_concept_key)
      )
    )
  );

DROP POLICY IF EXISTS evidence_reports_insert_member ON public.evidence_reports;
CREATE POLICY evidence_reports_insert_member
  ON public.evidence_reports FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_universe_member(universe_id)
    AND reporter_user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.existence_evidence ev
      WHERE ev.id = evidence_reports.evidence_id
        AND ev.universe_id = evidence_reports.universe_id
        AND (
          ev.contributor_user_id = auth.uid()
          OR public.has_user_evaluated_canonical(ev.universe_id, ev.canonical_concept_key)
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 6. Transactional RPCs for Evidence Submission, Blind Retrieval, Reporting & Review
-- ----------------------------------------------------------------------------

-- 6a. Submit Evidence of Existence (multiple submissions allowed per amalgamation & evaluation)
CREATE OR REPLACE FUNCTION public.submit_existence_evidence(
  p_universe_id uuid,
  p_amalgamation_version_id uuid,
  p_artifact_name text,
  p_source_url text,
  p_explanation text,
  p_evaluation_id uuid DEFAULT NULL,
  p_thumbnail_url text DEFAULT NULL,
  p_attribution_label text DEFAULT NULL,
  p_preview_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.existence_evidence
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_version public.amalgamation_versions;
  v_eval public.evaluations;
  v_clean_url text;
  v_clean_thumb text;
  v_domain text;
  v_existing_count integer;
  v_safe_meta jsonb;
  v_created public.existence_evidence;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit supporting evidence.';
  END IF;

  IF NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe.';
  END IF;

  SELECT * INTO v_version
  FROM public.amalgamation_versions
  WHERE id = p_amalgamation_version_id
    AND universe_id = p_universe_id;

  IF v_version.id IS NULL THEN
    RAISE EXCEPTION 'Amalgamation version not found in this universe.';
  END IF;

  -- If linked to an evaluation, verify ownership & scope
  IF p_evaluation_id IS NOT NULL THEN
    SELECT * INTO v_eval
    FROM public.evaluations
    WHERE id = p_evaluation_id
      AND universe_id = p_universe_id
      AND amalgamation_version_id = v_version.id
      AND user_id = v_uid;

    IF v_eval.id IS NULL THEN
      RAISE EXCEPTION 'Linked evaluation does not belong to the caller in this universe.';
    END IF;
  END IF;

  v_clean_url := btrim(p_source_url);
  IF NOT public.is_safe_external_https_url(v_clean_url) THEN
    RAISE EXCEPTION 'Supporting source URL must be a valid public HTTPS URL (unsafe protocols and internal/private hosts are rejected).';
  END IF;

  v_clean_thumb := NULLIF(btrim(COALESCE(p_thumbnail_url, '')), '');
  IF v_clean_thumb IS NOT NULL AND NOT public.is_safe_external_https_url(v_clean_thumb) THEN
    RAISE EXCEPTION 'Optional thumbnail URL must be a valid public HTTPS image URL.';
  END IF;

  v_domain := public.extract_https_hostname(v_clean_url);

  -- Reasonable abuse prevention: cap per-user submissions per canonical configuration
  SELECT count(*) INTO v_existing_count
  FROM public.existence_evidence
  WHERE universe_id = p_universe_id
    AND canonical_concept_key = v_version.canonical_concept_key
    AND contributor_user_id = v_uid;

  IF v_existing_count >= 25 THEN
    RAISE EXCEPTION 'Maximum of 25 evidence submissions per participant on a single configuration reached.';
  END IF;

  -- Whitelist only plain-text safe preview metadata keys (never raw HTML or base64 binaries)
  v_safe_meta := jsonb_strip_nulls(jsonb_build_object(
    'siteName', CASE WHEN jsonb_typeof(p_preview_metadata->'siteName') = 'string'
      THEN left(btrim(p_preview_metadata->>'siteName'), 100) ELSE NULL END,
    'pageTitle', CASE WHEN jsonb_typeof(p_preview_metadata->'pageTitle') = 'string'
      THEN left(btrim(p_preview_metadata->>'pageTitle'), 180) ELSE NULL END,
    'description', CASE WHEN jsonb_typeof(p_preview_metadata->'description') = 'string'
      THEN left(btrim(p_preview_metadata->>'description'), 360) ELSE NULL END,
    'sourceKind', CASE WHEN jsonb_typeof(p_preview_metadata->'sourceKind') = 'string'
      THEN left(btrim(p_preview_metadata->>'sourceKind'), 48) ELSE NULL END,
    'pathSummary', CASE WHEN jsonb_typeof(p_preview_metadata->'pathSummary') = 'string'
      THEN left(btrim(p_preview_metadata->>'pathSummary'), 160) ELSE NULL END
  ));

  INSERT INTO public.existence_evidence (
    universe_id,
    amalgamation_id,
    amalgamation_version_id,
    canonical_concept_key,
    evaluation_id,
    contributor_user_id,
    artifact_name,
    source_url,
    source_domain,
    thumbnail_url,
    explanation,
    attribution_label,
    preview_metadata,
    verification_status
  )
  VALUES (
    p_universe_id,
    v_version.amalgamation_id,
    v_version.id,
    v_version.canonical_concept_key,
    p_evaluation_id,
    v_uid,
    btrim(p_artifact_name),
    v_clean_url,
    v_domain,
    v_clean_thumb,
    btrim(p_explanation),
    NULLIF(btrim(COALESCE(p_attribution_label, '')), ''),
    COALESCE(v_safe_meta, '{}'::jsonb),
    'user_submitted'
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

-- 6b. Blind-Until-Evaluated Retrieval of Collective Evidence for a Canonical Configuration
CREATE OR REPLACE FUNCTION public.get_amalgamation_evidence(
  p_universe_id uuid,
  p_canonical_concept_key text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_has_evaluated boolean;
  v_items jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe.';
  END IF;

  v_has_evaluated := public.has_user_evaluated_canonical(p_universe_id, p_canonical_concept_key);

  -- Preserve strict epistemic independence: do NOT reveal collective evidence
  -- entries or even their count before the participant records their own judgment.
  IF NOT v_has_evaluated THEN
    RETURN jsonb_build_object(
      'unlocked', false,
      'canonical_concept_key', p_canonical_concept_key,
      'evidence', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ev.id,
        'universe_id', ev.universe_id,
        'amalgamation_id', ev.amalgamation_id,
        'amalgamation_version_id', ev.amalgamation_version_id,
        'canonical_concept_key', ev.canonical_concept_key,
        'evaluation_id', ev.evaluation_id,
        'contributor_user_id', ev.contributor_user_id,
        'contributor_display_name', COALESCE(pr.display_name, 'Participant'),
        'artifact_name', ev.artifact_name,
        'source_url', ev.source_url,
        'source_domain', ev.source_domain,
        'thumbnail_url', ev.thumbnail_url,
        'explanation', ev.explanation,
        'attribution_label', ev.attribution_label,
        'preview_metadata', ev.preview_metadata,
        'verification_status', ev.verification_status,
        'verified_by', ev.verified_by,
        'verified_at', ev.verified_at,
        'verification_note', ev.verification_note,
        'is_imported', ev.is_imported,
        'original_recorded_at', ev.original_recorded_at,
        'server_recorded_at', ev.server_recorded_at,
        'report_count', COALESCE(rc.total_reports, 0),
        'report_reasons', COALESCE(rc.reasons, '[]'::jsonb),
        'caller_reported_reasons', COALESCE(cr.caller_reasons, '[]'::jsonb)
      )
      ORDER BY ev.server_recorded_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.existence_evidence ev
  LEFT JOIN public.profiles pr ON pr.id = ev.contributor_user_id
  LEFT JOIN LATERAL (
    SELECT
      count(*)::integer AS total_reports,
      jsonb_agg(DISTINCT r.reason) AS reasons
    FROM public.evidence_reports r
    WHERE r.evidence_id = ev.id
  ) rc ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(r.reason) AS caller_reasons
    FROM public.evidence_reports r
    WHERE r.evidence_id = ev.id
      AND r.reporter_user_id = v_uid
  ) cr ON true
  WHERE ev.universe_id = p_universe_id
    AND ev.canonical_concept_key = p_canonical_concept_key;

  RETURN jsonb_build_object(
    'unlocked', true,
    'canonical_concept_key', p_canonical_concept_key,
    'evidence', v_items
  );
END;
$$;

-- 6c. Report Broken, Irrelevant, or Misleading Evidence Source
CREATE OR REPLACE FUNCTION public.report_existence_evidence(
  p_universe_id uuid,
  p_evidence_id uuid,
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
  v_ev public.existence_evidence;
  v_total_reports integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'Not authorized for this universe.';
  END IF;

  IF p_reason NOT IN ('broken_link', 'irrelevant', 'misleading', 'unsafe_or_spam') THEN
    RAISE EXCEPTION 'Invalid evidence report reason.';
  END IF;

  SELECT * INTO v_ev
  FROM public.existence_evidence
  WHERE id = p_evidence_id
    AND universe_id = p_universe_id;

  IF v_ev.id IS NULL THEN
    RAISE EXCEPTION 'Evidence record not found in this universe.';
  END IF;

  IF v_ev.contributor_user_id <> v_uid
     AND NOT public.has_user_evaluated_canonical(p_universe_id, v_ev.canonical_concept_key) THEN
    RAISE EXCEPTION 'You must independently evaluate this configuration before reporting collective evidence.';
  END IF;

  INSERT INTO public.evidence_reports (
    universe_id,
    evidence_id,
    reporter_user_id,
    reason,
    details
  )
  VALUES (
    p_universe_id,
    v_ev.id,
    v_uid,
    p_reason,
    NULLIF(btrim(COALESCE(p_details, '')), '')
  )
  ON CONFLICT (evidence_id, reporter_user_id, reason) DO UPDATE
    SET details = COALESCE(EXCLUDED.details, public.evidence_reports.details);

  SELECT count(*)::integer INTO v_total_reports
  FROM public.evidence_reports
  WHERE evidence_id = v_ev.id;

  RETURN jsonb_build_object(
    'evidence_id', v_ev.id,
    'reason', p_reason,
    'report_count', v_total_reports
  );
END;
$$;

-- 6d. Independent Verification Review RPC (Owner / Administrator only, never self-verification)
CREATE OR REPLACE FUNCTION public.review_existence_evidence(
  p_universe_id uuid,
  p_evidence_id uuid,
  p_verification_status text,
  p_verification_note text DEFAULT NULL
)
RETURNS public.existence_evidence
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ev public.existence_evidence;
  v_updated public.existence_evidence;
BEGIN
  IF v_uid IS NULL OR NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'Only a universe owner or administrator can record independent verification status.';
  END IF;

  IF p_verification_status NOT IN ('user_submitted', 'independently_verified', 'disputed') THEN
    RAISE EXCEPTION 'Invalid verification status.';
  END IF;

  SELECT * INTO v_ev
  FROM public.existence_evidence
  WHERE id = p_evidence_id
    AND universe_id = p_universe_id;

  IF v_ev.id IS NULL THEN
    RAISE EXCEPTION 'Evidence record not found in this universe.';
  END IF;

  IF p_verification_status = 'independently_verified' AND v_ev.contributor_user_id = v_uid THEN
    RAISE EXCEPTION 'A contributor cannot independently verify their own evidence submission.';
  END IF;

  UPDATE public.existence_evidence
  SET
    verification_status = p_verification_status,
    verified_by = CASE WHEN p_verification_status = 'user_submitted' THEN NULL ELSE v_uid END,
    verified_at = CASE WHEN p_verification_status = 'user_submitted' THEN NULL ELSE now() END,
    verification_note = NULLIF(btrim(COALESCE(p_verification_note, '')), '')
  WHERE id = v_ev.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION
  public.extract_https_hostname(text),
  public.is_safe_external_https_url(text),
  public.submit_existence_evidence(uuid, uuid, text, text, text, uuid, text, text, jsonb),
  public.get_amalgamation_evidence(uuid, text),
  public.report_existence_evidence(uuid, uuid, text, text),
  public.review_existence_evidence(uuid, uuid, text, text)
TO authenticated;
