/**
 * Amalgamator — Milestone 0 Domain Model
 *
 * Designed as a versioned conceptual hypergraph with stable identifiers and
 * explicit universe scoping so Milestone 0 local storage can migrate cleanly
 * to a relational multi-tenant database in subsequent milestones.
 */

export const SCHEMA_VERSION = 1 as const;
export const DEFAULT_UNIVERSE_ID = "universe_local_personal_v1" as const;

export type DisciplineId =
  | "physics-astronomy"
  | "mathematics"
  | "computer-science"
  | "biology"
  | "engineering"
  | "music"
  | "philosophy"
  | "language"
  | "art-design"
  | "human-experience"
  | "custom";

export type DifficultyTier =
  | "foundational"
  | "intermediate"
  | "advanced"
  | "graduate"
  | "specialized";

export type ConceptSource = "seed" | "user_proposed" | "demo";

export interface DisciplineMeta {
  id: DisciplineId;
  label: string;
  shortLabel: string;
  description: string;
  /** Accessible spectral accent color used for glowing bodies and pills */
  accentHex: string;
  /** Soft halo glow CSS rgba value */
  glowRgba: string;
}

export interface Concept {
  /** Stable globally-unique identifier (e.g., "concept_phys_resonance") */
  id: string;
  name: string;
  definition: string;
  discipline: DisciplineId;
  /** Textbook-style chapter/subtopic within the discipline */
  subtopic: string;
  difficulty: DifficultyTier;
  /** Optional uncertainty designation per docs/EXPERIENCE.md (orthogonal to difficulty) */
  uncertainty?: "fringe";
  source: ConceptSource;
  bankId: string;
  bankVersion: string;
  /** Version number of this concept's definition for future ConceptVersion support */
  version: number;
  createdAt?: string;
}

export interface SeedBankFile {
  bankId: string;
  bankName: string;
  bankVersion: string;
  schemaVersion: number;
  description: string;
  disciplines: Array<{
    id: Exclude<DisciplineId, "custom">;
    label: string;
    shortLabel: string;
    description: string;
  }>;
  concepts: Array<Omit<Concept, "source" | "bankId" | "bankVersion" | "version">>;
}

/**
 * Contextual roles a concept may play in an amalgamation configuration.
 * Drawn from docs/CONCEPTUAL_MODEL.md — extensible and optional.
 */
export type ConstituentRole =
  | "constituent"
  | "foundation"
  | "enabler"
  | "connector"
  | "structural_support"
  | "regulator"
  | "constraint"
  | "catalyst"
  | "application"
  | "contradiction";

export interface Constituent {
  conceptId: string;
  /** Contextual role of this concept within this specific configuration */
  role?: ConstituentRole;
  /** Whether this concept was anchored (e.g., Focus Mode) */
  anchored?: boolean;
  /** ISO timestamp when this concept entered the configuration */
  addedAt: string;
  /** Explanation provided when introducing this concept via accretion */
  rationale?: string;
}

export type EncounterMode = "random" | "focus" | "demo";

/**
 * Persistent logical identity of an encounter lineage tree.
 * Multiple AmalgamationVersions (branches/accretions) belong to one Amalgamation.
 */
