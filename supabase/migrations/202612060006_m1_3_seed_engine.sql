-- ============================================================================
-- Amalgamator — Milestone 1.3 ("The Seed Engine")
-- Migration 0006: Universal Hierarchical Concept-Bank Importer, Multi-Bank
--                 Canonical Concept Reuse, Reversible Import Records,
--                 Versioned Branch Coverage & Configurable Branch Badges
--
-- Strictly additive atop Migrations 0001–0005. Preserves all existing
-- tables, RLS policies, epistemic-independence safeguards, lineage invariants,
-- and moderation controls untouched.
--
-- New Tables (4):
--   30. concept_bank_imports          (versioned provenance + reversibility)
--   31. concept_bank_nodes            (unlimited logical depth <= 64 tree)
--   32. concept_bank_branch_concepts  (versioned branch -> canonical concept closure)
--   33. concept_branch_badge_configs  (configurable branch-specific exploration badges)
--
-- Transactional RPCs (7):
--   - import_hierarchical_concept_bank
--   - reverse_concept_bank_import
--   - list_universe_concept_banks
--   - get_concept_bank_hierarchy
--   - list_universe_imported_concepts
--   - upsert_branch_badge_config
--   - get_my_branch_coverage_summary
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 30. Concept Bank Imports (versioned provenance + reversible import records)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concept_bank_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  concept_bank_id uuid NOT NULL REFERENCES public.concept_banks(id) ON DELETE RESTRICT,
  bank_slug text NOT NULL,
  bank_name text NOT NULL,
  bank_description text NOT NULL DEFAULT '',
  version_number integer NOT NULL CHECK (version_number >= 1),
  version_label text NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'superseded', 'reversed')),
  source_filename text NOT NULL DEFAULT '',
  source_sha256 text NOT NULL DEFAULT '',
  source_attribution text NOT NULL DEFAULT '',
  rights_summary text NOT NULL DEFAULT '',
  node_count integer NOT NULL DEFAULT 0 CHECK (node_count >= 0),
  category_count integer NOT NULL DEFAULT 0 CHECK (category_count >= 0),
  concept_count integer NOT NULL DEFAULT 0 CHECK (concept_count >= 0),
  reused_canonical_concepts_count integer NOT NULL DEFAULT 0 CHECK (reused_canonical_concepts_count >= 0),
  created_canonical_concepts_count integer NOT NULL DEFAULT 0 CHECK (created_canonical_concepts_count >= 0),
  max_depth integer NOT NULL DEFAULT 0 CHECK (max_depth >= 0 AND max_depth <= 64),
  imported_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  imported_at timestamptz NOT NULL DEFAULT now(),
  reversed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reversed_at timestamptz,
  reversal_reason text,
  CONSTRAINT concept_bank_imports_slug_len CHECK (char_length(trim(bank_slug)) BETWEEN 1 AND 80),
  CONSTRAINT concept_bank_imports_name_len CHECK (char_length(trim(bank_name)) BETWEEN 1 AND 180),
  CONSTRAINT concept_bank_imports_unique_version UNIQUE (universe_id, bank_slug, version_number)
);

CREATE INDEX IF NOT EXISTS idx_concept_bank_imports_universe_status
  ON public.concept_bank_imports(universe_id, status, imported_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_concept_bank_imports_single_active
  ON public.concept_bank_imports(universe_id, bank_slug)
  WHERE status = 'active';

-- ----------------------------------------------------------------------------
-- 31. Concept Bank Nodes (hierarchical taxonomy up to safe depth 64)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concept_bank_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_import_id uuid NOT NULL REFERENCES public.concept_bank_imports(id) ON DELETE CASCADE,
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  node_key text NOT NULL,
  parent_node_id uuid REFERENCES public.concept_bank_nodes(id) ON DELETE CASCADE,
  parent_node_key text,
  node_type text NOT NULL CHECK (node_type IN ('category', 'concept')),
  name text NOT NULL,
  definition text NOT NULL DEFAULT '',
  source_url text,
  rights text,
  difficulty text CHECK (
    difficulty IS NULL
    OR difficulty IN ('foundational', 'intermediate', 'advanced', 'graduate', 'specialized')
  ),
  source_ref text,
  depth integer NOT NULL CHECK (depth >= 0 AND depth <= 64),
  sort_order integer NOT NULL DEFAULT 0,
  canonical_concept_id uuid REFERENCES public.concepts(id) ON DELETE RESTRICT,
  versioned_descendant_concept_count integer NOT NULL DEFAULT 0 CHECK (versioned_descendant_concept_count >= 0),
  path_labels text[] NOT NULL DEFAULT ARRAY[]::text[],
  CONSTRAINT concept_bank_nodes_key_len CHECK (char_length(trim(node_key)) BETWEEN 1 AND 120),
  CONSTRAINT concept_bank_nodes_name_len CHECK (char_length(trim(name)) BETWEEN 1 AND 180),
  CONSTRAINT concept_bank_nodes_url_safe CHECK (
    source_url IS NULL
    OR source_url ~* '^https?://'
  ),
  CONSTRAINT concept_bank_nodes_unique_key UNIQUE (bank_import_id, node_key)
);

