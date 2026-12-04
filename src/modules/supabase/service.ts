import type { User } from "@supabase/supabase-js";
import type {
  EncounterMode,
  EvaluationClassification,
  EvidenceDraftInput,
  EvidencePreviewMetadata,
  EvidenceReportReason,
  EvidenceVerificationStatus,
  ProposedNextAction,
} from "../types";
import { validateEvidenceDraft } from "../evidence/urlSecurity";
import { getSupabaseClient } from "./client";
import type {
  AuthUserSummary,
  JoinUniverseResult,
  LocalMigrationPayload,
  LocalMigrationReceipt,
  SharedActivityItem,
  SharedBranchReceipt,
  SharedBuzzSummary,
  SharedConceptionNoteKind,
  SharedEncounterReceipt,
  SharedEvaluationReceipt,
  SharedEvidenceCollection,
  SharedExistenceEvidence,
  SharedLineageVersionItem,
  SharedUniverse,
  SignUpResult,
  UniverseInvitationResult,
  UniversePassportSummary,
  UniverseRole,
} from "./types";

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      "Supabase is not configured in this build. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable shared universes."
    );
  }
  return client;
}

export function mapSupabaseUser(user: User | null): AuthUserSummary | null {
  if (!user) return null;
  const isAnonymous = Boolean(user.is_anonymous);
  const metaName =
    typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "";
  const displayName =
    metaName ||
    (isAnonymous
      ? "Guest Explorer"
      : user.email
        ? user.email.split("@")[0]
        : "Explorer");

  return {
    id: user.id,
    email: user.email ?? null,
    displayName,
    isAnonymous,
    participationState: isAnonymous ? "anonymous_authenticated" : "registered",
    emailConfirmed: Boolean(user.email_confirmed_at),
    pendingEmailChange:
      typeof user.new_email === "string" && user.new_email.trim().length > 0
        ? user.new_email.trim()
        : null,
  };
}

/**
 * Pure interpreter for Supabase signUp() responses.
 *
 * Enforces Milestone 1.1 Stabilization invariant (Workstream A):
 * A participant is NEVER marked as a signed-in "Registered Participant" when
 * Supabase returns `session: null` (email confirmation pending). Shared-universe
 * actions strictly require an active session access token.
 */
export function deriveSignUpOutcome(
  data: {
    user: User | null;
    session: { access_token?: string | null; user?: User | null } | null;
  },
  submittedEmail: string
): SignUpResult {
  const cleanEmail = submittedEmail.trim().toLowerCase();
  const sessionActive = Boolean(
    data.session?.access_token && (data.session.user ?? data.user)
  );
  const alreadyRegisteredHint = Boolean(
    !sessionActive &&
      data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
  );

  if (sessionActive) {
    return {
      user: mapSupabaseUser(data.session?.user ?? data.user),
      sessionActive: true,
      emailConfirmationRequired: false,
      pendingEmail: null,
      alreadyRegisteredHint: false,
    };
  }

  return {
    user: null,
    sessionActive: false,
    emailConfirmationRequired: true,
    pendingEmail: cleanEmail || data.user?.email || null,
    alreadyRegisteredHint,
  };
}

async function requireAuthenticatedSession() {
  const client = requireClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token || !data.session.user) {
    throw new Error(
      "An active authenticated session is required for shared universes. If you recently registered, please confirm your email address and sign in first."
    );
  }
  return { client, session: data.session };
}

// ============================================================================
// Workstream B: Supabase Authentication (3 participation states + upgrade)
// ============================================================================

export async function restoreSession(): Promise<AuthUserSummary | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) {
    throw new Error(error.message);
  }
  if (!data.session?.access_token || !data.session.user) {
    return null;
  }
  return mapSupabaseUser(data.session.user);
}

export function subscribeAuthChanges(
  callback: (user: AuthUserSummary | null) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const {
    data: { subscription },
  } = client.auth.onAuthStateChange((_event, session) => {
    if (!session?.access_token || !session.user) {
      callback(null);
      return;
    }
    callback(mapSupabaseUser(session.user));
  });
  return () => subscription.unsubscribe();
}

