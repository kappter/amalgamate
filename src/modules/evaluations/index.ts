import { generateStableId } from "../lineage";
import {
  DEFAULT_UNIVERSE_ID,
  SCHEMA_VERSION,
  type AmalgamationVersion,
  type CanonicalActivitySummary,
  type ConceptionNote,
  type Evaluation,
  type EvaluationClassification,
  type LocalUniverseState,
  type ProposedNextAction,
} from "../types";

/**
 * Proposed concise justification character limit from docs/THE_DANCE.md (D07).
 * Configurable pending community review; longer thoughts belong in separate
 * timestamped Conception / Research Notes (D08).
 */
export const DEFAULT_RATIONALE_MAX_CHARS = 280;

export interface ClassificationMeta {
  id: EvaluationClassification;
  label: string;
  shortLabel: string;
  description: string;
  /** Semantic tone for subtle visual distinction without implying a "correct" answer */
  accentHex: string;
}

export const EVALUATION_CLASSIFICATIONS: readonly ClassificationMeta[] = [
  {
    id: "already_established",
    label: "Already in existence",
    shortLabel: "Already exists",
    description:
      "An existing artifact, phenomenon, or abstract concept already establishes this relationship in known science, engineering, art, or scholarship.",
    accentHex: "#60A5FA",
  },
  {
    id: "potentially_novel_meaningful",
    label: "Potentially novel and meaningful",
    shortLabel: "Potentially novel",
    description:
      "This configuration suggests an unfamiliar, non-obvious connection worth investigating further.",
    accentHex: "#E5B567",
  },
  {
    id: "meaningful_trivial",
    label: "Meaningful but trivial",
    shortLabel: "Trivial",
    description:
      "A real link exists, but it is superficial or adds little new explanatory or creative value.",
    accentHex: "#A78BFA",
  },
  {
    id: "no_defensible_relationship",
    label: "No defensible relationship",
    shortLabel: "No relationship",
    description:
      "No substantive bridge appears warranted here—a reasoned rejection is a complete inquiry.",
    accentHex: "#94A3B8",
  },
  {
    id: "insufficient_information",
    label: "Insufficient information",
    shortLabel: "Insufficient info",
    description:
      "More context, background reading, or an additional concept is needed before judging.",
    accentHex: "#2DD4BF",
  },
] as const;

export interface NextActionMeta {
  id: ProposedNextAction;
  label: string;
  description: string;
}

export const PROPOSED_NEXT_ACTIONS: readonly NextActionMeta[] = [
  {
    id: "investigate",
    label: "Continue investigating",
    description: "Gather more background or test analogies before concluding.",
  },
  {
    id: "accrete",
    label: "Introduce additional concepts",
    description: "A missing enabler, constraint, or connector may change the picture.",
  },
  {
    id: "crystallize",
    label: "Consider crystallization",
    description: "This configuration could eventually warrant its own independent concept identity.",
  },
  {
    id: "link",
    label: "Link to an existing entity",
    description: "Record the connection as a reference to established knowledge.",
  },
  {
    id: "dormancy",
    label: "Place into dormancy",
    description: "Leave active circulation for now without erasing its history.",
  },
] as const;

export function getClassificationMeta(
  id: EvaluationClassification
): ClassificationMeta {
  return (
    EVALUATION_CLASSIFICATIONS.find((c) => c.id === id) ??
    EVALUATION_CLASSIFICATIONS[4]
  );
}

export function getNextActionMeta(
  id?: ProposedNextAction
): NextActionMeta | undefined {
  if (!id) return undefined;
  return PROPOSED_NEXT_ACTIONS.find((a) => a.id === id);
}

/**
 * Validates optional concise justification against the configurable character cap (D07).
 */
export function normalizeConciseRationale(
  rationale?: string,
  maxChars: number = DEFAULT_RATIONALE_MAX_CHARS
): {
  value?: string;
  length: number;
  remaining: number;
  exceedsLimit: boolean;
} {
  const trimmed = rationale?.trim() ?? "";
  const length = trimmed.length;
  const remaining = maxChars - length;
  const exceedsLimit = length > maxChars;
  return {
    value: length > 0 ? trimmed : undefined,
    length,
    remaining,
    exceedsLimit,
  };
}

