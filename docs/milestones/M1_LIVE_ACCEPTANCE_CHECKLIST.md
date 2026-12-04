# Milestone 1 Live Acceptance Checklist (Workstream A)

**Scope:** Founder-executed live verification against the existing production Supabase project (`https://kappter.github.io/amalgamate/` or local `pnpm dev` pointing to live Supabase `.env`).  
**Important honesty note:** Automated TypeScript checks, 66 Vitest unit tests, real local PostgreSQL 16 RLS/RPC tests, and headless Chromium E2E tests have been executed in the sandbox. Live verification against the production Supabase Auth/PostgreSQL project has **not** been executed from the sandbox (production database and secrets were intentionally untouched). Use this checklist to verify every live user workflow after applying additive migration `202612040004_m1_1_exploration_badges_revisits.sql` and deploying the reviewed build.

---

## Pre-Flight Checklist

1. **Apply additive Migration `0004` (only when ready):**
   - Run `supabase/migrations/202612040004_m1_1_exploration_badges_revisits.sql` in the Supabase SQL Editor (after verifying `0001`, `0002`, `0003`, and `seed_bank_v1.sql` are already applied).
   - Verify `SELECT id, name, threshold FROM public.badge_definitions ORDER BY threshold;` returns all 5 initial badges (`first_contact`, `spark_seeker`, `wanderer`, `voyager`, `cosmic_cartographer`).
2. **Verify Supabase Auth settings:**
   - **Authentication → URL Configuration:** Confirm Site URL and Redirect URLs include `https://kappter.github.io/amalgamate/` (and `http://localhost:5173/amalgamate/` if testing locally).
   - **Authentication → Providers → Email:** Confirm whether email confirmation is enabled (both enabled and disabled flows are handled cleanly by the Workstream A stabilization fix).
   - **Authentication → Settings:** Confirm Anonymous Sign-Ins are enabled if testing guest sessions.

---

## Live Verification Scenarios

### 1. Local-Only Exploration (Unauthenticated Baseline)
- [ ] Open Amalgamator in a fresh private/incognito window.
- [ ] Verify header shows `Local` and `Sign In` (never `Registered Participant`).
- [ ] Use Exploration Compass (`Explore`, `Up`, `Down`, `Left`, `Right`, `Drift`), Independent Targeting, Swipe-Up / `Potential` confirmation, and inspect the Passport.
- [ ] Confirm everything persists locally in `localStorage` without requiring login.

### 2. Email Registration with Email Confirmation Enabled (Fixes Dec 3 Live Defect #1 & #2)
- [ ] Open **Account / Sign In → Create Account** and register with a fresh test email + password.
- [ ] **Expected immediately after Sign Up (before clicking confirmation email):**
  - [ ] Modal displays **"Email Confirmation Pending (Not Signed In)"** with the exact email address.
  - [ ] Modal does **NOT** say `"Registered Participant"`.
  - [ ] Header shows `"Confirm Email"` (amber), NOT a signed-in participant name.
  - [ ] Modal does **NOT** show a `"Manage Shared Universes"` button.
  - [ ] Opening the **Universes** modal displays the active-session requirement banner (`"Confirm your email to activate shared universes"`) and disables universe creation/joining — eliminating the `"Authentication required"` RPC error!
  - [ ] Clicking **"Resend Confirmation Email"** succeeds cleanly without error.
- [ ] Click the confirmation link in the inbox, then sign in with email + password.
- [ ] **Expected after confirmation & sign-in:**
  - [ ] Modal displays **"Registered Participant"** with verified email and active session.
  - [ ] **Universes** modal unlocks private universe creation and invitation acceptance cleanly.

### 3. Anonymous Guest Session & Upgrade Path
- [ ] In a second private/incognito window, click **Account → Continue as Guest**.
- [ ] Confirm header shows guest display name and `"Guest"` badge.
- [ ] Confirm guest can create at most **1** private universe (creating a 2nd triggers the database abuse cap cleanly).
- [ ] Test upgrading guest to registered email + password inside Account modal; verify pending email verification status displays clearly until confirmed.

### 4. Private Shared Universe Creation, Invitations & Strict Universe Isolation
- [ ] As **Participant A** (confirmed registered user), create a private shared universe (e.g., `"M1.1 Live Verification Lab"`).
- [ ] Generate an invitation link/token and copy it.
- [ ] As **Participant B** (second browser/incognito session, signed in as Guest or Registered), paste the invitation link or visit `?invite=<token>` and join the universe.
- [ ] As **Participant C** (third browser/incognito session, signed in but **NOT** invited), verify Participant C cannot see the universe in their list and cannot query any encounters, evaluations, notes, evidence, or badges from it.

### 5. Blind-Until-Evaluated Buzz & Evidence of Existence
- [ ] As **Participant A**, open a concept pair in the shared universe, evaluate it as **"Already in existence"**, and attach an HTTPS evidence URL (e.g. Wikipedia or arXiv).
- [ ] As **Participant B**, open the exact same concept pair (even in reversed concept order) **before** evaluating.
  - [ ] Confirm Activity Strip shows activity exists (`1 evaluation · 1 participant`), while collective classification breakdown and Participant A's evidence remain **locked/hidden**.
- [ ] As **Participant B**, submit your own independent evaluation.
  - [ ] Confirm collective breakdown and Participant A's evidence immediately unlock.
  - [ ] Verify Participant A's evidence displays `"User-submitted · Unverified"`.
  - [ ] Test reporting an evidence item and confirm submission history stays preserved.

### 6. Canonical Revisits (E05) & Server-Derived Participation Badges (E03)
- [ ] As **Participant A**, refresh the browser page on the active encounter:
  - [ ] Confirm refreshing does **NOT** increment `Shared Revisits` in the Passport (deduplicated by `client_visit_key`).
- [ ] Navigate to a different encounter, then return to the previous pair (in either concept order):
  - [ ] Confirm `Shared Revisits` increments by `1`, while `Unique Configurations Encountered` stays unchanged.
- [ ] Open the **Passport** tab while connected to the shared universe:
  - [ ] Confirm `First Contact` badge is marked **Earned** with a server timestamp.
  - [ ] Submit a second evaluation on the **same** configuration (revision): confirm `Lifetime Evaluations` increases by 1, `Distinct Configurations Evaluated` does **NOT** increase, and no duplicate badge is awarded.

### 7. Local-to-Shared History Migration
- [ ] In **Universes → Import Local History**, import local encounters into the shared universe once, then run the exact same import a second time.
- [ ] Confirm the second run reports duplicates skipped (`0` duplicate records created), private conception notes remain private to their author, and historical imports do not claim verified universe-first pioneer status.

---

## Sign-Off Record (To Be Completed by Founder)

- **Date executed:** `____-__-__`
- **Supabase Project Ref:** `____________________`
- **Migration `0004` applied:** `[ ] Yes  [ ] Pending`
- **All live acceptance items passed:** `[ ] Yes  [ ] Issues noted below`
- **Notes:**
