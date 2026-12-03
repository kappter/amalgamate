import { generateStableId } from "../lineage";
import {
  DEFAULT_UNIVERSE_ID,
  SCHEMA_VERSION,
  type Evaluation,
  type EvaluationClassification,
  type ProposedNextAction,
} from "../types";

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
    label: "Already established",
    shortLabel: "Established",
    description:
      "A clear relationship already exists in known science, engineering, art, or scholarship.",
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
 * Returns all evaluations recorded for a specific configuration version, ordered oldest to newest.
 * Note: strictly scoped by versionId so parent votes never bleed into branched configurations.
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
 * Records a new immutable evaluation on a specific AmalgamationVersion.
 * Automatically detects whether the user changed position from their prior
 * recorded evaluation on this exact version without overwriting earlier entries.
 */
export function recordEvaluation(input: {
  amalgamationId: string;
  versionId: string;
  classification: EvaluationClassification;
  proposedAction?: ProposedNextAction;
  confidence?: number;
  rationale?: string;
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

  return {
    id: input.id ?? generateStableId("eval"),
    universeId: input.universeId ?? DEFAULT_UNIVERSE_ID,
    amalgamationId: input.amalgamationId,
    versionId: input.versionId,
    classification: input.classification,
    proposedAction: input.proposedAction,
    confidence: clampedConfidence,
    rationale: input.rationale?.trim() || undefined,
    isPositionChange,
    previousClassification: isPositionChange ? prior?.classification : undefined,
    createdAt: input.now ?? new Date().toISOString(),
    schemaVersion: SCHEMA_VERSION,
  };
}