CREATE INDEX IF NOT EXISTS idx_concept_bank_nodes_bank_parent
  ON public.concept_bank_nodes(bank_import_id, parent_node_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_concept_bank_nodes_universe_canonical
  ON public.concept_bank_nodes(universe_id, canonical_concept_id)
  WHERE canonical_concept_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 32. Concept Bank Branch Concepts (versioned transitive closure per branch)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concept_bank_branch_concepts (
  bank_import_id uuid NOT NULL REFERENCES public.concept_bank_imports(id) ON DELETE CASCADE,
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  branch_node_id uuid NOT NULL REFERENCES public.concept_bank_nodes(id) ON DELETE CASCADE,
  canonical_concept_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE RESTRICT,
  PRIMARY KEY (bank_import_id, branch_node_id, canonical_concept_id)
);

CREATE INDEX IF NOT EXISTS idx_cbbc_universe_branch
  ON public.concept_bank_branch_concepts(universe_id, branch_node_id);

CREATE INDEX IF NOT EXISTS idx_cbbc_universe_concept
  ON public.concept_bank_branch_concepts(universe_id, canonical_concept_id);

-- ----------------------------------------------------------------------------
-- 33. Configurable Branch-Specific Exploration Badges (exposure != mastery)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concept_branch_badge_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  universe_id uuid NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  bank_import_id uuid NOT NULL REFERENCES public.concept_bank_imports(id) ON DELETE CASCADE,
  branch_node_id uuid NOT NULL REFERENCES public.concept_bank_nodes(id) ON DELETE CASCADE,
  badge_slug text NOT NULL,
  badge_name text NOT NULL,
  badge_description text NOT NULL DEFAULT '',
  min_distinct_concepts integer NOT NULL CHECK (min_distinct_concepts >= 1),
  min_coverage_ratio numeric(5, 4) CHECK (
    min_coverage_ratio IS NULL
    OR (min_coverage_ratio > 0 AND min_coverage_ratio <= 1)
  ),
  accent_hex text NOT NULL DEFAULT '#e5b567',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cbbc_badge_slug_len CHECK (char_length(trim(badge_slug)) BETWEEN 1 AND 80),
  CONSTRAINT cbbc_badge_name_len CHECK (char_length(trim(badge_name)) BETWEEN 2 AND 120),
  CONSTRAINT cbbc_badge_unique UNIQUE (universe_id, bank_import_id, branch_node_id, badge_slug)
);

CREATE INDEX IF NOT EXISTS idx_branch_badge_configs_universe_bank
  ON public.concept_branch_badge_configs(universe_id, bank_import_id)
  WHERE is_active = true;

-- ============================================================================
-- Row Level Security (strict universe isolation; mutations via audited RPCs)
-- ============================================================================
ALTER TABLE public.concept_bank_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concept_bank_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concept_bank_branch_concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concept_branch_badge_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS concept_bank_imports_select_member ON public.concept_bank_imports;
CREATE POLICY concept_bank_imports_select_member
  ON public.concept_bank_imports
  FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS concept_bank_nodes_select_member ON public.concept_bank_nodes;
CREATE POLICY concept_bank_nodes_select_member
  ON public.concept_bank_nodes
  FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS concept_bank_branch_concepts_select_member ON public.concept_bank_branch_concepts;
CREATE POLICY concept_bank_branch_concepts_select_member
  ON public.concept_bank_branch_concepts
  FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

DROP POLICY IF EXISTS concept_branch_badge_configs_select_member ON public.concept_branch_badge_configs;
CREATE POLICY concept_branch_badge_configs_select_member
  ON public.concept_branch_badge_configs
  FOR SELECT
  TO authenticated
  USING (public.is_universe_member(universe_id));

REVOKE INSERT, UPDATE, DELETE ON public.concept_bank_imports FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.concept_bank_nodes FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.concept_bank_branch_concepts FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.concept_branch_badge_configs FROM anon, authenticated;

GRANT SELECT ON public.concept_bank_imports TO authenticated;
GRANT SELECT ON public.concept_bank_nodes TO authenticated;
GRANT SELECT ON public.concept_bank_branch_concepts TO authenticated;
GRANT SELECT ON public.concept_branch_badge_configs TO authenticated;

-- ============================================================================
-- Helper: Safe slug sanitizer
-- ============================================================================
CREATE OR REPLACE FUNCTION public.seed_engine_slugify(p_raw text, p_fallback text DEFAULT 'concept-bank')
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    NULLIF(
      left(
        trim(both '-' FROM regexp_replace(lower(COALESCE(p_raw, '')), '[^a-z0-9]+', '-', 'g')),
        64
      ),
      ''
    ),
    p_fallback
  );
$$;

