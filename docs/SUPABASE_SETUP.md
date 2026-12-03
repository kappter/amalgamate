# Amalgamator — Supabase & GitHub Pages Setup Guide (Milestone 1)

This guide explains how to connect your own free Supabase project to Amalgamator and deploy it through GitHub Pages at `https://<username>.github.io/amalgamate/`.

> **Zero-account guarantee:** Amalgamator continues to run in full **Personal Local Universe** mode even when Supabase environment variables are not configured. No paid infrastructure or proprietary hosting is required.

---

## 1. Create a Free Supabase Project

1. Sign in to [Supabase](https://supabase.com/) and create a new project (Free tier works cleanly for Milestone 1).
2. Wait for the PostgreSQL database to finish provisioning.
3. Open **Project Settings → API** and note two **public** values:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **anon / publishable public key** (`eyJ...` or `sb_publishable_...`)
4. **Security rule:** NEVER place `service_role` or `sb_secret_...` keys in `.env.local`, Vite config, GitHub Pages build variables, or browser code. All security is enforced by PostgreSQL Row-Level Security (RLS).

---

## 2. Apply SQL Migrations & Seed Bank

You can apply the version-controlled SQL files either through the **Supabase Dashboard SQL Editor** or the **Supabase CLI**.

### Option A: Supabase Dashboard SQL Editor (Fastest)

Run the four SQL files in exact order in **SQL Editor → New Query**:

1. `supabase/migrations/202612030001_m1_core_schema.sql` — creates all 18 tables, constraints, canonical-key helpers, indexes, and automatic profile-sync trigger.
2. `supabase/migrations/202612030002_m1_rls_and_rpcs.sql` — enables RLS on all 18 tables, defines security policies, and installs the 9 transactional RPCs.
3. `supabase/migrations/202612030003_m1_evidence_of_existence.sql` — adds the `existence_evidence` and `evidence_reports` tables, SQL HTTPS/anti-SSRF URL validation, blind-until-evaluated evidence RLS policies, and 4 transactional evidence RPCs.
4. `supabase/seed/seed_bank_v1.sql` — idempotently populates the 11 disciplines, `seed-bank-v1` (v1.0.0), and all 100 foundational concepts (`concepts` + `concept_versions`).

*(If `src/data/seed-bank-v1.json` is updated later, regenerate `supabase/seed/seed_bank_v1.sql` with `node scripts/generate-seed-sql.mjs`.)*

### Option B: Supabase CLI

```bash
supabase link --project-ref <your-project-ref>
supabase db push
psql "$SUPABASE_DB_URL" -f supabase/seed/seed_bank_v1.sql
```

---

## 3. Configure Supabase Authentication

In the Supabase Dashboard, go to **Authentication → Providers / Sign In**:

1. **Email Provider:** Enabled (default). Enable **Confirm email** for production security, or leave disabled during private testing for instant sign-up.
2. **Anonymous Sign-Ins:** Enable **Allow anonymous sign-ins** (under **Authentication → Settings → User Signups**). This powers Milestone 1's second participation state (anonymous authenticated guest joining an invited universe) and supports seamless `updateUser()` upgrades to a permanent registered account without losing contributions.
3. **URL Configuration (Authentication → URL Configuration):**
   - **Site URL:** `https://kappter.github.io/amalgamate/`
   - **Additional Redirect URLs:**
     - `http://localhost:5173/amalgamate/`
     - `http://localhost:4173/amalgamate/`
     - `https://kappter.github.io/amalgamate/**`
4. **Abuse Protection (Recommended):** Enable Supabase's built-in Auth rate limits and optional CAPTCHA (Turnstile/hCaptcha) if opening anonymous sign-ins publicly. Milestone 1 also enforces database-level caps (max 2 owned universes per anonymous user, max 25 active invitations per universe, expiring hashed invite tokens).

---

## 4. Local Development Environment Variables

Copy `.env.example` to `.env.local` (ignored by Git via `.gitignore`):

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-supabase-anon-key
VITE_BASE_PATH=/amalgamate/
```

Run locally:

```bash
pnpm install --frozen-lockfile
pnpm dev
# Opens http://localhost:5173/amalgamate/
```

To verify local-only mode without Supabase, leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` empty or unset — the application automatically runs cleanly in Personal Local Universe mode without faking shared activity.

---

## 5. GitHub Pages Deployment Instructions

The workflow `.github/workflows/deploy-pages.yml` builds the static bundle at `VITE_BASE_PATH=/amalgamate/`, copies `dist/index.html` to `dist/404.html` for SPA routing, and deploys to GitHub Pages when merged to `main`.

1. In your GitHub repository, open **Settings → Secrets and variables → Actions**.
2. Under the **Variables** tab (recommended for public browser config) or **Secrets** tab, add:
   - `VITE_SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `<your-public-supabase-anon-key>`
3. In **Settings → Pages**, ensure **Source** is set to **GitHub Actions**.
4. Review and merge `milestone-1/first-contact` into `main` when ready. GitHub Actions will run `pnpm check`, `pnpm test`, `pnpm build`, and publish to `https://<username>.github.io/amalgamate/`.

---

## 6. Running Automated Database Security Tests (PostgreSQL)

You can verify the migrations, seed bank, RLS isolation, blind-until-evaluated enforcement, transactional pioneer attribution, and local migration deduplication against any local PostgreSQL 16+ instance:

```bash
createdb amalgamate_m1_test
psql -d amalgamate_m1_test -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_acceptance.sql
```

The test harness creates mock `auth.users` / `auth.uid()` stubs inside a clean test database, executes both migrations and `seed_bank_v1.sql`, and asserts all Workstream E & Workstream H multi-tenant security invariants using real PostgreSQL RLS enforcement (`SET LOCAL ROLE authenticated`).
