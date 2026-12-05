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
  ContentReportReason,
  HeartbeatBatchResult,
  JoinUniverseResult,
  LocalMigrationPayload,
  LocalMigrationReceipt,
  ModerationAuditEntry,
  ModerationTargetType,
  SharedActivityItem,
  SharedAmalgamationBuzzDetail,
  SharedAmalgamationComment,
  SharedBranchReceipt,
  SharedBuzzSummary,
  SharedConceptionNoteKind,
  SharedEncounterReceipt,
  SharedEvaluationReceipt,
  SharedEvidenceCollection,
  SharedExistenceEvidence,
  SharedLineageVersionItem,
  SharedProposedName,
  SharedResolvedAmalgamation,
  SharedUniverse,
  SignUpResult,
  UniverseBornConceptItem,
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
  _currentUserId: string
): Promise<SharedActivityItem[]> {
  // Direct reads on public.activity_events are revoked at the database layer in
  // Migration 0005 to preserve epistemic independence. Always route through the
  // caller-filtered SECURITY DEFINER RPC get_universe_activity_since.
  const batch = await getUniverseActivitySince(universeId, null, 60);
  return batch?.events ?? [];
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

// ============================================================================
// Milestone 1.2: The Buzz and the Birth (B01 - B08)
// ============================================================================

function isMissingMigration0005Error(message: string): boolean {
  return /does not exist|schema cache|could not find the function/i.test(message);
}

export async function getUniverseActivitySince(
  universeId: string,
  sinceTs?: string | null,
  limit = 50
): Promise<HeartbeatBatchResult | null> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("get_universe_activity_since", {
    p_universe_id: universeId,
    p_since_ts: sinceTs ?? null,
    p_limit: limit,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return null;
    throw new Error(error.message);
  }
  if (!data) return null;
  const raw = data as {
    universe_id: string;
    events?: Array<{
      id: string;
      universe_id: string;
      actor_user_id: string | null;
      actor_display_name?: string;
      target_user_id: string | null;
      event_type: string;
      amalgamation_id: string | null;
      amalgamation_version_id: string | null;
      canonical_concept_key: string | null;
      summary: string;
      sound_cue?: "silent" | "recognition" | "convergence" | "birth";
      caller_has_evaluated?: boolean;
      target_masked?: boolean;
      is_read: boolean;
      server_recorded_at: string;
    }>;
    unread_count?: number;
    latest_server_ts?: string | null;
  };
  return {
    universeId: raw.universe_id,
    events: Array.isArray(raw.events)
      ? raw.events.map((e) => ({
          id: e.id,
          universeId: e.universe_id,
          actorUserId: e.actor_user_id ?? null,
          actorDisplayName: e.actor_display_name || "Explorer",
          targetUserId: e.target_user_id ?? null,
          eventType: e.event_type,
          amalgamationId: e.amalgamation_id ?? null,
          amalgamationVersionId: e.amalgamation_version_id ?? null,
          canonicalConceptKey: e.canonical_concept_key ?? null,
          summary: e.summary ?? "",
          soundCue: e.sound_cue ?? "silent",
          callerHasEvaluated: Boolean(e.caller_has_evaluated),
          targetMasked: Boolean(e.target_masked),
          isRead: Boolean(e.is_read),
          serverRecordedAt: e.server_recorded_at,
        }))
      : [],
    unreadCount: Number(raw.unread_count ?? 0),
    latestServerTs: raw.latest_server_ts ?? null,
  };
}

/**
 * Subscribes to live Supabase Realtime INSERT pulses on the sanitized
 * `public.universe_heartbeat_pulses` table (which carries zero target configuration IDs,
 * zero actor IDs, zero summaries, and zero evaluation metadata), strictly filtered to
 * the active universe_id. Always returns an unsubscribe function.
 */
export function subscribeUniverseHeartbeat(
  universeId: string,
  onSignal: () => void,
  onStatus?: (status: string) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const channel = client
    .channel(`amalgamator:heartbeat:${universeId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "universe_heartbeat_pulses",
        filter: `universe_id=eq.${universeId}`,
      },
      () => {
        onSignal();
      }
    )
    .subscribe((status) => {
      onStatus?.(status);
    });

  return () => {
    client.removeChannel(channel).catch(() => {});
  };
}

export async function getSharedAmalgamationById(
  universeId: string,
  amalgamationId: string
): Promise<SharedResolvedAmalgamation> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("get_shared_amalgamation_by_id", {
    p_universe_id: universeId,
    p_amalgamation_id: amalgamationId,
  });
  if (error || !data) {
    throw new Error(error?.message || "Amalgamation not found in this universe.");
  }
  const raw = data as {
    amalgamation_id: string;
    universe_id: string;
    root_canonical_key: string;
    version_id: string;
    version_number: number;
    canonical_concept_key: string;
    mode: EncounterMode;
    focus_discipline_id: string | null;
    server_recorded_at: string;
    has_evaluated: boolean;
    constituents?: Array<{
      concept_id: string;
      stable_key: string;
      discipline_id: string;
      universe_id: string | null;
      is_user_proposed: boolean;
      name: string;
      subtopic: string;
      definition: string;
      difficulty: string;
      role: string | null;
      position_index: number;
    }>;
  };
  return {
    amalgamationId: raw.amalgamation_id,
    universeId: raw.universe_id,
    rootCanonicalKey: raw.root_canonical_key,
    versionId: raw.version_id,
    versionNumber: Number(raw.version_number ?? 1),
    canonicalConceptKey: raw.canonical_concept_key,
    mode: raw.mode,
    focusDisciplineId: raw.focus_discipline_id ?? null,
    serverRecordedAt: raw.server_recorded_at,
    hasEvaluated: Boolean(raw.has_evaluated),
    constituents: Array.isArray(raw.constituents)
      ? raw.constituents.map((c) => ({
          conceptId: c.concept_id,
          stableKey: c.stable_key,
          disciplineId: c.discipline_id,
          universeId: c.universe_id ?? null,
          isUserProposed: Boolean(c.is_user_proposed),
          name: c.name,
          subtopic: c.subtopic,
          definition: c.definition,
          difficulty: c.difficulty,
          role: c.role ?? null,
          positionIndex: Number(c.position_index ?? 0),
        }))
      : [],
  };
}

export async function getAmalgamationBuzzDetail(
  universeId: string,
  amalgamationId: string
): Promise<SharedAmalgamationBuzzDetail | null> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("get_amalgamation_buzz_detail", {
    p_universe_id: universeId,
    p_amalgamation_id: amalgamationId,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return null;
    throw new Error(error.message);
  }
  if (!data) return null;
  const raw = data as {
    amalgamation_id: string;
    universe_id: string;
    canonical_concept_key: string;
    unlocked: boolean;
    can_moderate: boolean;
    can_approve_birth: boolean;
    raw_encounters: number;
    distinct_participants: number;
    convergence: {
      raw_encounters: number;
      distinct_participants: number;
      initial_independent_evaluations: number;
      subsequent_revisions: number;
      distinct_potential_recognizers: number;
      blind_initial_potential_recognizers: number;
      review_ready: boolean;
      governance_config: {
        min_distinct_participants: number;
        min_potential_recognizers: number;
        min_potential_ratio: number;
        require_explicit_admin_approval: boolean;
        policy_label: string;
      };
    } | null;
    my_proposed_names?: Array<{
      id: string;
      proposer_user_id: string;
      proposer_display_name?: string;
      proposed_name: string;
      rationale: string | null;
      status: "proposed" | "accepted" | "rejected" | "withdrawn";
      moderation_status: "visible" | "quarantined";
      quarantine_reason?: string | null;
      server_recorded_at: string;
      report_count?: number;
    }>;
    proposed_names?: Array<{
      id: string;
      proposer_user_id: string;
      proposer_display_name?: string;
      proposed_name: string;
      rationale: string | null;
      status: "proposed" | "accepted" | "rejected" | "withdrawn";
      moderation_status: "visible" | "quarantined";
      quarantine_reason?: string | null;
      server_recorded_at: string;
      report_count?: number;
    }>;
    comments?: Array<{
      id: string;
      author_user_id: string;
      author_display_name?: string;
      body: string;
      moderation_status: "visible" | "quarantined";
      quarantine_reason?: string | null;
      server_recorded_at: string;
      report_count?: number;
    }>;
    birth: {
      id: string;
      born_concept_id: string;
      born_concept_stable_key: string;
      accepted_name_id: string | null;
      accepted_name: string;
      definition: string;
      discipline_id: string;
      distinct_recognizers_count: number;
      distinct_participants_count: number;
      governance_decision_note: string;
      approved_by: string;
      approved_by_name?: string;
      birth_recorded_at: string;
      provenance_snapshot?: Record<string, unknown>;
    } | null;
  };

  const mapName = (
    n: NonNullable<typeof raw.proposed_names>[number]
  ): SharedProposedName => ({
    id: n.id,
    proposerUserId: n.proposer_user_id,
    proposerDisplayName: n.proposer_display_name || "Explorer",
    proposedName: n.proposed_name,
    rationale: n.rationale ?? null,
    status: n.status,
    moderationStatus: n.moderation_status,
    quarantineReason: n.quarantine_reason ?? null,
    serverRecordedAt: n.server_recorded_at,
    reportCount: Number(n.report_count ?? 0),
  });

  const mapComment = (
    c: NonNullable<typeof raw.comments>[number]
  ): SharedAmalgamationComment => ({
    id: c.id,
    authorUserId: c.author_user_id,
    authorDisplayName: c.author_display_name || "Explorer",
    body: c.body,
    moderationStatus: c.moderation_status,
    quarantineReason: c.quarantine_reason ?? null,
    serverRecordedAt: c.server_recorded_at,
    reportCount: Number(c.report_count ?? 0),
  });

  return {
    amalgamationId: raw.amalgamation_id,
    universeId: raw.universe_id,
    canonicalConceptKey: raw.canonical_concept_key,
    unlocked: Boolean(raw.unlocked),
    canModerate: Boolean(raw.can_moderate),
    canApproveBirth: Boolean(raw.can_approve_birth),
    rawEncounters: Number(raw.raw_encounters ?? 0),
    distinctParticipants: Number(raw.distinct_participants ?? 0),
    convergence: raw.convergence
      ? {
          rawEncounters: Number(raw.convergence.raw_encounters ?? 0),
          distinctParticipants: Number(raw.convergence.distinct_participants ?? 0),
          initialIndependentEvaluations: Number(
            raw.convergence.initial_independent_evaluations ?? 0
          ),
          subsequentRevisions: Number(raw.convergence.subsequent_revisions ?? 0),
          distinctPotentialRecognizers: Number(
            raw.convergence.distinct_potential_recognizers ?? 0
          ),
          blindInitialPotentialRecognizers: Number(
            raw.convergence.blind_initial_potential_recognizers ?? 0
          ),
          reviewReady: Boolean(raw.convergence.review_ready),
          governanceConfig: {
            minDistinctParticipants: Number(
              raw.convergence.governance_config.min_distinct_participants
            ),
            minPotentialRecognizers: Number(
              raw.convergence.governance_config.min_potential_recognizers
            ),
            minPotentialRatio: Number(
              raw.convergence.governance_config.min_potential_ratio
            ),
            requireExplicitAdminApproval: Boolean(
              raw.convergence.governance_config.require_explicit_admin_approval
            ),
            policyLabel: raw.convergence.governance_config.policy_label,
          },
        }
      : null,
    myProposedNames: Array.isArray(raw.my_proposed_names)
      ? raw.my_proposed_names.map(mapName)
      : [],
    proposedNames: Array.isArray(raw.proposed_names)
      ? raw.proposed_names.map(mapName)
      : [],
    comments: Array.isArray(raw.comments) ? raw.comments.map(mapComment) : [],
    birth: raw.birth
      ? {
          id: raw.birth.id,
          bornConceptId: raw.birth.born_concept_id,
          bornConceptStableKey: raw.birth.born_concept_stable_key,
          acceptedNameId: raw.birth.accepted_name_id ?? null,
          acceptedName: raw.birth.accepted_name,
          definition: raw.birth.definition,
          disciplineId: raw.birth.discipline_id,
          distinctRecognizersCount: Number(
            raw.birth.distinct_recognizers_count ?? 0
          ),
          distinctParticipantsCount: Number(
            raw.birth.distinct_participants_count ?? 0
          ),
          governanceDecisionNote: raw.birth.governance_decision_note ?? "",
          approvedBy: raw.birth.approved_by,
          approvedByName: raw.birth.approved_by_name || "Steward",
          birthRecordedAt: raw.birth.birth_recorded_at,
          provenanceSnapshot: raw.birth.provenance_snapshot ?? {},
        }
      : null,
  };
}

export async function proposeSharedAmalgamationName(input: {
  universeId: string;
  amalgamationId: string;
  proposedName: string;
  rationale?: string;
}): Promise<SharedProposedName> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("propose_amalgamation_name", {
    p_universe_id: input.universeId,
    p_amalgamation_id: input.amalgamationId,
    p_proposed_name: input.proposedName.trim(),
    p_rationale: input.rationale?.trim() || null,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to propose conceptual name.");
  }
  const raw = data as {
    id: string;
    proposer_user_id: string;
    proposer_display_name?: string;
    proposed_name: string;
    rationale: string | null;
    status: "proposed" | "accepted" | "rejected" | "withdrawn";
    moderation_status: "visible" | "quarantined";
    server_recorded_at: string;
  };
  return {
    id: raw.id,
    proposerUserId: raw.proposer_user_id,
    proposerDisplayName: raw.proposer_display_name || "Explorer",
    proposedName: raw.proposed_name,
    rationale: raw.rationale ?? null,
    status: raw.status,
    moderationStatus: raw.moderation_status,
    serverRecordedAt: raw.server_recorded_at,
  };
}

export async function withdrawSharedProposedName(
  universeId: string,
  proposedNameId: string
): Promise<void> {
  const { client } = await requireAuthenticatedSession();
  const { error } = await client.rpc("withdraw_proposed_name", {
    p_universe_id: universeId,
    p_proposed_name_id: proposedNameId,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function postSharedAmalgamationComment(input: {
  universeId: string;
  amalgamationId: string;
  amalgamationVersionId?: string | null;
  body: string;
}): Promise<SharedAmalgamationComment> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("post_amalgamation_comment", {
    p_universe_id: input.universeId,
    p_amalgamation_id: input.amalgamationId,
    p_body: input.body.trim(),
    p_amalgamation_version_id: input.amalgamationVersionId ?? null,
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to post dialogue note.");
  }
  const raw = data as {
    id: string;
    author_user_id: string;
    author_display_name?: string;
    body: string;
    moderation_status: "visible" | "quarantined";
    server_recorded_at: string;
  };
  return {
    id: raw.id,
    authorUserId: raw.author_user_id,
    authorDisplayName: raw.author_display_name || "Explorer",
    body: raw.body,
    moderationStatus: raw.moderation_status,
    serverRecordedAt: raw.server_recorded_at,
  };
}

export async function approveSharedConceptualBirth(input: {
  universeId: string;
  amalgamationId: string;
  acceptedNameId: string;
  definition: string;
  disciplineId?: string;
  governanceNote?: string;
}): Promise<{
  alreadyBorn: boolean;
  birthId: string;
  bornConceptId: string;
  bornConceptStableKey: string;
  acceptedName: string;
  birthRecordedAt: string;
}> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("approve_conceptual_birth", {
    p_universe_id: input.universeId,
    p_amalgamation_id: input.amalgamationId,
    p_accepted_name_id: input.acceptedNameId,
    p_definition: input.definition.trim(),
    p_discipline_id: input.disciplineId ?? "custom",
    p_governance_note: input.governanceNote?.trim() ?? "",
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to authorize conceptual birth.");
  }
  const raw = data as {
    already_born: boolean;
    birth_id: string;
    born_concept_id: string;
    born_concept_stable_key: string;
    accepted_name: string;
    birth_recorded_at: string;
  };
  return {
    alreadyBorn: Boolean(raw.already_born),
    birthId: raw.birth_id,
    bornConceptId: raw.born_concept_id,
    bornConceptStableKey: raw.born_concept_stable_key,
    acceptedName: raw.accepted_name,
    birthRecordedAt: raw.birth_recorded_at,
  };
}

export async function listUniverseBornConcepts(
  universeId: string
): Promise<UniverseBornConceptItem[]> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("list_universe_concepts", {
    p_universe_id: universeId,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return [];
    throw new Error(error.message);
  }
  if (!Array.isArray(data)) return [];
  return data.map((item) => {
    const r = item as {
      id: string;
      stable_key: string;
      discipline_id: string;
      name: string;
      subtopic: string;
      definition: string;
      difficulty: string;
      is_born_concept: boolean;
      origin_amalgamation_id: string | null;
      origin_canonical_key: string | null;
      birth_recorded_at: string | null;
      created_at: string;
    };
    return {
      id: r.id,
      stableKey: r.stable_key,
      disciplineId: r.discipline_id,
      name: r.name,
      subtopic: r.subtopic,
      definition: r.definition,
      difficulty: r.difficulty,
      isBornConcept: Boolean(r.is_born_concept),
      originAmalgamationId: r.origin_amalgamation_id ?? null,
      originCanonicalKey: r.origin_canonical_key ?? null,
      birthRecordedAt: r.birth_recorded_at ?? null,
      createdAt: r.created_at,
    };
  });
}

export async function reportSharedContentItem(input: {
  universeId: string;
  targetType: ModerationTargetType;
  targetId: string;
  reason: ContentReportReason;
  details?: string;
}): Promise<void> {
  const { client } = await requireAuthenticatedSession();
  const { error } = await client.rpc("report_shared_content", {
    p_universe_id: input.universeId,
    p_target_type: input.targetType,
    p_target_id: input.targetId,
    p_reason: input.reason,
    p_details: input.details?.trim() || null,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function moderateSharedContentItem(input: {
  universeId: string;
  targetType: ModerationTargetType;
  targetId: string;
  action: "quarantine" | "restore";
  reason?: string;
}): Promise<void> {
  const { client } = await requireAuthenticatedSession();
  const { error } = await client.rpc("moderate_shared_content", {
    p_universe_id: input.universeId,
    p_target_type: input.targetType,
    p_target_id: input.targetId,
    p_action: input.action,
    p_reason: input.reason?.trim() ?? "",
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function listUniverseModerationAuditLog(
  universeId: string,
  limit = 40
): Promise<ModerationAuditEntry[]> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("list_moderation_audit_log", {
    p_universe_id: universeId,
    p_limit: limit,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return [];
    throw new Error(error.message);
  }
  if (!Array.isArray(data)) return [];
  return data.map((row) => {
    const r = row as {
      id: string;
      actor_user_id: string;
      actor_display_name?: string;
      action: string;
      target_type: string;
      target_id: string;
      reason: string;
      metadata?: Record<string, unknown>;
      server_recorded_at: string;
    };
    return {
      id: r.id,
      actorUserId: r.actor_user_id,
      actorDisplayName: r.actor_display_name || "Steward",
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason ?? "",
      metadata: r.metadata ?? {},
      serverRecordedAt: r.server_recorded_at,
    };
  });
}

// ============================================================================
// Milestone 1.3: The Seed Engine (Hierarchical Concept-Bank Importer)
// ============================================================================

export interface SharedBankImportReceipt {
  bankImportId: string;
  conceptBankId: string;
  universeId: string;
  bankSlug: string;
  bankName: string;
  versionNumber: number;
  versionLabel: string;
  status: "active" | "superseded" | "reversed";
  nodeCount: number;
  categoryCount: number;
  conceptCount: number;
  reusedCanonicalConceptsCount: number;
  createdCanonicalConceptsCount: number;
  maxDepth: number;
}

export async function importHierarchicalConceptBankRpc(input: {
  universeId: string;
  bankSlug: string;
  bankName: string;
  bankDescription?: string;
  sourceFilename: string;
  sourceSha256: string;
  sourceAttribution?: string;
  rightsSummary?: string;
  nodes: Array<{
    node_id: string;
    parent_id: string;
    name: string;
    type: "category" | "concept";
    definition?: string;
    source_url?: string;
    rights?: string;
    difficulty?: string;
    source_ref?: string;
  }>;
}): Promise<SharedBankImportReceipt> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("import_hierarchical_concept_bank", {
    p_universe_id: input.universeId,
    p_bank_slug: input.bankSlug,
    p_bank_name: input.bankName,
    p_nodes: input.nodes,
    p_bank_description: input.bankDescription ?? "",
    p_source_filename: input.sourceFilename,
    p_source_sha256: input.sourceSha256,
    p_source_attribution: input.sourceAttribution ?? "",
    p_rights_summary: input.rightsSummary ?? "",
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to import hierarchical concept bank.");
  }
  const raw = data as Record<string, unknown>;
  return {
    bankImportId: String(raw.bank_import_id),
    conceptBankId: String(raw.concept_bank_id),
    universeId: String(raw.universe_id),
    bankSlug: String(raw.bank_slug),
    bankName: String(raw.bank_name),
    versionNumber: Number(raw.version_number ?? 1),
    versionLabel: String(raw.version_label ?? "v1"),
    status: (raw.status as "active" | "superseded" | "reversed") ?? "active",
    nodeCount: Number(raw.node_count ?? 0),
    categoryCount: Number(raw.category_count ?? 0),
    conceptCount: Number(raw.concept_count ?? 0),
    reusedCanonicalConceptsCount: Number(raw.reused_canonical_concepts_count ?? 0),
    createdCanonicalConceptsCount: Number(raw.created_canonical_concepts_count ?? 0),
    maxDepth: Number(raw.max_depth ?? 0),
  };
}

export async function reverseConceptBankImportRpc(
  bankImportId: string,
  reason?: string
): Promise<{ bankImportId: string; status: string; restoredBankImportId: string | null }> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("reverse_concept_bank_import", {
    p_bank_import_id: bankImportId,
    p_reason: reason?.trim() || "Reversed by universe administrator",
  });
  if (error || !data) {
    throw new Error(error?.message || "Failed to reverse concept bank import.");
  }
  const raw = data as Record<string, unknown>;
  return {
    bankImportId: String(raw.bank_import_id),
    status: String(raw.status ?? "reversed"),
    restoredBankImportId: raw.restored_bank_import_id
      ? String(raw.restored_bank_import_id)
      : null,
  };
}

export async function listUniverseConceptBanksRpc(
  universeId: string,
  includeHistory = true
): Promise<import("../seed-engine/types").ImportedConceptBankRecord[]> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("list_universe_concept_banks", {
    p_universe_id: universeId,
    p_include_history: includeHistory,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return [];
    throw new Error(error.message);
  }
  if (!Array.isArray(data)) return [];

  const summaryRows = data as Array<Record<string, unknown>>;
  const hydrated = await Promise.all(
    summaryRows.map(async (row) => {
      const id = String(row.id);
      const status = (row.status as "active" | "superseded" | "reversed") ?? "active";
      if (status === "active") {
        const full = await getConceptBankHierarchyRpc(id).catch(() => null);
        if (full) return full;
      }
      return {
        id,
        universeId: String(row.universe_id),
        bankSlug: String(row.bank_slug),
        bankName: String(row.bank_name),
        bankDescription: String(row.bank_description ?? ""),
        versionNumber: Number(row.version_number ?? 1),
        versionLabel: String(row.version_label ?? "v1"),
        status,
        sourceFilename: String(row.source_filename ?? ""),
        sourceSha256: String(row.source_sha256 ?? ""),
        sourceAttribution: String(row.source_attribution ?? ""),
        rightsSummary: String(row.rights_summary ?? ""),
        nodeCount: Number(row.node_count ?? 0),
        categoryCount: Number(row.category_count ?? 0),
        conceptCount: Number(row.concept_count ?? 0),
        reusedCanonicalConceptsCount: Number(row.reused_canonical_concepts_count ?? 0),
        createdCanonicalConceptsCount: Number(row.created_canonical_concepts_count ?? 0),
        maxDepth: Number(row.max_depth ?? 0),
        importedByLabel: String(row.imported_by_name ?? "Curator"),
        importedAt: String(row.imported_at ?? ""),
        reversedAt: row.reversed_at ? String(row.reversed_at) : null,
        reversalReason: row.reversal_reason ? String(row.reversal_reason) : null,
        nodes: [],
        branchConceptIdsByNodeKey: {},
      };
    })
  );
  return hydrated;
}

export async function getConceptBankHierarchyRpc(
  bankImportId: string
): Promise<import("../seed-engine/types").ImportedConceptBankRecord | null> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("get_concept_bank_hierarchy", {
    p_bank_import_id: bankImportId,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return null;
    throw new Error(error.message);
  }
  if (!data) return null;
  return data as import("../seed-engine/types").ImportedConceptBankRecord;
}

export async function listUniverseImportedConceptsRpc(
  universeId: string
): Promise<import("../types").Concept[]> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("list_universe_imported_concepts", {
    p_universe_id: universeId,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return [];
    throw new Error(error.message);
  }
  if (!Array.isArray(data)) return [];
  return data.map((row) => {
    const r = row as Record<string, unknown>;
    const diff = String(r.difficulty ?? "intermediate");
    const validDiff = (
      ["foundational", "intermediate", "advanced", "graduate", "specialized"].includes(diff)
        ? diff
        : "intermediate"
    ) as import("../types").DifficultyTier;
    return {
      id: String(r.stable_key),
      name: String(r.name),
      definition: String(r.definition ?? ""),
      discipline: "custom",
      subtopic: String(r.subtopic ?? ""),
      difficulty: validDiff,
      source: "seed",
      bankId: String(r.bank_slug ?? "imported"),
      bankVersion: String(r.bank_version ?? "v1"),
      version: 1,
      createdAt: r.created_at ? String(r.created_at) : undefined,
    };
  });
}

export async function upsertBranchBadgeConfigRpc(input: {
  universeId: string;
  bankImportId: string;
  branchNodeKey: string;
  badgeSlug: string;
  badgeName: string;
  badgeDescription?: string;
  minDistinctConcepts: number;
  minCoverageRatio?: number | null;
  accentHex?: string;
  isActive?: boolean;
}): Promise<void> {
  const { client } = await requireAuthenticatedSession();
  const { error } = await client.rpc("upsert_branch_badge_config", {
    p_universe_id: input.universeId,
    p_bank_import_id: input.bankImportId,
    p_branch_node_key: input.branchNodeKey,
    p_badge_slug: input.badgeSlug,
    p_badge_name: input.badgeName,
    p_badge_description: input.badgeDescription ?? "",
    p_min_distinct_concepts: input.minDistinctConcepts,
    p_min_coverage_ratio: input.minCoverageRatio ?? null,
    p_accent_hex: input.accentHex ?? "#e5b567",
    p_is_active: input.isActive ?? true,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function getMyBranchCoverageSummaryRpc(
  universeId: string
): Promise<import("../seed-engine/types").BankCoverageSummary[]> {
  const { client } = await requireAuthenticatedSession();
  const { data, error } = await client.rpc("get_my_branch_coverage_summary", {
    p_universe_id: universeId,
  });
  if (error) {
    if (isMissingMigration0005Error(error.message)) return [];
    throw new Error(error.message);
  }
  if (!data) return [];
  const raw = data as { banks?: import("../seed-engine/types").BankCoverageSummary[] };
  return Array.isArray(raw.banks) ? raw.banks : [];
}
