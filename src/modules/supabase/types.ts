import type {
  EncounterMode,
  EvaluationClassification,
  EvidencePreviewMetadata,
  EvidenceReportReason,
  EvidenceVerificationStatus,
  ProposedNextAction,
} from "../types";

export type ParticipationState =
  | "local_only"
  | "anonymous_authenticated"
  | "registered";

export type UniverseRole = "owner" | "administrator" | "participant";

export type SharedConceptionNoteKind =
  | "initial_observation"
  | "follow_up"
  | "question"
  | "boundary_condition";

export interface AuthUserSummary {
  id: string;
  email: string | null;
  displayName: string;
  isAnonymous: boolean;
  participationState: ParticipationState;
  upgradedAt?: string | null;
  emailConfirmed?: boolean;
  pendingEmailChange?: string | null;
}

export interface SignUpResult {
  user: AuthUserSummary | null;
  sessionActive: boolean;
  emailConfirmationRequired: boolean;
  pendingEmail: string | null;
  alreadyRegisteredHint: boolean;
}

export interface SharedUniverse {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: "private" | "invite_only";
  seedBankVersion: string;
  ownerId: string;
  role: UniverseRole;
  createdAt: string;
}

export interface UniverseInvitationResult {
  invitationId: string;
  universeId: string;
  role: "participant" | "administrator";
  maxUses: number;
  expiresAt: string;
  token: string;
  shareUrl: string;
}

export interface JoinUniverseResult {
  universeId: string;
  universeName: string;
  role: UniverseRole;
  alreadyMember: boolean;
}

export interface SharedEncounterReceipt {
  amalgamationId: string;
  amalgamationVersionId: string;
  canonicalConceptKey: string;
  reusedExisting: boolean;
  isRevisit?: boolean;
  userRevisitCount?: number;
}

export interface SharedEarnedBadge {
  badgeId: string;
  name: string;
  description: string;
  threshold: number;
  qualifyingCount: number;
  awardedAt: string;
}

export interface UniversePassportSummary {
  universeId: string;
  totalEncounters: number;
  uniqueConfigurationsEncountered: number;
  revisitCount: number;
  revisitedConfigurationsCount: number;
  lifetimeEvaluations: number;
  distinctConfigurationsEvaluated: number;
  positionChanges: number;
  reasonedPositionChanges: number;
  verifiedPioneerCount: number;
  accretionContributions: number;
  evidenceSubmissions: number;
  earnedBadges: SharedEarnedBadge[];
}

export interface SharedEvaluationReceipt {
  evaluationId: string;
  revisionNumber: number;
  serverRecordedAt: string;
  pioneerRecorded: boolean;
  pioneerProposalId: string | null;
}

export interface SharedBranchReceipt {
  amalgamationId: string;
  amalgamationVersionId: string;
  versionNumber: number;
  canonicalConceptKey: string;
  parentVersionId: string;
}

export interface SharedBuzzSummary {
  canonicalConceptKey: string;
  totalEvaluationEvents: number;
  distinctParticipants: number;
  distinctVersions: number;
  visibleConceptionNotes: number;
  hasVerifiedPioneer: boolean;
  pioneerRecordedAt: string | null;
  isCallerPioneer: boolean;
  callerHasEvaluated: boolean;
  /** Strictly null until callerHasEvaluated === true (prevents pre-vote bias) */
  collectiveBreakdown: Partial<Record<EvaluationClassification, number>> | null;
}

export interface SharedExistenceEvidence {
  id: string;
  universeId: string;
  amalgamationId: string;
  amalgamationVersionId: string;
  canonicalConceptKey: string;
  evaluationId: string | null;
  contributorUserId: string;
  contributorDisplayName: string;
  artifactName: string;
  sourceUrl: string;
  sourceDomain: string;
  thumbnailUrl: string | null;
  explanation: string;
  attributionLabel: string | null;
  previewMetadata: EvidencePreviewMetadata;
  verificationStatus: EvidenceVerificationStatus;
  verifiedBy: string | null;
  verifiedAt: string | null;
  verificationNote: string | null;
  isImported: boolean;
  originalRecordedAt: string | null;
  serverRecordedAt: string;
  reportCount: number;
  reportReasons: EvidenceReportReason[];
  callerReportedReasons: EvidenceReportReason[];
}

export interface SharedEvidenceCollection {
  unlocked: boolean;
  canonicalConceptKey: string;
  evidence: SharedExistenceEvidence[];
}

export interface SharedActivityItem {
  id: string;
  universeId: string;
  actorUserId: string;
  actorDisplayName?: string;
  targetUserId: string | null;
  eventType: string;
  amalgamationId: string | null;
  amalgamationVersionId: string | null;
  canonicalConceptKey: string | null;
  summary: string;
  isImported: boolean;
  serverRecordedAt: string;
  isRead: boolean;
}

export interface SharedLineageVersionItem {
  id: string;
  amalgamationId: string;
  versionNumber: number;
  parentVersionId: string | null;
  canonicalConceptKey: string;
  constituentKeys: string[];
  accretionReason: string | null;
  createdBy: string;
  serverRecordedAt: string;
  isImported: boolean;
  originalRecordedAt: string | null;
}

export interface LocalMigrationOptions {
  includePrivateNotes: boolean;
}

export interface LocalMigrationPayload {
  amalgamations: Array<{
    local_id: string;
    root_canonical_key: string;
    mode: EncounterMode;
    focus_discipline_id: string | null;
    import_fingerprint: string;
    original_recorded_at: string;
  }>;
  versions: Array<{
    local_id: string;
    local_amalgamation_id: string;
    local_parent_version_id: string | null;
    version_number: number;
    canonical_concept_key: string;
    constituent_keys: string[];
    accretion_reason: string | null;
    import_fingerprint: string;
    original_recorded_at: string;
  }>;
  evaluations: Array<{
    local_amalgamation_id: string;
    local_version_id: string;
    canonical_concept_key: string;
    assessment: EvaluationClassification;
    next_direction: ProposedNextAction | null;
    confidence: number | null;
    rationale: string | null;
    import_fingerprint: string;
    original_recorded_at: string;
  }>;
  conception_notes: Array<{
    local_amalgamation_id: string;
    local_version_id: string;
    canonical_concept_key: string;
    note_kind: SharedConceptionNoteKind;
    body: string;
    visibility: "private";
    import_fingerprint: string;
    original_recorded_at: string;
  }>;
}

export interface LocalMigrationReceipt {
  amalgamationsImported: number;
  versionsImported: number;
  evaluationsImported: number;
  privateNotesImported: number;
  duplicatesSkipped: number;
}

/**
 * Produces the order-independent canonical key matching PostgreSQL's
 * `public.canonical_concept_key(text[])` (`sorted unique keys joined by "::"`).
 */
export function computeSharedCanonicalKey(
  conceptKeys: readonly string[]
): string {
  const unique = Array.from(
    new Set(conceptKeys.map((k) => k.trim()).filter(Boolean))
  ).sort();
  return unique.join("::");
}
