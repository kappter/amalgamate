#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${1:-amalgamate_m1_verify}"
ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

cp -r "$ROOT_DIR/supabase" "$TMP_DIR/supabase"
chmod -R a+rX "$TMP_DIR"

sudo -u postgres dropdb --if-exists "$DB_NAME"
sudo -u postgres createdb "$DB_NAME"

# Create minimal Supabase auth schema & roles for standalone local PostgreSQL testing
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO anon, authenticated;
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY,
  email text,
  raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
  is_anonymous boolean DEFAULT false
);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;

-- Provision supabase_realtime publication to mirror live Supabase Realtime setup
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;
SQL

sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/migrations/202612030001_m1_core_schema.sql"
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/migrations/202612030002_m1_rls_and_rpcs.sql"
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/migrations/202612030003_m1_evidence_of_existence.sql"
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/migrations/202612040004_m1_1_exploration_badges_revisits.sql"
# Simulate pre-hardening raw publication of activity_events so Migration 0005 proves it removes it
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -c "ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_events;"
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/migrations/202612050005_m1_2_buzz_and_birth.sql"
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/migrations/202612060006_m1_3_seed_engine.sql"
# Prove Migration 0006 is strictly idempotent on re-run
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/migrations/202612060006_m1_3_seed_engine.sql"
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/seed/seed_bank_v1.sql"
sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$TMP_DIR/supabase/tests/rls_and_acceptance.sql"