-- ============================================================================
-- RPC 1: Transactional Hierarchical Concept-Bank Importer
--
-- Validates authorization (owner/administrator only), required columns,
-- duplicate IDs, missing parents, circular references, safe operational depth
-- (<= 64) and row cap (<= 10,000), safe URLs, and links concepts to existing
-- canonical concepts WITHOUT ever overwriting them.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.import_hierarchical_concept_bank(
  p_universe_id uuid,
  p_bank_slug text,
  p_bank_name text,
  p_nodes jsonb,
  p_bank_description text DEFAULT '',
  p_source_filename text DEFAULT 'import.csv',
  p_source_sha256 text DEFAULT '',
  p_source_attribution text DEFAULT '',
  p_rights_summary text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_slug text;
  v_clean_name text := trim(COALESCE(p_bank_name, ''));
  v_row_count integer;
  v_next_version integer;
  v_version_label text;
  v_concept_bank_id uuid;
  v_bank_import_id uuid;
  v_bad_row record;
  v_missing_parent record;
  v_cycle_check record;
  v_max_depth integer := 0;
  v_category_count integer := 0;
  v_concept_node_count integer := 0;
  v_distinct_concepts_count integer := 0;
  v_reused_count integer := 0;
  v_created_count integer := 0;
  v_rec record;
  v_canonical_id uuid;
  v_new_stable_key text;
  v_parent_uuid uuid;
  v_norm_name text;
  v_difficulty text;
  v_definition text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required: sign in to import a concept bank';
  END IF;

  IF NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'unauthorized_bank_import: only universe owners or administrators may import concept banks';
  END IF;

  IF v_clean_name = '' OR char_length(v_clean_name) > 180 THEN
    RAISE EXCEPTION 'invalid_bank_name: bank name must be 1 to 180 characters';
  END IF;

  IF p_nodes IS NULL OR jsonb_typeof(p_nodes) <> 'array' THEN
    RAISE EXCEPTION 'invalid_payload: p_nodes must be a JSON array of node objects';
  END IF;

  v_row_count := jsonb_array_length(p_nodes);
  IF v_row_count < 1 THEN
    RAISE EXCEPTION 'empty_import: at least one node is required';
  END IF;
  IF v_row_count > 10000 THEN
    RAISE EXCEPTION 'max_rows_exceeded: maximum 10,000 rows per transactional import';
  END IF;

  v_clean_slug := public.seed_engine_slugify(COALESCE(NULLIF(trim(p_bank_slug), ''), v_clean_name));

  -- Stage incoming nodes into a transaction-local temporary table for atomic validation
  CREATE TEMP TABLE IF NOT EXISTS _seed_stage (
    ord integer NOT NULL,
    node_key text NOT NULL,
    parent_key text,
    name text NOT NULL,
    node_type text NOT NULL,
    definition text NOT NULL,
    source_url text,
    rights text,
    difficulty text,
    source_ref text
  ) ON COMMIT DROP;
  TRUNCATE TABLE _seed_stage;

  INSERT INTO _seed_stage (
    ord, node_key, parent_key, name, node_type, definition,
    source_url, rights, difficulty, source_ref
  )
  SELECT
    elem.ord::integer,
    trim(COALESCE(elem.val ->> 'node_id', '')),
    NULLIF(trim(COALESCE(elem.val ->> 'parent_id', '')), ''),
    trim(COALESCE(elem.val ->> 'name', '')),
    lower(trim(COALESCE(elem.val ->> 'type', ''))),
    COALESCE(elem.val ->> 'definition', ''),
    NULLIF(trim(COALESCE(elem.val ->> 'source_url', '')), ''),
    NULLIF(trim(COALESCE(elem.val ->> 'rights', '')), ''),
    NULLIF(lower(trim(COALESCE(elem.val ->> 'difficulty', ''))), ''),
    NULLIF(trim(COALESCE(elem.val ->> 'source_ref', '')), '')
  FROM jsonb_array_elements(p_nodes) WITH ORDINALITY AS elem(val, ord);

  -- 1. Validate required fields, supported types, safe URLs, and difficulties
  SELECT * INTO v_bad_row
  FROM _seed_stage
  WHERE node_key = ''
     OR char_length(node_key) > 120
     OR node_key ~ '[[:space:]]'
     OR name = ''
     OR char_length(name) > 180
     OR node_type NOT IN ('category', 'concept')
     OR char_length(definition) > 2000
     OR (source_url IS NOT NULL AND source_url !~* '^https?://')
     OR (difficulty IS NOT NULL AND difficulty NOT IN ('foundational', 'intermediate', 'advanced', 'graduate', 'specialized'))
  ORDER BY ord
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'malformed_record: invalid field in row % (node_id=%, type=%)',
      v_bad_row.ord, v_bad_row.node_key, v_bad_row.node_type;
  END IF;

  -- 2. Reject duplicate node_ids
  SELECT node_key, count(*) AS cnt INTO v_bad_row
  FROM _seed_stage
  GROUP BY node_key
  HAVING count(*) > 1
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'duplicate_node_id: node_id "%" appears % times',
      v_bad_row.node_key, v_bad_row.cnt;
  END IF;

  -- 3. Reject self-parenting or missing parents
  SELECT s.ord, s.node_key, s.parent_key INTO v_missing_parent
  FROM _seed_stage s
  LEFT JOIN _seed_stage p ON p.node_key = s.parent_key
  WHERE s.parent_key IS NOT NULL
    AND (s.parent_key = s.node_key OR p.node_key IS NULL)
  ORDER BY s.ord
  LIMIT 1;

  IF FOUND THEN
    IF v_missing_parent.parent_key = v_missing_parent.node_key THEN
      RAISE EXCEPTION 'circular_reference: node "%" cannot be its own parent', v_missing_parent.node_key;
    ELSE
      RAISE EXCEPTION 'missing_parent: node "%" references missing parent_id "%"',
        v_missing_parent.node_key, v_missing_parent.parent_key;
    END IF;
  END IF;

  -- 4. Require at least one concept node
  SELECT count(*) FILTER (WHERE node_type = 'category'),
         count(*) FILTER (WHERE node_type = 'concept')
    INTO v_category_count, v_concept_node_count
  FROM _seed_stage;

  IF v_concept_node_count < 1 THEN
    RAISE EXCEPTION 'no_concepts: concept bank must include at least one concept node';
  END IF;

  -- 5. Compute full root-to-leaf tree via recursive CTE to detect circular
  --    references (including disconnected cycles!) and enforce max depth <= 64
  CREATE TEMP TABLE IF NOT EXISTS _seed_tree (
    ord integer NOT NULL,
    node_key text PRIMARY KEY,
    parent_key text,
    name text NOT NULL,
    node_type text NOT NULL,
    definition text NOT NULL,
    source_url text,
    rights text,
    difficulty text,
    source_ref text,
    depth integer NOT NULL,
    path_labels text[] NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE TABLE _seed_tree;

  INSERT INTO _seed_tree (
    ord, node_key, parent_key, name, node_type, definition,
    source_url, rights, difficulty, source_ref, depth, path_labels
  )
  WITH RECURSIVE tree AS (
    SELECT
      s.ord, s.node_key, s.parent_key, s.name, s.node_type, s.definition,
      s.source_url, s.rights, s.difficulty, s.source_ref,
      0 AS depth,
      ARRAY[s.node_key]::text[] AS visited_keys,
      ARRAY[s.name]::text[] AS path_labels
    FROM _seed_stage s
    WHERE s.parent_key IS NULL

    UNION ALL

    SELECT
      c.ord, c.node_key, c.parent_key, c.name, c.node_type, c.definition,
      c.source_url, c.rights, c.difficulty, c.source_ref,
      t.depth + 1 AS depth,
      t.visited_keys || c.node_key,
      t.path_labels || c.name
    FROM _seed_stage c
    JOIN tree t ON c.parent_key = t.node_key
    WHERE NOT (c.node_key = ANY(t.visited_keys))
      AND t.depth < 65
  )
  SELECT
    ord, node_key, parent_key, name, node_type, definition,
    source_url, rights, difficulty, source_ref, depth, path_labels
  FROM tree;

  -- Any staged row NOT reached from a root belongs to a circular cycle (or exceeds depth 65)
  SELECT count(*) AS reached, COALESCE(max(depth), 0) AS max_d
    INTO v_cycle_check
  FROM _seed_tree;

  IF v_cycle_check.max_d > 64 THEN
    RAISE EXCEPTION 'max_depth_exceeded: hierarchy depth % exceeds safe operational limit of 64',
      v_cycle_check.max_d;
  END IF;

  IF v_cycle_check.reached <> v_row_count THEN
    RAISE EXCEPTION 'circular_reference: % node(s) form a circular parent cycle unreachable from any root node',
      (v_row_count - v_cycle_check.reached);
  END IF;

  v_max_depth := v_cycle_check.max_d;

  -- 6. Version & supersede prior active version of the same (universe_id, bank_slug)
  SELECT COALESCE(max(version_number), 0) + 1
    INTO v_next_version
  FROM public.concept_bank_imports
  WHERE universe_id = p_universe_id
    AND bank_slug = v_clean_slug;

  v_version_label := 'v' || v_next_version::text;

  UPDATE public.concept_bank_imports
     SET status = 'superseded'
   WHERE universe_id = p_universe_id
     AND bank_slug = v_clean_slug
     AND status = 'active';

  -- Create corresponding public.concept_banks record
  INSERT INTO public.concept_banks (
    bank_key, version, name, description, is_system, universe_id
  ) VALUES (
    v_clean_slug,
    v_version_label,
    v_clean_name,
    COALESCE(p_bank_description, ''),
    false,
    p_universe_id
  )
  RETURNING id INTO v_concept_bank_id;

  -- Create concept_bank_imports provenance ledger row
  INSERT INTO public.concept_bank_imports (
    universe_id, concept_bank_id, bank_slug, bank_name, bank_description,
    version_number, version_label, status, source_filename, source_sha256,
    source_attribution, rights_summary, node_count, category_count,
    concept_count, max_depth, imported_by
  ) VALUES (
    p_universe_id,
    v_concept_bank_id,
    v_clean_slug,
    v_clean_name,
    COALESCE(p_bank_description, ''),
    v_next_version,
    v_version_label,
    'active',
    left(COALESCE(NULLIF(trim(p_source_filename), ''), v_clean_slug || '.csv'), 240),
    left(COALESCE(trim(p_source_sha256), ''), 128),
    left(COALESCE(trim(p_source_attribution), ''), 400),
    left(COALESCE(trim(p_rights_summary), ''), 400),
    v_row_count,
    v_category_count,
    0,
    v_max_depth,
    v_uid
  )
  RETURNING id INTO v_bank_import_id;

  -- Track newly created vs reused canonical concepts within this transaction
  CREATE TEMP TABLE IF NOT EXISTS _seed_created_canon (
    concept_id uuid PRIMARY KEY
  ) ON COMMIT DROP;
  TRUNCATE TABLE _seed_created_canon;

  CREATE TEMP TABLE IF NOT EXISTS _seed_reused_canon (
    concept_id uuid PRIMARY KEY
  ) ON COMMIT DROP;
  TRUNCATE TABLE _seed_reused_canon;

  -- Pre-load existing canonical concepts visible to this universe into O(1) indexed temp lookups
  CREATE TEMP TABLE IF NOT EXISTS _seed_canon_by_key (
    stable_key text PRIMARY KEY,
    concept_id uuid NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE TABLE _seed_canon_by_key;

  CREATE TEMP TABLE IF NOT EXISTS _seed_canon_by_name (
    norm_name text PRIMARY KEY,
    concept_id uuid NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE TABLE _seed_canon_by_name;

  INSERT INTO _seed_canon_by_key (stable_key, concept_id)
  SELECT DISTINCT ON (c.stable_key)
    c.stable_key,
    c.id
  FROM public.concepts c
  WHERE c.universe_id IS NULL OR c.universe_id = p_universe_id
  ORDER BY c.stable_key, (c.universe_id IS NULL) DESC, c.created_at ASC
  ON CONFLICT (stable_key) DO NOTHING;

  INSERT INTO _seed_canon_by_name (norm_name, concept_id)
  SELECT DISTINCT ON (norm_name)
    norm_name,
    concept_id
  FROM (
    SELECT
      lower(regexp_replace(trim(cv.name), '\s+', ' ', 'g')) AS norm_name,
      c.id AS concept_id,
      (c.universe_id IS NULL) AS is_sys,
      c.created_at
    FROM public.concepts c
    JOIN LATERAL (
      SELECT cv2.name
      FROM public.concept_versions cv2
      WHERE cv2.concept_id = c.id
      ORDER BY cv2.version_number DESC
      LIMIT 1
    ) cv ON true
    WHERE c.universe_id IS NULL OR c.universe_id = p_universe_id
  ) existing
  WHERE norm_name <> ''
  ORDER BY norm_name, is_sys DESC, created_at ASC
  ON CONFLICT (norm_name) DO NOTHING;

  -- 7. Insert nodes in topological depth order & link canonical concepts WITHOUT overwriting existing ones
  FOR v_rec IN
    SELECT * FROM _seed_tree ORDER BY depth ASC, ord ASC
  LOOP
    v_parent_uuid := NULL;
    IF v_rec.parent_key IS NOT NULL THEN
      SELECT id INTO v_parent_uuid
      FROM public.concept_bank_nodes
      WHERE bank_import_id = v_bank_import_id
        AND node_key = v_rec.parent_key;
    END IF;

    v_canonical_id := NULL;
    IF v_rec.node_type = 'concept' THEN
      v_norm_name := lower(regexp_replace(trim(v_rec.name), '\s+', ' ', 'g'));

      -- O(1) match against existing canonical concept in this universe OR system seed bank (NEVER overwrite!)
      SELECT concept_id INTO v_canonical_id
      FROM _seed_canon_by_key
      WHERE stable_key = v_rec.node_key;

      IF v_canonical_id IS NULL THEN
        SELECT concept_id INTO v_canonical_id
        FROM _seed_canon_by_name
        WHERE norm_name = v_norm_name;
      END IF;

      IF v_canonical_id IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM _seed_created_canon WHERE concept_id = v_canonical_id) THEN
          INSERT INTO _seed_reused_canon (concept_id) VALUES (v_canonical_id)
          ON CONFLICT DO NOTHING;
        END IF;
      ELSE
        -- Mint a new stable universe-scoped canonical concept
        v_new_stable_key := 'concept_imp_' || left(replace(v_clean_slug, '-', '_'), 20) || '_' ||
          left(regexp_replace(lower(v_rec.node_key), '[^a-z0-9_]+', '_', 'g'), 44);

        IF EXISTS (
          SELECT 1 FROM _seed_canon_by_key
          WHERE stable_key = v_new_stable_key
        ) THEN
          v_new_stable_key := v_new_stable_key || '_' || substr(encode(extensions.gen_random_bytes(3), 'hex'), 1, 6);
        END IF;

        v_difficulty := COALESCE(v_rec.difficulty, 'intermediate');
        v_definition := COALESCE(
          NULLIF(trim(v_rec.definition), ''),
          v_rec.name || ' (imported via ' || v_clean_name || COALESCE(' · ' || v_rec.source_ref, '') || ').'
        );

        INSERT INTO public.concepts (
          stable_key, universe_id, concept_bank_id, discipline_id,
          is_user_proposed, created_by
        ) VALUES (
          v_new_stable_key,
          p_universe_id,
          v_concept_bank_id,
          'custom',
          false,
          v_uid
        )
        RETURNING id INTO v_canonical_id;

        INSERT INTO public.concept_versions (
          concept_id, version_number, name, subtopic, definition,
          difficulty, created_by
        ) VALUES (
          v_canonical_id,
          1,
          v_rec.name,
          COALESCE(v_rec.source_ref, v_clean_name),
          v_definition,
          v_difficulty,
          v_uid
        );

        INSERT INTO _seed_created_canon (concept_id) VALUES (v_canonical_id)
        ON CONFLICT DO NOTHING;
        INSERT INTO _seed_canon_by_key (stable_key, concept_id) VALUES (v_new_stable_key, v_canonical_id)
        ON CONFLICT (stable_key) DO NOTHING;
        INSERT INTO _seed_canon_by_name (norm_name, concept_id) VALUES (v_norm_name, v_canonical_id)
        ON CONFLICT (norm_name) DO NOTHING;
      END IF;
    END IF;

    INSERT INTO public.concept_bank_nodes (
      bank_import_id, universe_id, node_key, parent_node_id, parent_node_key,
      node_type, name, definition, source_url, rights, difficulty, source_ref,
      depth, sort_order, canonical_concept_id, path_labels
    ) VALUES (
      v_bank_import_id,
      p_universe_id,
      v_rec.node_key,
      v_parent_uuid,
      v_rec.parent_key,
      v_rec.node_type,
      v_rec.name,
      v_rec.definition,
      v_rec.source_url,
      v_rec.rights,
      v_rec.difficulty,
      v_rec.source_ref,
      v_rec.depth,
      v_rec.ord,
      v_canonical_id,
      v_rec.path_labels
    );
  END LOOP;

  -- 8. Populate versioned branch -> canonical concept transitive closure
  INSERT INTO public.concept_bank_branch_concepts (
    bank_import_id, universe_id, branch_node_id, canonical_concept_id
  )
  WITH RECURSIVE ancestors AS (
    SELECT
      n.id AS branch_node_id,
      n.parent_node_id,
      n.canonical_concept_id
    FROM public.concept_bank_nodes n
    WHERE n.bank_import_id = v_bank_import_id
      AND n.canonical_concept_id IS NOT NULL

    UNION ALL

    SELECT
      p.id AS branch_node_id,
      p.parent_node_id,
      a.canonical_concept_id
    FROM ancestors a
    JOIN public.concept_bank_nodes p
      ON p.id = a.parent_node_id
     AND p.bank_import_id = v_bank_import_id
  )
  SELECT DISTINCT
    v_bank_import_id,
    p_universe_id,
    branch_node_id,
    canonical_concept_id
  FROM ancestors;

  -- 9. Materialize exact versioned descendant distinct concept counts per node
  UPDATE public.concept_bank_nodes n
     SET versioned_descendant_concept_count = COALESCE(sub.cnt, 0)
    FROM (
      SELECT branch_node_id, count(DISTINCT canonical_concept_id)::integer AS cnt
      FROM public.concept_bank_branch_concepts
      WHERE bank_import_id = v_bank_import_id
      GROUP BY branch_node_id
    ) sub
   WHERE n.id = sub.branch_node_id
     AND n.bank_import_id = v_bank_import_id;

  SELECT count(DISTINCT canonical_concept_id)::integer
    INTO v_distinct_concepts_count
  FROM public.concept_bank_nodes
  WHERE bank_import_id = v_bank_import_id
    AND canonical_concept_id IS NOT NULL;

  SELECT count(*)::integer INTO v_reused_count FROM _seed_reused_canon;
  SELECT count(*)::integer INTO v_created_count FROM _seed_created_canon;

  UPDATE public.concept_bank_imports
     SET concept_count = v_distinct_concepts_count,
         reused_canonical_concepts_count = v_reused_count,
         created_canonical_concepts_count = v_created_count
   WHERE id = v_bank_import_id;

  RETURN jsonb_build_object(
    'bank_import_id', v_bank_import_id,
    'concept_bank_id', v_concept_bank_id,
    'universe_id', p_universe_id,
    'bank_slug', v_clean_slug,
    'bank_name', v_clean_name,
    'version_number', v_next_version,
    'version_label', v_version_label,
    'status', 'active',
    'node_count', v_row_count,
    'category_count', v_category_count,
    'concept_count', v_distinct_concepts_count,
    'reused_canonical_concepts_count', v_reused_count,
    'created_canonical_concepts_count', v_created_count,
    'max_depth', v_max_depth
  );
END;
$$;

-- ============================================================================
-- RPC 2: Reversible Bank Import Record
--
-- Reverses an import version without deleting canonical concepts (preserving
-- all amalgamations, evaluations, conceptual lineage, and other banks).
-- Restores the most recent superseded version of the same slug if active.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reverse_concept_bank_import(
  p_bank_import_id uuid,
  p_reason text DEFAULT 'Reversed by universe administrator'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_import record;
  v_restored_id uuid := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required';
  END IF;

  SELECT * INTO v_import
  FROM public.concept_bank_imports
  WHERE id = p_bank_import_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'bank_import_not_found';
  END IF;

  IF NOT public.has_universe_role(v_import.universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'unauthorized_bank_reversal: only universe owners or administrators may reverse concept bank imports';
  END IF;

  IF v_import.status = 'reversed' THEN
    RETURN jsonb_build_object(
      'bank_import_id', v_import.id,
      'status', 'reversed',
      'already_reversed', true,
      'restored_bank_import_id', NULL
    );
  END IF;

  UPDATE public.concept_bank_imports
     SET status = 'reversed',
         reversed_by = v_uid,
         reversed_at = now(),
         reversal_reason = left(COALESCE(NULLIF(trim(p_reason), ''), 'Reversed by administrator'), 400)
   WHERE id = p_bank_import_id;

  IF v_import.status = 'active' THEN
    SELECT id INTO v_restored_id
    FROM public.concept_bank_imports
    WHERE universe_id = v_import.universe_id
      AND bank_slug = v_import.bank_slug
      AND status = 'superseded'
    ORDER BY version_number DESC
    LIMIT 1;

    IF v_restored_id IS NOT NULL THEN
      UPDATE public.concept_bank_imports
         SET status = 'active'
       WHERE id = v_restored_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'bank_import_id', v_import.id,
    'status', 'reversed',
    'already_reversed', false,
    'restored_bank_import_id', v_restored_id
  );
END;
$$;

-- ============================================================================
-- RPC 3: List Universe Imported Concept Banks
-- ============================================================================
CREATE OR REPLACE FUNCTION public.list_universe_concept_banks(
  p_universe_id uuid,
  p_include_history boolean DEFAULT true
)
RETURNS TABLE (
  id uuid,
  universe_id uuid,
  concept_bank_id uuid,
  bank_slug text,
  bank_name text,
  bank_description text,
  version_number integer,
  version_label text,
  status text,
  source_filename text,
  source_sha256 text,
  source_attribution text,
  rights_summary text,
  node_count integer,
  category_count integer,
  concept_count integer,
  reused_canonical_concepts_count integer,
  created_canonical_concepts_count integer,
  max_depth integer,
  imported_by uuid,
  imported_by_name text,
  imported_at timestamptz,
  reversed_at timestamptz,
  reversal_reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'unauthorized_universe_access';
  END IF;

  RETURN QUERY
  SELECT
    i.id,
    i.universe_id,
    i.concept_bank_id,
    i.bank_slug,
    i.bank_name,
    i.bank_description,
    i.version_number,
    i.version_label,
    i.status,
    i.source_filename,
    i.source_sha256,
    i.source_attribution,
    i.rights_summary,
    i.node_count,
    i.category_count,
    i.concept_count,
    i.reused_canonical_concepts_count,
    i.created_canonical_concepts_count,
    i.max_depth,
    i.imported_by,
    COALESCE(p.display_name, 'Curator') AS imported_by_name,
    i.imported_at,
    i.reversed_at,
    i.reversal_reason
  FROM public.concept_bank_imports i
  LEFT JOIN public.profiles p ON p.id = i.imported_by
  WHERE i.universe_id = p_universe_id
    AND (p_include_history OR i.status = 'active')
  ORDER BY i.imported_at DESC, i.version_number DESC;
END;
$$;

-- ============================================================================
-- RPC 4: Get Complete Concept Bank Hierarchy + Branch Concept Key Map
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_concept_bank_hierarchy(
  p_bank_import_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_import record;
  v_nodes jsonb;
  v_branch_map jsonb;
  v_all_keys jsonb;
BEGIN
  SELECT i.*, COALESCE(p.display_name, 'Curator') AS imported_by_name
    INTO v_import
  FROM public.concept_bank_imports i
  LEFT JOIN public.profiles p ON p.id = i.imported_by
  WHERE i.id = p_bank_import_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'bank_import_not_found';
  END IF;

  IF auth.uid() IS NULL OR NOT public.is_universe_member(v_import.universe_id) THEN
    RAISE EXCEPTION 'unauthorized_universe_access';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', n.id,
        'nodeKey', n.node_key,
        'parentNodeKey', n.parent_node_key,
        'nodeType', n.node_type,
        'name', n.name,
        'definition', n.definition,
        'sourceUrl', n.source_url,
        'rights', n.rights,
        'difficulty', n.difficulty,
        'sourceRef', n.source_ref,
        'depth', n.depth,
        'sortOrder', n.sort_order,
        'canonicalConceptId', c.stable_key,
        'versionedDescendantConceptCount', n.versioned_descendant_concept_count,
        'pathLabels', to_jsonb(n.path_labels)
      )
      ORDER BY n.sort_order ASC
    ),
    '[]'::jsonb
  ) INTO v_nodes
  FROM public.concept_bank_nodes n
  LEFT JOIN public.concepts c ON c.id = n.canonical_concept_id
  WHERE n.bank_import_id = p_bank_import_id;

  SELECT COALESCE(
    jsonb_object_agg(branch_key, concept_keys),
    '{}'::jsonb
  ) INTO v_branch_map
  FROM (
    SELECT
      bn.node_key AS branch_key,
      jsonb_agg(DISTINCT c.stable_key ORDER BY c.stable_key) AS concept_keys
    FROM public.concept_bank_branch_concepts bc
    JOIN public.concept_bank_nodes bn ON bn.id = bc.branch_node_id
    JOIN public.concepts c ON c.id = bc.canonical_concept_id
    WHERE bc.bank_import_id = p_bank_import_id
      AND bn.node_type = 'category'
    GROUP BY bn.node_key
  ) sub;

  SELECT COALESCE(
    jsonb_agg(DISTINCT c.stable_key ORDER BY c.stable_key),
    '[]'::jsonb
  ) INTO v_all_keys
  FROM public.concept_bank_nodes n
  JOIN public.concepts c ON c.id = n.canonical_concept_id
  WHERE n.bank_import_id = p_bank_import_id
    AND n.canonical_concept_id IS NOT NULL;

  v_branch_map := v_branch_map || jsonb_build_object('__all__', v_all_keys);

  RETURN jsonb_build_object(
    'id', v_import.id,
    'universeId', v_import.universe_id,
    'bankSlug', v_import.bank_slug,
    'bankName', v_import.bank_name,
    'bankDescription', v_import.bank_description,
    'versionNumber', v_import.version_number,
    'versionLabel', v_import.version_label,
    'status', v_import.status,
    'sourceFilename', v_import.source_filename,
    'sourceSha256', v_import.source_sha256,
    'sourceAttribution', v_import.source_attribution,
    'rightsSummary', v_import.rights_summary,
    'nodeCount', v_import.node_count,
    'categoryCount', v_import.category_count,
    'conceptCount', v_import.concept_count,
    'reusedCanonicalConceptsCount', v_import.reused_canonical_concepts_count,
    'createdCanonicalConceptsCount', v_import.created_canonical_concepts_count,
    'maxDepth', v_import.max_depth,
    'importedByLabel', v_import.imported_by_name,
    'importedAt', v_import.imported_at,
    'reversedAt', v_import.reversed_at,
    'reversalReason', v_import.reversal_reason,
    'nodes', v_nodes,
    'branchConceptIdsByNodeKey', v_branch_map
  );
END;
$$;

-- ============================================================================
-- RPC 5: List Canonical Concepts Belonging to Active Imported Banks
-- ============================================================================
CREATE OR REPLACE FUNCTION public.list_universe_imported_concepts(
  p_universe_id uuid
)
RETURNS TABLE (
  concept_id uuid,
  stable_key text,
  name text,
  subtopic text,
  definition text,
  discipline_id text,
  difficulty text,
  bank_slug text,
  bank_version text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'unauthorized_universe_access';
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (c.id)
    c.id AS concept_id,
    c.stable_key,
    latest_cv.name,
    latest_cv.subtopic,
    latest_cv.definition,
    c.discipline_id,
    latest_cv.difficulty,
    i.bank_slug,
    i.version_label AS bank_version,
    c.created_at
  FROM public.concept_bank_imports i
  JOIN public.concept_bank_nodes n ON n.bank_import_id = i.id
  JOIN public.concepts c ON c.id = n.canonical_concept_id
  JOIN LATERAL (
    SELECT cv.name, cv.subtopic, cv.definition, cv.difficulty
    FROM public.concept_versions cv
    WHERE cv.concept_id = c.id
    ORDER BY cv.version_number DESC
    LIMIT 1
  ) latest_cv ON true
  WHERE i.universe_id = p_universe_id
    AND i.status = 'active'
    AND c.universe_id = p_universe_id
  ORDER BY c.id, i.imported_at DESC;
END;
$$;

-- ============================================================================
-- RPC 6: Upsert Configurable Branch-Specific Exploration Badge
-- ============================================================================
CREATE OR REPLACE FUNCTION public.upsert_branch_badge_config(
  p_universe_id uuid,
  p_bank_import_id uuid,
  p_branch_node_key text,
  p_badge_slug text,
  p_badge_name text,
  p_badge_description text DEFAULT '',
  p_min_distinct_concepts integer DEFAULT 5,
  p_min_coverage_ratio numeric DEFAULT NULL,
  p_accent_hex text DEFAULT '#e5b567',
  p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_branch_node_id uuid;
  v_clean_slug text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required';
  END IF;

  IF NOT public.has_universe_role(p_universe_id, ARRAY['owner', 'administrator']) THEN
    RAISE EXCEPTION 'unauthorized_badge_config: only universe owners or administrators may configure branch badges';
  END IF;

  SELECT n.id INTO v_branch_node_id
  FROM public.concept_bank_nodes n
  JOIN public.concept_bank_imports i ON i.id = n.bank_import_id
  WHERE n.bank_import_id = p_bank_import_id
    AND i.universe_id = p_universe_id
    AND n.node_key = trim(p_branch_node_key);

  IF v_branch_node_id IS NULL THEN
    RAISE EXCEPTION 'branch_not_found: branch "%" does not exist in bank import %',
      p_branch_node_key, p_bank_import_id;
  END IF;

  v_clean_slug := public.seed_engine_slugify(p_badge_slug, 'branch-explorer');

  INSERT INTO public.concept_branch_badge_configs (
    universe_id, bank_import_id, branch_node_id, badge_slug, badge_name,
    badge_description, min_distinct_concepts, min_coverage_ratio,
    accent_hex, is_active, created_by
  ) VALUES (
    p_universe_id,
    p_bank_import_id,
    v_branch_node_id,
    v_clean_slug,
    trim(p_badge_name),
    COALESCE(p_badge_description, ''),
    GREATEST(1, p_min_distinct_concepts),
    p_min_coverage_ratio,
    COALESCE(NULLIF(trim(p_accent_hex), ''), '#e5b567'),
    COALESCE(p_is_active, true),
    v_uid
  )
  ON CONFLICT (universe_id, bank_import_id, branch_node_id, badge_slug)
  DO UPDATE SET
    badge_name = EXCLUDED.badge_name,
    badge_description = EXCLUDED.badge_description,
    min_distinct_concepts = EXCLUDED.min_distinct_concepts,
    min_coverage_ratio = EXCLUDED.min_coverage_ratio,
    accent_hex = EXCLUDED.accent_hex,
    is_active = EXCLUDED.is_active,
    updated_at = now()
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'id', v_id,
    'universe_id', p_universe_id,
    'bank_import_id', p_bank_import_id,
    'branch_node_id', v_branch_node_id,
    'branch_node_key', trim(p_branch_node_key),
    'badge_slug', v_clean_slug,
    'badge_name', trim(p_badge_name),
    'min_distinct_concepts', GREATEST(1, p_min_distinct_concepts),
    'min_coverage_ratio', p_min_coverage_ratio,
    'is_active', COALESCE(p_is_active, true)
  );
END;
$$;

-- ============================================================================
-- RPC 7: Intellectual Passport — Distinct Concept Exposure & Versioned Branch
--        Coverage + Configurable Branch Badges (Exposure != Mastery)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_branch_coverage_summary(
  p_universe_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_universe_member(p_universe_id) THEN
    RAISE EXCEPTION 'unauthorized_universe_access';
  END IF;

  WITH my_exposed_concepts AS (
    -- Distinct canonical concepts the caller has encountered or evaluated in this universe
    SELECT DISTINCT ac.concept_id
    FROM public.encounter_events ee
    JOIN public.amalgamation_constituents ac
      ON ac.amalgamation_version_id = ee.amalgamation_version_id
    WHERE ee.universe_id = p_universe_id
      AND ee.user_id = v_uid

    UNION

    SELECT DISTINCT ac.concept_id
    FROM public.evaluations ev
    JOIN public.amalgamation_constituents ac
      ON ac.amalgamation_version_id = ev.amalgamation_version_id
    WHERE ev.universe_id = p_universe_id
      AND ev.user_id = v_uid
  ),
  active_banks AS (
    SELECT *
    FROM public.concept_bank_imports
    WHERE universe_id = p_universe_id
      AND status = 'active'
    ORDER BY imported_at DESC
  ),
  branch_stats AS (
    SELECT
      i.id AS bank_import_id,
      n.id AS branch_node_id,
      n.node_key AS branch_node_key,
      n.name AS branch_name,
      array_to_string(n.path_labels, ' › ') AS path_label,
      n.depth,
      n.sort_order,
      n.versioned_descendant_concept_count AS versioned_total,
      count(DISTINCT bc.canonical_concept_id) FILTER (
        WHERE me.concept_id IS NOT NULL
      )::integer AS exposed_distinct
    FROM active_banks i
    JOIN public.concept_bank_nodes n
      ON n.bank_import_id = i.id
     AND n.node_type = 'category'
     AND n.versioned_descendant_concept_count > 0
    LEFT JOIN public.concept_bank_branch_concepts bc
      ON bc.bank_import_id = i.id
     AND bc.branch_node_id = n.id
    LEFT JOIN my_exposed_concepts me
      ON me.concept_id = bc.canonical_concept_id
    GROUP BY i.id, n.id, n.node_key, n.name, n.path_labels, n.depth, n.sort_order, n.versioned_descendant_concept_count
  ),
  bank_stats AS (
    SELECT
      i.id AS bank_import_id,
      i.bank_slug,
      i.bank_name,
      i.version_label,
      i.version_number,
      i.status,
      i.concept_count AS versioned_total,
      count(DISTINCT n.canonical_concept_id) FILTER (
        WHERE me.concept_id IS NOT NULL
      )::integer AS exposed_distinct
    FROM active_banks i
    LEFT JOIN public.concept_bank_nodes n
      ON n.bank_import_id = i.id
     AND n.canonical_concept_id IS NOT NULL
    LEFT JOIN my_exposed_concepts me
      ON me.concept_id = n.canonical_concept_id
    GROUP BY i.id, i.bank_slug, i.bank_name, i.version_label, i.version_number, i.status, i.concept_count
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'bankImportId', b.bank_import_id,
        'bankSlug', b.bank_slug,
        'bankName', b.bank_name,
        'versionLabel', b.version_label,
        'versionNumber', b.version_number,
        'status', b.status,
        'exposedDistinctConcepts', b.exposed_distinct,
        'versionedTotalConcepts', b.versioned_total,
        'coverageRatio', CASE
          WHEN b.versioned_total > 0 THEN round((b.exposed_distinct::numeric / b.versioned_total::numeric), 4)
          ELSE 0
        END,
        'branches', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'bankImportId', bs.bank_import_id,
                'bankSlug', b.bank_slug,
                'bankName', b.bank_name,
                'versionLabel', b.version_label,
                'branchNodeKey', bs.branch_node_key,
                'branchName', bs.branch_name,
                'pathLabel', bs.path_label,
                'depth', bs.depth,
                'exposedDistinctConcepts', bs.exposed_distinct,
                'versionedTotalConcepts', bs.versioned_total,
                'coverageRatio', CASE
                  WHEN bs.versioned_total > 0 THEN round((bs.exposed_distinct::numeric / bs.versioned_total::numeric), 4)
                  ELSE 0
                END,
                'badges', COALESCE(
                  (
                    SELECT jsonb_agg(
                      jsonb_build_object(
                        'config', jsonb_build_object(
                          'id', cfg.id,
                          'universeId', cfg.universe_id,
                          'bankImportId', cfg.bank_import_id,
                          'bankSlug', b.bank_slug,
                          'branchNodeKey', bs.branch_node_key,
                          'branchName', bs.branch_name,
                          'badgeSlug', cfg.badge_slug,
                          'badgeName', cfg.badge_name,
                          'badgeDescription', cfg.badge_description,
                          'minDistinctConcepts', cfg.min_distinct_concepts,
                          'minCoverageRatio', cfg.min_coverage_ratio,
                          'accentHex', cfg.accent_hex,
                          'isActive', cfg.is_active,
                          'createdAt', cfg.created_at
                        ),
                        'exposedCount', bs.exposed_distinct,
                        'versionedTotal', bs.versioned_total,
                        'coverageRatio', CASE
                          WHEN bs.versioned_total > 0 THEN round((bs.exposed_distinct::numeric / bs.versioned_total::numeric), 4)
                          ELSE 0
                        END,
                        'earned', (
                          cfg.is_active
                          AND bs.versioned_total > 0
                          AND bs.exposed_distinct >= cfg.min_distinct_concepts
                          AND (
                            cfg.min_coverage_ratio IS NULL
                            OR (bs.exposed_distinct::numeric / bs.versioned_total::numeric) >= cfg.min_coverage_ratio
                          )
                        ),
                        'remainingConcepts', GREATEST(
                          0,
                          GREATEST(
                            cfg.min_distinct_concepts,
                            CASE
                              WHEN cfg.min_coverage_ratio IS NOT NULL AND bs.versioned_total > 0
                                THEN ceil(cfg.min_coverage_ratio * bs.versioned_total)::integer
                              ELSE 0
                            END
                          ) - bs.exposed_distinct
                        )
                      )
                      ORDER BY cfg.min_distinct_concepts ASC, cfg.badge_name ASC
                    )
                    FROM public.concept_branch_badge_configs cfg
                    WHERE cfg.universe_id = p_universe_id
                      AND cfg.bank_import_id = bs.bank_import_id
                      AND cfg.branch_node_id = bs.branch_node_id
                      AND cfg.is_active = true
                  ),
                  '[]'::jsonb
                )
              )
              ORDER BY bs.sort_order ASC
            )
            FROM branch_stats bs
            WHERE bs.bank_import_id = b.bank_import_id
          ),
          '[]'::jsonb
        )
      )
      ORDER BY b.bank_name ASC
    ),
    '[]'::jsonb
  ) INTO v_result
  FROM bank_stats b;

  RETURN jsonb_build_object(
    'universeId', p_universe_id,
    'epistemicNote', 'Tracks distinct concept exposure against versioned branch counts. Exposure does not equal mastery.',
    'banks', v_result
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.import_hierarchical_concept_bank(uuid, text, text, jsonb, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_concept_bank_import(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_universe_concept_banks(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_concept_bank_hierarchy(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_universe_imported_concepts(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_branch_badge_config(uuid, uuid, text, text, text, text, integer, numeric, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_branch_coverage_summary(uuid) TO authenticated;