export interface Amalgamation {
  id: string;
  universeId: string;
  mode: EncounterMode;
  focusDiscipline?: DisciplineId;
  rootVersionId: string;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

/**
 * Immutable configuration of k >= 2 distinct concepts under evaluation.
 * Per Law IV (Independent Evaluation), introducing a new concept creates a new
 * AmalgamationVersion with parentVersionId pointing to its predecessor rather
 * than mutating or overwriting the parent or transferring its evaluations.
 */
export interface AmalgamationVersion {
  id: string;
  amalgamationId: string;
  universeId: string;
  parentVersionId: string | null;
  versionNumber: number;
  /** Ordered branch label (e.g., "v1", "v2", "v2.1") */
  label: string;
  constituents: Constituent[];
  /** Sorted unique concept IDs joined by "|" for canonical duplicate detection */
  canonicalConceptKey: string;
  /** Concept ID introduced in this accretion branch, if branched */
  addedConceptId?: string;
  /** User's explanation of why the added concept matters */
  accretionReason?: string;
  createdAt: string;
  schemaVersion: number;
}

/**
 * Five independent relationship classifications from the brief and docs/GOVERNANCE.md.
 */
export type EvaluationClassification =
  | "already_established"
  | "potentially_novel_meaningful"
  | "meaningful_trivial"
  | "no_defensible_relationship"
  | "insufficient_information";

/**
 * Optional second dimension of judgment from docs/GOVERNANCE.md:
 * what the evaluator believes should happen next.
 */
export type ProposedNextAction =
  | "investigate"
  | "accrete"
  | "crystallize"
  | "link"
  | "dormancy";

/**
 * Immutable timestamped evaluation record on a specific AmalgamationVersion.
 * Revisiting and re-evaluating appends a new record; historical positions are preserved.
 */
export interface Evaluation {
  id: string;
  universeId: string;
  amalgamationId: string;
  versionId: string;
  classification: EvaluationClassification;
  proposedAction?: ProposedNextAction;
  /** Optional confidence indicator (0 to 100) */
  confidence?: number;
  /** Optional written rationale */
  rationale?: string;
  /** True if this evaluation changed classification from the evaluator's prior position on this version */
  isPositionChange: boolean;
  previousClassification?: EvaluationClassification;
  createdAt: string;
  schemaVersion: number;
}

export type IntellectualEventType =
  | "concept_investigated"
  | "encounter_created"
  | "evaluation_recorded"
  | "position_changed"
  | "accretion_branched"
  | "concept_proposed";

export interface IntellectualEvent {
  id: string;
  universeId: string;
  type: IntellectualEventType;
  timestamp: string;
  conceptId?: string;
  discipline?: DisciplineId;
  amalgamationId?: string;
  versionId?: string;
  evaluationId?: string;
  metadata?: Record<string, string | number | boolean>;
}

/**
 * Versioned local browser persistence state.
 * Scoped to a universeId so future multi-universe storage maps directly.
 */
export interface LocalUniverseState {
  schemaVersion: number;
  universeId: string;
  universeName: string;
  createdAt: string;
  updatedAt: string;
  amalgamations: Amalgamation[];
  versions: AmalgamationVersion[];
  evaluations: Evaluation[];
  customConcepts: Concept[];
  investigatedConceptIds: string[];
  events: IntellectualEvent[];
  activeAmalgamationId: string | null;
  activeVersionId: string | null;
}

export interface DisciplineCoverage {
  discipline: DisciplineId;
  label: string;
  accentHex: string;
  investigatedCount: number;
  totalSeedCount: number;
  bankVersion: string;
  coverageRatio: number;
}

/**
 * Derived local participation counters (no universal reputation score).
 */
export interface DerivedParticipationMetrics {
  /** Raw submitted evaluations across all encounters and revisions */
  lifetimeEvaluationCount: number;
  /** Distinct logical encounters (Amalgamations) evaluated at least once */
  distinctAmalgamationsEvaluated: number;
  /** Distinct configurations (AmalgamationVersions) evaluated at least once */
  distinctConfigurationsEvaluated: number;
  /** First recorded "potentially_novel_meaningful" proposals per canonical configuration in this local universe */
  pioneerProposalsLocal: number;
  /** Total transitions between recorded classifications on the same configuration */
  positionChanges: number;
  /** Position changes accompanied by a written rationale */
  reasonedPositionChanges: number;
  /** Number of branched configurations created by introducing an additional concept */
  accretionContributions: number;
  /** Number of user-proposed custom concepts introduced into the local universe */
  customConceptsProposed: number;
  /** Distinct concepts inspected across seed and custom banks */
  conceptsInvestigatedCount: number;
  /** Distinct seed concepts inspected (strictly bounded by totalSeedConceptsCount) */
  seedConceptsInvestigatedCount: number;
  /** Total seed concepts available in the current bank version */
  totalSeedConceptsCount: number;
  /** Seed bank version denominator */
  seedBankVersion: string;
  /** Distinct disciplines with at least one investigated concept */
  disciplinesInvestigatedCount: number;
  /** Distinct seed disciplines with at least one investigated seed concept */
  seedDisciplinesInvestigatedCount: number;
  /** Total disciplines in the seed bank */
  totalSeedDisciplinesCount: number;
  /** Breakdown of coverage per discipline */
  disciplineCoverage: DisciplineCoverage[];
  /** Distribution of latest recorded classifications across evaluated configurations */
  latestClassificationBreakdown: Record<EvaluationClassification, number>;
}