/**
 * Returns all evaluations recorded for a specific configuration version, ordered oldest to newest.
 * Strictly scoped by versionId so parent votes never bleed into branched configurations.
 */
export function getEvaluationsForVersion(
  versionId: string,
  allEvaluations: readonly Evaluation[]
): Evaluation[] {
  return allEvaluations
    .filter((e) => e.versionId === versionId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Returns the most recent evaluation for a specific configuration version, if any.
 */
export function getLatestEvaluationForVersion(
  versionId: string,
  allEvaluations: readonly Evaluation[]
): Evaluation | undefined {
  const history = getEvaluationsForVersion(versionId, allEvaluations);
  return history.length > 0 ? history[history.length - 1] : undefined;
}

/**
 * Returns all conception notes recorded for a specific version, ordered oldest to newest.
 */
export function getConceptionNotesForVersion(
  versionId: string,
  allNotes: readonly ConceptionNote[]
): ConceptionNote[] {
  return allNotes
    .filter((n) => n.versionId === versionId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Creates an immutable timestamped conception/research note (D08).
 * Never overwrites earlier observations; marks whether this is the first note
 * recorded on this version.
 */
export function createConceptionNote(input: {
  amalgamationId: string;
  versionId: string;
  canonicalConceptKey: string;
  content: string;
  existingNotes: readonly ConceptionNote[];
  universeId?: string;
  now?: string;
  id?: string;
}): ConceptionNote {
  const trimmed = input.content.trim();
  if (!trimmed) {
    throw new Error("Conception note content cannot be empty.");
  }
  const priorNotesOnVersion = getConceptionNotesForVersion(
    input.versionId,
    input.existingNotes
  );

  return {
    id: input.id ?? generateStableId("note"),
    universeId: input.universeId ?? DEFAULT_UNIVERSE_ID,
    amalgamationId: input.amalgamationId,
    versionId: input.versionId,
    canonicalConceptKey: input.canonicalConceptKey,
    content: trimmed,
    isInitialObservation: priorNotesOnVersion.length === 0,
    createdAt: input.now ?? new Date().toISOString(),
    schemaVersion: SCHEMA_VERSION,
  };
}

/**
 * Records a new immutable evaluation on a specific AmalgamationVersion.
 * Automatically detects whether the user changed position from their prior
 * recorded evaluation on this exact version without overwriting earlier entries.
 *
 * Explicit pioneer proposals (docs/INTELLECTUAL_LINEAGE.md) are opt-in and only
 * permitted when classification === "potentially_novel_meaningful".
 */
export function recordEvaluation(input: {
  amalgamationId: string;
  versionId: string;
  classification: EvaluationClassification;
  proposedAction?: ProposedNextAction;
  confidence?: number;
  rationale?: string;
  maxRationaleChars?: number;
  isExplicitPioneerProposal?: boolean;
  existingEvaluations: readonly Evaluation[];
  universeId?: string;
  now?: string;
  id?: string;
}): Evaluation {
  const prior = getLatestEvaluationForVersion(
    input.versionId,
    input.existingEvaluations
  );
  const isPositionChange =
    prior !== undefined && prior.classification !== input.classification;

  const clampedConfidence =
    typeof input.confidence === "number" && Number.isFinite(input.confidence)
      ? Math.max(0, Math.min(100, Math.round(input.confidence)))
      : undefined;

  const maxChars = input.maxRationaleChars ?? DEFAULT_RATIONALE_MAX_CHARS;
  const rationaleCheck = normalizeConciseRationale(input.rationale, maxChars);
  if (rationaleCheck.exceedsLimit) {
    throw new Error(
      `Concise justification exceeds ${maxChars} characters (${rationaleCheck.length}/${maxChars}). Save longer thoughts in Research Notes.`
    );
  }

  const explicitPioneer =
    Boolean(input.isExplicitPioneerProposal) &&
    input.classification === "potentially_novel_meaningful";

  return {
    id: input.id ?? generateStableId("eval"),
    universeId: input.universeId ?? DEFAULT_UNIVERSE_ID,
    amalgamationId: input.amalgamationId,
    versionId: input.versionId,
    classification: input.classification,
    proposedAction: input.proposedAction,
    confidence: clampedConfidence,
    rationale: rationaleCheck.value,
    isExplicitPioneerProposal: explicitPioneer ? true : undefined,
    isPositionChange,
    previousClassification: isPositionChange ? prior?.classification : undefined,
    createdAt: input.now ?? new Date().toISOString(),
    schemaVersion: SCHEMA_VERSION,
  };
}

/**
 * Derives an honest, local-only activity summary for a configuration's canonical
 * concept set (D05). Exposes zero vote distributions or fabricated community data.
 */
export function getCanonicalActivitySummary(
  version: AmalgamationVersion,
  state: Pick<
    LocalUniverseState,
    "amalgamations" | "versions" | "evaluations" | "conceptionNotes" | "events"
  >
): CanonicalActivitySummary {
  const demoAmalgamationIds = new Set(
    state.amalgamations.filter((a) => a.isDemo).map((a) => a.id)
  );

  const matchingVersions = state.versions.filter(
    (v) =>
      !demoAmalgamationIds.has(v.amalgamationId) &&
      v.canonicalConceptKey === version.canonicalConceptKey
  );
  const matchingVersionIds = new Set(matchingVersions.map((v) => v.id));

  const matchingEvaluations = state.evaluations
    .filter(
      (e) =>
        !demoAmalgamationIds.has(e.amalgamationId) &&
        matchingVersionIds.has(e.versionId)
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const matchingNotes = state.conceptionNotes.filter(
    (n) =>
      !demoAmalgamationIds.has(n.amalgamationId) &&
      n.canonicalConceptKey === version.canonicalConceptKey
  );

  const branchCount = state.versions.filter(
    (v) => v.amalgamationId === version.amalgamationId
  ).length;

  const firstExplicitPioneer = matchingEvaluations.find(
    (e) => e.isExplicitPioneerProposal === true
  );

  const earliestVersion = [...matchingVersions].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  )[0];

  const matchingRoots = matchingVersions.filter(
    (v) => v.parentVersionId === null
  );
  const loggedRepeatRootAmalgamationIds = new Set<string>();
  let explicitRevisitEvents = 0;
  const seenVisitKeys = new Set<string>();
  for (const ev of state.events ?? []) {
    if (ev.type !== "encounter_revisited") continue;
    if (ev.amalgamationId && demoAmalgamationIds.has(ev.amalgamationId)) continue;
    const evKey =
      typeof ev.metadata?.canonicalConceptKey === "string"
        ? ev.metadata.canonicalConceptKey
        : undefined;
    if (evKey !== version.canonicalConceptKey) continue;
    const dedup =
      typeof ev.metadata?.visitKey === "string" ? ev.metadata.visitKey : ev.id;
    if (seenVisitKeys.has(dedup)) continue;
    seenVisitKeys.add(dedup);
    explicitRevisitEvents += 1;
    if (ev.amalgamationId && ev.metadata?.source === "repeat_root") {
      loggedRepeatRootAmalgamationIds.add(ev.amalgamationId);
    }
  }
  const unloggedRepeatRoots = Math.max(
    0,
    matchingRoots.filter(
      (v) => !loggedRepeatRootAmalgamationIds.has(v.amalgamationId)
    ).length - 1
  );
  const revisitCount = unloggedRepeatRoots + explicitRevisitEvents;

  return {
    canonicalConceptKey: version.canonicalConceptKey,
    revisitCount,
    evaluationEventCount: matchingEvaluations.length,
    distinctLocalParticipants: matchingEvaluations.length > 0 ? 1 : 0,
    conceptionNoteCount: matchingNotes.length,
    branchCount,
    hasExplicitPioneerProposal: Boolean(firstExplicitPioneer),
    firstPioneerProposalAt: firstExplicitPioneer?.createdAt,
    isPioneerEligibleLocal: !firstExplicitPioneer,
    isUnexaminedLocal: matchingEvaluations.length === 0,
    firstEncounteredAt: earliestVersion?.createdAt ?? version.createdAt,
  };
}