export async function signInAnonymously(
  displayName?: string
): Promise<AuthUserSummary> {
  const client = requireClient();
  const cleanName = displayName?.trim() || "Guest Explorer";
  const { data, error } = await client.auth.signInAnonymously({
    options: {
      data: { display_name: cleanName.slice(0, 80) },
    },
  });
  if (error || !data.user) {
    throw new Error(
      error?.message ||
        "Anonymous sign-in failed. Confirm Anonymous Sign-Ins are enabled in your Supabase Auth settings."
    );
  }
  return mapSupabaseUser(data.user)!;
}

export async function signUpRegistered(
  email: string,
  password: string,
  displayName?: string
): Promise<SignUpResult> {
  const client = requireClient();
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName?.trim() || cleanEmail.split("@")[0];
  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { display_name: cleanName.slice(0, 80) },
      emailRedirectTo:
        typeof window !== "undefined" ? window.location.origin + window.location.pathname : undefined,
    },
  });
  if (error) {
    throw new Error(error.message);
  }
  return deriveSignUpOutcome(data, cleanEmail);
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  const client = requireClient();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error("Please enter the email address you registered with.");
  }
  const { error } = await client.auth.resend({
    type: "signup",
    email: cleanEmail,
    options: {
      emailRedirectTo:
        typeof window !== "undefined"
          ? window.location.origin + window.location.pathname
          : undefined,
    },
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function signInRegistered(
  email: string,
  password: string
): Promise<AuthUserSummary> {
  const client = requireClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error || !data.user || !data.session?.access_token) {
    throw new Error(error?.message || "Invalid email or password.");
  }
  return mapSupabaseUser(data.user)!;
}

/**
 * Seamless Anonymous -> Registered upgrade preserving user UUID and all
 * existing shared universe memberships, evaluations, notes, and proposals.
 */
export async function upgradeAnonymousAccount(
  email: string,
  password: string,
  displayName?: string
): Promise<{ user: AuthUserSummary; emailVerificationPending: boolean }> {
  const client = requireClient();
  const cleanEmail = email.trim().toLowerCase();
  const updatePayload: {
    email: string;
    password: string;
    data?: Record<string, string>;
  } = {
    email: cleanEmail,
    password,
  };
  if (displayName?.trim()) {
    updatePayload.data = { display_name: displayName.trim().slice(0, 80) };
  }

  const { data, error } = await client.auth.updateUser(updatePayload);
  if (error || !data.user) {
    throw new Error(error?.message || "Unable to upgrade anonymous account.");
  }

  const pendingVerification = Boolean(
    data.user.is_anonymous ||
      (data.user.new_email && data.user.new_email.toLowerCase() === cleanEmail) ||
      data.user.email?.toLowerCase() !== cleanEmail
  );

  return {
    user: mapSupabaseUser(data.user)!,
    emailVerificationPending: pendingVerification,
  };
}

export async function sendPasswordRecovery(email: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    {
      redirectTo:
        typeof window !== "undefined"
          ? window.location.origin + window.location.pathname
          : undefined,
    }
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function signOutAccount(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) {
    throw new Error(error.message);
  }
}

// ============================================================================
// Workstream D: Independent Universes & Invitations
// ============================================================================

export async function listMyUniverses(): Promise<SharedUniverse[]> {
  const client = requireClient();
  const { data, error } = await client
    .from("universe_memberships")
    .select(
      `
      role,
      universes!inner (
        id,
        slug,
        name,
        description,
        visibility,
        seed_bank_version,
        owner_id,
        created_at
      )
    `
    )
    .order("joined_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => {
    const u = (Array.isArray(row.universes)
      ? row.universes[0]
      : row.universes) as {
      id: string;
      slug: string;
      name: string;
      description: string;
      visibility: "private" | "invite_only";
      seed_bank_version: string;
      owner_id: string;
      created_at: string;
    };
    return {
      id: u.id,
      slug: u.slug,
      name: u.name,
      description: u.description,
      visibility: u.visibility,
      seedBankVersion: u.seed_bank_version,
      ownerId: u.owner_id,
      role: row.role as UniverseRole,
      createdAt: u.created_at,
    };
  });
}

