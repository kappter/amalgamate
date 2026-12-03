import { generateStableId } from "../lineage";
import {
  DEFAULT_UNIVERSE_ID,
  SCHEMA_VERSION,
  type AmalgamationVersion,
  type Evaluation,
  type EvidenceDraftInput,
  type EvidenceReport,
  type EvidenceReportReason,
  type ExistenceEvidence,
} from "../types";
import { sanitizePlainText, validateEvidenceDraft, EVIDENCE_LIMITS } from "./urlSecurity";

export {
  classifySourceKind,
  deriveSafePreviewMetadata,
  EVIDENCE_LIMITS,
  sanitizePlainText,
  validateEvidenceDraft,
  validateExternalHttpsUrl,
  type UrlValidationResult,
  type ValidatedEvidenceDraft,
} from "./urlSecurity";

export {
  fetchSafeWebsitePreviewMetadata,
  type SafePreviewResult,
} from "./previewMetadata";

export const EVIDENCE_REPORT_REASONS: ReadonlyArray<{
  id: EvidenceReportReason;
  label: string;
  description: string;
}> = [
  {
    id: "broken_link",
    label: "Broken link",
    description: "The supporting HTTPS URL returns 404, times out, or is no longer accessible.",
  },
  {
    id: "irrelevant",
    label: "Irrelevant source",
    description: "The linked artifact or concept does not connect to this amalgamation.",
  },
  {
    id: "misleading",
    label: "Misleading claim",
    description: "The explanation misrepresents what the linked source actually establishes.",
  },
  {
    id: "unsafe_or_spam",
    label: "Unsafe or spam",
    description: "The source appears promotional, deceptive, or unsafe for participants.",
  },
];

/**
 * Epistemic Independence Gate:
 * Collective evidence for a canonical configuration MUST remain hidden until
 * the participant has recorded at least one independent evaluation on that
 * canonical configuration.
 */
export function canRevealCollectiveEvidence(params: {
  canonicalConceptKey: string;
  versions: readonly AmalgamationVersion[];
  evaluations: readonly Evaluation[];
  sharedCallerHasEvaluated?: boolean;
}): boolean {
  if (params.sharedCallerHasEvaluated) return true;
  const matchingVersionIds = new Set(
    params.versions
      .filter((v) => v.canonicalConceptKey === params.canonicalConceptKey)
      .map((v) => v.id)
  );
  return params.evaluations.some((ev) => matchingVersionIds.has(ev.versionId));
}

/**
 * Creates a validated, immutable local Evidence of Existence record.
 * Always initializes `verificationStatus: "user_submitted"` — a submitted URL
 * never automatically establishes independent verification or evaluation validity.
 */
export function createLocalEvidenceRecord(params: {
  version: AmalgamationVersion;
  evaluationId?: string;
  draft: EvidenceDraftInput;
  contributorLabel?: string;
  universeId?: string;
  now?: string;
}): ExistenceEvidence {
  const checked = validateEvidenceDraft(params.draft);
  if (!checked.ok) {
    throw new Error(checked.errors[0] || "Invalid evidence submission.");
  }

  const now = params.now ?? new Date().toISOString();
  return {
    id: generateStableId("evd"),
    universeId: params.universeId ?? params.version.universeId ?? DEFAULT_UNIVERSE_ID,
    amalgamationId: params.version.amalgamationId,
    versionId: params.version.id,
    canonicalConceptKey: params.version.canonicalConceptKey,
    evaluationId: params.evaluationId,
    contributorLabel: params.contributorLabel ?? "You (Local Explorer)",
    artifactName: checked.value.artifactName,
    sourceUrl: checked.value.sourceUrl,
    sourceDomain: checked.value.sourceDomain,
    thumbnailUrl: checked.value.thumbnailUrl,
    explanation: checked.value.explanation,
    attributionLabel: checked.value.attributionLabel,
    previewMetadata: checked.value.previewMetadata,
    verificationStatus: "user_submitted",
    reports: [],
    createdAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
}

/**
 * Appends a deduplicated participant report onto a local evidence record
 * without deleting or erasing submission history.
 */
export function appendLocalEvidenceReport(params: {
  evidence: ExistenceEvidence;
  reason: EvidenceReportReason;
  details?: string;
  now?: string;
}): ExistenceEvidence {
  const now = params.now ?? new Date().toISOString();
  const cleanDetails = params.details
    ? sanitizePlainText(params.details, EVIDENCE_LIMITS.reportDetailsMax) || undefined
    : undefined;

  const existingIndex = params.evidence.reports.findIndex(
    (r) => r.reason === params.reason
  );

  const report: EvidenceReport = {
    id:
      existingIndex >= 0
        ? params.evidence.reports[existingIndex].id
        : generateStableId("rep"),
    reason: params.reason,
    details: cleanDetails,
    createdAt: now,
  };

  const nextReports =
    existingIndex >= 0
      ? params.evidence.reports.map((r, i) => (i === existingIndex ? report : r))
      : [...params.evidence.reports, report];

  return {
    ...params.evidence,
    reports: nextReports,
  };
}

/**
 * Returns chronological evidence history for a canonical configuration.
 */
export function getEvidenceForCanonicalKey(
  canonicalConceptKey: string,
  allEvidence: readonly ExistenceEvidence[]
): ExistenceEvidence[] {
  return allEvidence
    .filter((item) => item.canonicalConceptKey === canonicalConceptKey)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