export async function createPrivateUniverse(input: {
  name: string;
  description?: string;
  seedBankVersion?: string;
}): Promise<SharedUniverse> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("create_private_universe", {
    p_name: input.name.trim(),
    p_description: (input.description ?? "").trim(),
    p_seed_bank_version: input.seedBankVersion ?? "1.0.0",
  });
  if (error || !data) {
    throw new Error(error?.message || "Could not create private universe.");
  }
  const u = data as {
    id: string;
    slug: string;
    name: string;
    description: string;
    visibility: "private" | "invite_only";
    seed_bank_version: string;
    owner_id: string;
    created_at: string;
  };
  return {
    id: u.id,
    slug: u.slug,
    name: u.name,
    description: u.description,
    visibility: u.visibility,
    seedBankVersion: u.seed_bank_version,
    ownerId: u.owner_id,
    role: "owner",
    createdAt: u.created_at,
  };
}

export async function createUniverseInvitation(input: {
  universeId: string;
  role?: "participant" | "administrator";
  maxUses?: number;
  expiresInHours?: number;
  label?: string;
}): Promise<UniverseInvitationResult> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("create_universe_invitation", {
    p_universe_id: input.universeId,
    p_role: input.role ?? "participant",
    p_max_uses: input.maxUses ?? 10,
    p_expires_in_hours: input.expiresInHours ?? 168,
    p_label: input.label ?? "",
  });
  if (error || !data) {
    throw new Error(error?.message || "Could not create universe invitation.");
  }

  const raw = data as {
    invitation_id: string;
    universe_id: string;
    role: "participant" | "administrator";
    max_uses: number;
    expires_at: string;
    token: string;
  };

  const baseUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${window.location.pathname}`
      : "";
  const shareUrl = `${baseUrl}?invite=${encodeURIComponent(raw.token)}`;

  return {
    invitationId: raw.invitation_id,
    universeId: raw.universe_id,
    role: raw.role,
    maxUses: raw.max_uses,
    expiresAt: raw.expires_at,
    token: raw.token,
    shareUrl,
  };
}

export async function acceptUniverseInvitation(
  rawToken: string
): Promise<JoinUniverseResult> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("accept_universe_invitation", {
    p_raw_token: rawToken.trim(),
  });
  if (error || !data) {
    throw new Error(error?.message || "Invitation could not be accepted.");
  }
  const raw = data as {
    universe_id: string;
    universe_name: string;
    role: UniverseRole;
    already_member: boolean;
  };
  return {
    universeId: raw.universe_id,
    universeName: raw.universe_name,
    role: raw.role,
    alreadyMember: raw.already_member,
  };
}

// ============================================================================
// Workstream F: Shared Encounters, Evaluations, Accretion, Buzz & Activity Center
// ============================================================================

export async function recordSharedEncounter(input: {
  universeId: string;
  conceptStableKeys: string[];
  mode: EncounterMode;
  focusDisciplineId?: string | null;
  clientVisitKey?: string | null;
}): Promise<SharedEncounterReceipt> {
  const { client } = await requireAuthenticatedSession();
  // Backwards-compatible: try extended signature with p_client_visit_key if migration 0004 is deployed,
  // and gracefully fall back to the 4-arg M1 signature if 0004 has not yet been applied.
  let res = input.clientVisitKey
    ? await client.rpc("record_shared_encounter", {
        p_universe_id: input.universeId,
        p_concept_stable_keys: input.conceptStableKeys,
        p_mode: input.mode,
        p_focus_discipline_id: input.focusDisciplineId ?? null,
        p_client_visit_key: input.clientVisitKey,
      })
    : await client.rpc("record_shared_encounter", {
        p_universe_id: input.universeId,
        p_concept_stable_keys: input.conceptStableKeys,
        p_mode: input.mode,
        p_focus_discipline_id: input.focusDisciplineId ?? null,
      });

  if (
    res.error &&
    input.clientVisitKey &&
    /function|p_client_visit_key|argument/i.test(res.error.message)
  ) {
    res = await client.rpc("record_shared_encounter", {
      p_universe_id: input.universeId,
      p_concept_stable_keys: input.conceptStableKeys,
      p_mode: input.mode,
      p_focus_discipline_id: input.focusDisciplineId ?? null,
    });
  }

  const { data, error } = res;
  if (error || !data) {
    throw new Error(error?.message || "Failed to record shared encounter.");
  }
  const raw = data as {
    amalgamation_id: string;
    amalgamation_version_id: string;
    canonical_concept_key: string;
    reused_existing: boolean;
    is_revisit?: boolean;
    user_revisit_count?: number;
  };
  return {
    amalgamationId: raw.amalgamation_id,
    amalgamationVersionId: raw.amalgamation_version_id,
    canonicalConceptKey: raw.canonical_concept_key,
    reusedExisting: raw.reused_existing,
    isRevisit: Boolean(raw.is_revisit),
    userRevisitCount:
      typeof raw.user_revisit_count === "number"
        ? raw.user_revisit_count
        : undefined,
  };
}

export async function submitSharedEvaluation(input: {
  universeId: string;
  amalgamationVersionId: string;
  assessment: EvaluationClassification;
  nextDirection?: ProposedNextAction | null;
  confidence?: number | null;
  rationale?: string | null;
  claimPioneer?: boolean;
}): Promise<SharedEvaluationReceipt> {
  const client = requireClient();
  const { data, error } = await client.rpc("submit_shared_evaluation", {
    p_universe_id: input.universeId,
    p_amalgamation_version_id: input.amalgamationVersionId,
    p_assessment: input.assessment,
    p_next_direction: input.nextDirection ?? null,
    p_confidence: input.confidence ?? null,
    p_rationale: input.rationale ?? null,
    p_claim_pioneer: Boolean(input.claimPioneer),
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to record shared evaluation.");
  }
  const raw = data as {
    evaluation_id: string;
    revision_number: number;
    server_recorded_at: string;
    pioneer_recorded: boolean;
    pioneer_proposal_id: string | null;
  };
  return {
    evaluationId: raw.evaluation_id,
    revisionNumber: raw.revision_number,
    serverRecordedAt: raw.server_recorded_at,
    pioneerRecorded: raw.pioneer_recorded,
    pioneerProposalId: raw.pioneer_proposal_id,
  };
}

export async function branchSharedAmalgamation(input: {
  universeId: string;
  parentVersionId: string;
  addedConceptStableKey: string;
  role?: string | null;
  accretionReason?: string | null;
}): Promise<SharedBranchReceipt> {
  const client = requireClient();
  const { data, error } = await client.rpc("branch_shared_amalgamation", {
    p_universe_id: input.universeId,
    p_parent_version_id: input.parentVersionId,
    p_added_concept_stable_key: input.addedConceptStableKey,
    p_role: input.role ?? null,
    p_accretion_reason: input.accretionReason ?? null,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to branch shared configuration.");
  }
  const raw = data as {
    amalgamation_id: string;
    amalgamation_version_id: string;
    version_number: number;
    canonical_concept_key: string;
    parent_version_id: string;
  };
  return {
    amalgamationId: raw.amalgamation_id,
    amalgamationVersionId: raw.amalgamation_version_id,
    versionNumber: raw.version_number,
    canonicalConceptKey: raw.canonical_concept_key,
    parentVersionId: raw.parent_version_id,
  };
}

export async function saveSharedPrivateNote(input: {
  universeId: string;
  amalgamationId: string;
  amalgamationVersionId: string;
  canonicalConceptKey: string;
  authorUserId: string;
  kind: SharedConceptionNoteKind;
  body: string;
  visibility?: "private" | "universe";
}): Promise<void> {
  const client = requireClient();
  const { error } = await client.from("conception_notes").insert({
    universe_id: input.universeId,
    amalgamation_id: input.amalgamationId,
    amalgamation_version_id: input.amalgamationVersionId,
    canonical_concept_key: input.canonicalConceptKey,
    author_user_id: input.authorUserId,
    note_kind: input.kind,
    body: input.body.trim(),
    visibility: input.visibility ?? "private",
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function getCanonicalBuzzSummary(
  universeId: string,
  canonicalConceptKey: string
): Promise<SharedBuzzSummary> {
  const client = requireClient();
  const { data, error } = await client.rpc("get_canonical_buzz_summary", {
    p_universe_id: universeId,
    p_canonical_key: canonicalConceptKey,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to fetch shared activity summary.");
  }
  const raw = data as {
    canonical_concept_key: string;
    total_evaluation_events: number;
    distinct_participants: number;
    distinct_versions: number;
    visible_conception_notes: number;
    has_verified_pioneer: boolean;
    pioneer_recorded_at: string | null;
    is_caller_pioneer: boolean;
    caller_has_evaluated: boolean;
    collective_breakdown: Partial<Record<EvaluationClassification, number>> | null;
  };
  return {
    canonicalConceptKey: raw.canonical_concept_key,
    totalEvaluationEvents: raw.total_evaluation_events,
    distinctParticipants: raw.distinct_participants,
    distinctVersions: raw.distinct_versions,
    visibleConceptionNotes: raw.visible_conception_notes,
    hasVerifiedPioneer: raw.has_verified_pioneer,
    pioneerRecordedAt: raw.pioneer_recorded_at,
    isCallerPioneer: raw.is_caller_pioneer,
    callerHasEvaluated: raw.caller_has_evaluated,
    collectiveBreakdown: raw.collective_breakdown,
  };
}

export async function listUniverseActivity(
  universeId: string,
  currentUserId: string
): Promise<SharedActivityItem[]> {
  const client = requireClient();
  const [{ data: events, error: evErr }, { data: reads, error: rdErr }] =
    await Promise.all([
      client
        .from("activity_events")
        .select(
          "id, universe_id, actor_user_id, target_user_id, event_type, amalgamation_id, amalgamation_version_id, canonical_concept_key, summary, is_imported, server_recorded_at"
        )
        .eq("universe_id", universeId)
        .order("server_recorded_at", { ascending: false })
        .limit(60),
      client
        .from("notification_read_states")
        .select("activity_event_id")
        .eq("universe_id", universeId)
        .eq("user_id", currentUserId),
    ]);

  if (evErr) throw new Error(evErr.message);
  if (rdErr) throw new Error(rdErr.message);

  const readSet = new Set(
    (reads ?? []).map((r) => r.activity_event_id as string)
  );

  return (events ?? []).map((ev) => ({
    id: ev.id as string,
    universeId: ev.universe_id as string,
    actorUserId: ev.actor_user_id as string,
    targetUserId: (ev.target_user_id as string | null) ?? null,
    eventType: ev.event_type as string,
    amalgamationId: (ev.amalgamation_id as string | null) ?? null,
    amalgamationVersionId: (ev.amalgamation_version_id as string | null) ?? null,
    canonicalConceptKey: (ev.canonical_concept_key as string | null) ?? null,
    summary: (ev.summary as string) ?? "",
    isImported: Boolean(ev.is_imported),
    serverRecordedAt: ev.server_recorded_at as string,
    isRead:
      ev.actor_user_id === currentUserId || readSet.has(ev.id as string),
  }));
}

export async function markActivityEventsRead(
  universeId: string,
  eventIds: string[]
): Promise<number> {
  if (eventIds.length === 0) return 0;
  const client = requireClient();
  const { data, error } = await client.rpc("mark_notifications_read", {
    p_universe_id: universeId,
    p_event_ids: eventIds,
  });
  if (error) {
    throw new Error(error.message);
  }
  return Number(data ?? 0);
}

export async function listSharedLineageVersions(
  universeId: string
): Promise<SharedLineageVersionItem[]> {
  const client = requireClient();
  const { data, error } = await client
    .from("amalgamation_versions")
    .select(
      `
      id,
      amalgamation_id,
      version_number,
      parent_version_id,
      canonical_concept_key,
      accretion_reason,
      created_by,
      server_recorded_at,
      is_imported,
      original_recorded_at
    `
    )
    .eq("universe_id", universeId)
    .order("server_recorded_at", { ascending: false })
    .limit(50);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    amalgamationId: row.amalgamation_id as string,
    versionNumber: row.version_number as number,
    parentVersionId: (row.parent_version_id as string | null) ?? null,
    canonicalConceptKey: row.canonical_concept_key as string,
    constituentKeys: String(row.canonical_concept_key ?? "")
      .split("::")
      .filter(Boolean),
    accretionReason: (row.accretion_reason as string | null) ?? null,
    createdBy: row.created_by as string,
    serverRecordedAt: row.server_recorded_at as string,
    isImported: Boolean(row.is_imported),
    originalRecordedAt: (row.original_recorded_at as string | null) ?? null,
  }));
}

// ============================================================================
// Workstream G: Explicit Local History Migration
// ============================================================================

export async function importLocalHistoryToUniverse(
  universeId: string,
  payload: LocalMigrationPayload
): Promise<LocalMigrationReceipt> {
  const client = requireClient();
  const { data, error } = await client.rpc("import_local_history", {
    p_universe_id: universeId,
    p_payload: payload,
  });
  if (error || !data) {
    throw new Error(error?.message || "Local history migration failed.");
  }
  const raw = data as {
    amalgamations_imported: number;
    versions_imported: number;
    evaluations_imported: number;
    private_notes_imported: number;
    duplicates_skipped: number;
  };
  return {
    amalgamationsImported: raw.amalgamations_imported,
    versionsImported: raw.versions_imported,
    evaluationsImported: raw.evaluations_imported,
    privateNotesImported: raw.private_notes_imported,
    duplicatesSkipped: raw.duplicates_skipped,
  };
}

// ============================================================================
// Milestone 1 Addendum: Evidence of Existence
// ============================================================================

interface RawEvidenceRow {
  id: string;
  universe_id: string;
  amalgamation_id: string;
  amalgamation_version_id: string;
  canonical_concept_key: string;
  evaluation_id: string | null;
  contributor_user_id: string;
  contributor_display_name?: string;
  artifact_name: string;
  source_url: string;
  source_domain: string;
  thumbnail_url: string | null;
  explanation: string;
  attribution_label: string | null;
  preview_metadata: EvidencePreviewMetadata | null;
  verification_status: EvidenceVerificationStatus;
  verified_by: string | null;
  verified_at: string | null;
  verification_note: string | null;
  is_imported: boolean;
  original_recorded_at: string | null;
  server_recorded_at: string;
  report_count?: number;
  report_reasons?: EvidenceReportReason[];
  caller_reported_reasons?: EvidenceReportReason[];
}

function mapSharedEvidenceRow(row: RawEvidenceRow): SharedExistenceEvidence {
  return {
    id: row.id,
    universeId: row.universe_id,
    amalgamationId: row.amalgamation_id,
    amalgamationVersionId: row.amalgamation_version_id,
    canonicalConceptKey: row.canonical_concept_key,
    evaluationId: row.evaluation_id ?? null,
    contributorUserId: row.contributor_user_id,
    contributorDisplayName: row.contributor_display_name || "Participant",
    artifactName: row.artifact_name,
    sourceUrl: row.source_url,
    sourceDomain: row.source_domain,
    thumbnailUrl: row.thumbnail_url ?? null,
    explanation: row.explanation,
    attributionLabel: row.attribution_label ?? null,
    previewMetadata: row.preview_metadata ?? {},
    verificationStatus: row.verification_status ?? "user_submitted",
    verifiedBy: row.verified_by ?? null,
    verifiedAt: row.verified_at ?? null,
    verificationNote: row.verification_note ?? null,
    isImported: Boolean(row.is_imported),
    originalRecordedAt: row.original_recorded_at ?? null,
    serverRecordedAt: row.server_recorded_at,
    reportCount: Number(row.report_count ?? 0),
    reportReasons: Array.isArray(row.report_reasons) ? row.report_reasons : [],
    callerReportedReasons: Array.isArray(row.caller_reported_reasons)
      ? row.caller_reported_reasons
      : [],
  };
}

export async function submitSharedEvidence(input: {
  universeId: string;
  amalgamationVersionId: string;
  evaluationId?: string | null;
  draft: EvidenceDraftInput;
}): Promise<SharedExistenceEvidence> {
  const checked = validateEvidenceDraft(input.draft);
  if (!checked.ok) {
    throw new Error(checked.errors[0] || "Invalid evidence submission.");
  }
  const client = requireClient();
  const { data, error } = await client.rpc("submit_existence_evidence", {
    p_universe_id: input.universeId,
    p_amalgamation_version_id: input.amalgamationVersionId,
    p_artifact_name: checked.value.artifactName,
    p_source_url: checked.value.sourceUrl,
    p_explanation: checked.value.explanation,
    p_evaluation_id: input.evaluationId ?? null,
    p_thumbnail_url: checked.value.thumbnailUrl ?? null,
    p_attribution_label: checked.value.attributionLabel ?? null,
    p_preview_metadata: checked.value.previewMetadata,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to submit supporting evidence.");
  }
  return mapSharedEvidenceRow(data as RawEvidenceRow);
}

export async function getSharedAmalgamationEvidence(
  universeId: string,
  canonicalConceptKey: string
): Promise<SharedEvidenceCollection> {
  const client = requireClient();
  const { data, error } = await client.rpc("get_amalgamation_evidence", {
    p_universe_id: universeId,
    p_canonical_concept_key: canonicalConceptKey,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to fetch amalgamation evidence.");
  }
  const raw = data as {
    unlocked: boolean;
    canonical_concept_key: string;
    evidence: RawEvidenceRow[];
  };
  return {
    unlocked: Boolean(raw.unlocked),
    canonicalConceptKey: raw.canonical_concept_key,
    evidence: Array.isArray(raw.evidence)
      ? raw.evidence.map(mapSharedEvidenceRow)
      : [],
  };
}

export async function reportSharedEvidence(input: {
  universeId: string;
  evidenceId: string;
  reason: EvidenceReportReason;
  details?: string;
}): Promise<{ evidenceId: string; reason: EvidenceReportReason; reportCount: number }> {
  const client = requireClient();
  const { data, error } = await client.rpc("report_existence_evidence", {
    p_universe_id: input.universeId,
    p_evidence_id: input.evidenceId,
    p_reason: input.reason,
    p_details: input.details?.trim() || null,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to report evidence source.");
  }
  const raw = data as {
    evidence_id: string;
    reason: EvidenceReportReason;
    report_count: number;
  };
  return {
    evidenceId: raw.evidence_id,
    reason: raw.reason,
    reportCount: Number(raw.report_count ?? 1),
  };
}

export async function reviewSharedEvidence(input: {
  universeId: string;
  evidenceId: string;
  verificationStatus: EvidenceVerificationStatus;
  verificationNote?: string;
}): Promise<SharedExistenceEvidence> {
  const client = requireClient();
  const { data, error } = await client.rpc("review_existence_evidence", {
    p_universe_id: input.universeId,
    p_evidence_id: input.evidenceId,
    p_verification_status: input.verificationStatus,
    p_verification_note: input.verificationNote?.trim() || null,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to update evidence verification status.");
  }
  return mapSharedEvidenceRow(data as RawEvidenceRow);
}

// ============================================================================
// Milestone 1.1: Universe Passport Summary (Revisits + Participation Badges)
// ============================================================================

export async function getMyUniversePassportSummary(
  universeId: string
): Promise<UniversePassportSummary | null> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("get_my_universe_passport_summary", {
    p_universe_id: universeId,
  });
  if (error) {
    // Gracefully return null when migration 0004 has not yet been applied
    if (/get_my_universe_passport_summary|does not exist|schema cache/i.test(error.message)) {
      return null;
    }
    throw new Error(error.message);
  }
  if (!data) return null;
  const raw = data as {
    universe_id: string;
    total_encounters: number;
    unique_configurations_encountered: number;
    revisit_count: number;
    revisited_configurations_count: number;
    lifetime_evaluations: number;
    distinct_configurations_evaluated: number;
    position_changes: number;
    reasoned_position_changes: number;
    verified_pioneer_count: number;
    accretion_contributions: number;
    evidence_submissions: number;
    earned_badges?: Array<{
      badge_id: string;
      name: string;
      description: string;
      threshold: number;
      qualifying_count: number;
      awarded_at: string;
    }>;
  };
  return {
    universeId: raw.universe_id,
    totalEncounters: Number(raw.total_encounters ?? 0),
    uniqueConfigurationsEncountered: Number(
      raw.unique_configurations_encountered ?? 0
    ),
    revisitCount: Number(raw.revisit_count ?? 0),
    revisitedConfigurationsCount: Number(
      raw.revisited_configurations_count ?? 0
    ),
    lifetimeEvaluations: Number(raw.lifetime_evaluations ?? 0),
    distinctConfigurationsEvaluated: Number(
      raw.distinct_configurations_evaluated ?? 0
    ),
    positionChanges: Number(raw.position_changes ?? 0),
    reasonedPositionChanges: Number(raw.reasoned_position_changes ?? 0),
    verifiedPioneerCount: Number(raw.verified_pioneer_count ?? 0),
    accretionContributions: Number(raw.accretion_contributions ?? 0),
    evidenceSubmissions: Number(raw.evidence_submissions ?? 0),
    earnedBadges: Array.isArray(raw.earned_badges)
      ? raw.earned_badges.map((b) => ({
          badgeId: b.badge_id,
          name: b.name,
          description: b.description,
          threshold: Number(b.threshold),
          qualifyingCount: Number(b.qualifying_count),
          awardedAt: b.awarded_at,
        }))
      : [],
  };
}
