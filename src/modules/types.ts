/**
 * Amalgamator — Milestone 0 / 0.1 Domain Model
 *
 * Designed as a versioned conceptual hypergraph with stable identifiers and
 * explicit universe scoping so local browser storage can migrate cleanly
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
  /** Optional browser-local M1.4 membership snapshot; never part of canonical identity. */
  identity?: import("./identity").ConstituentIdentity;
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
 * Five independent relationship classifications from docs/GOVERNANCE.md.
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
  /** Optional concise written justification */
  rationale?: string;
  /**
   * True only when the evaluator explicitly marks this evaluation as a local
   * pioneer proposal for a potentially novel configuration (docs/INTELLECTUAL_LINEAGE.md).
   * Local timestamps do not establish worldwide priority or legal ownership.
   */
  isExplicitPioneerProposal?: boolean;
  /** True if this evaluation changed classification from the evaluator's prior position on this version */
  isPositionChange: boolean;
  previousClassification?: EvaluationClassification;
  createdAt: string;
  schemaVersion: number;
}

/**
 * Immutable timestamped research/conception note capturing initial observations
 * ("the moment of conception", docs/INTELLECTUAL_LINEAGE.md) separately from
 * formal evaluations. Appending a note never overwrites earlier observations.
 */
export interface ConceptionNote {
  id: string;
  universeId: string;
  amalgamationId: string;
  versionId: string;
  canonicalConceptKey: string;
  content: string;
  /** Distinguishes the first recorded observation on a configuration from follow-up notes */
  isInitialObservation: boolean;
  createdAt: string;
  schemaVersion: number;
}

export type EvidenceVerificationStatus =
  | "user_submitted"
  | "independently_verified"
  | "disputed";

export type EvidenceReportReason =
  | "broken_link"
  | "irrelevant"
  | "misleading"
  | "unsafe_or_spam";

export interface EvidencePreviewMetadata {
  siteName?: string;
  pageTitle?: string;
  description?: string;
  sourceKind?: string;
  pathSummary?: string;
}

export interface EvidenceReport {
  id: string;
  reason: EvidenceReportReason;
  details?: string;
  createdAt: string;
}

export interface EvidenceDraftInput {
  artifactName: string;
  sourceUrl: string;
  thumbnailUrl?: string;
  explanation: string;
  attributionLabel?: string;
  previewMetadata?: EvidencePreviewMetadata;
}

/**
 * User-submitted supporting evidence for an "Already in existence" relationship.
 * Stores only validated external HTTPS URLs and lightweight plain-text metadata;
 * never downloads, caches, or stores image binaries.
 *
 * Epistemic notice: user-submitted evidence is explicitly distinguished from
 * independently verified evidence; a submitted URL does not establish validity.
 */
export interface ExistenceEvidence {
  id: string;
  universeId: string;
  amalgamationId: string;
  versionId: string;
  canonicalConceptKey: string;
  evaluationId?: string;
  contributorLabel: string;
  artifactName: string;
  sourceUrl: string;
  sourceDomain: string;
  thumbnailUrl?: string;
  explanation: string;
  attributionLabel?: string;
  previewMetadata: EvidencePreviewMetadata;
  verificationStatus: EvidenceVerificationStatus;
  verificationNote?: string;
  reports: EvidenceReport[];
  createdAt: string;
  schemaVersion: number;
}

export type IntellectualEventType =
  | "concept_investigated"
  | "encounter_created"
  | "encounter_revisited"
  | "conception_noted"
  | "evaluation_recorded"
  | "pioneer_proposal_recorded"
  | "position_changed"
  | "accretion_branched"
  | "concept_proposed"
  | "evidence_submitted"
  | "evidence_reported";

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
  noteId?: string;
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
  /** Immutable timestamped conception & research notes kept separate from formal evaluations */
  conceptionNotes: ConceptionNote[];
  /** Append-only supporting evidence records for existing artifacts or abstract concepts */
  evidence: ExistenceEvidence[];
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
  /** Total non-demo encounters experienced (initial encounters + revisits) */
  totalEncounters: number;
  /** Distinct canonical concept configurations encountered at least once */
  uniqueConfigurationsEncountered: number;
  /** Total revisits across already-encountered canonical concept configurations (E05) */
  revisitCount: number;
  /** Distinct canonical configurations revisited at least once */
  revisitedConfigurationsCount: number;
  /** Per-canonical-configuration revisit counts (order-independent) */
  revisitCountByCanonicalKey: Record<string, number>;
  /** Raw submitted evaluations across all encounters and revisions */
  lifetimeEvaluationCount: number;
  /** Distinct logical encounters (Amalgamations) evaluated at least once */
  distinctAmalgamationsEvaluated: number;
  /** Distinct canonical concept configurations (by sorted concept IDs) evaluated at least once */
  distinctConfigurationsEvaluated: number;
  /** Distinct version records (AmalgamationVersions) evaluated at least once */
  distinctVersionsEvaluated: number;
  /** Explicit first-recorded local pioneer proposals per canonical configuration */
  pioneerProposalsLocal: number;
  /** Total immutable conception / research notes recorded */
  conceptionNotesCount: number;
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
  /** Distribution of latest recorded classifications across distinct canonical configurations */
  latestClassificationBreakdown: Record<EvaluationClassification, number>;
}

/**
 * Honest local activity summary for a canonical configuration shown in The Dance
 * activity strip (D05) without exposing pre-vote distributions or synthetic consensus.
 */
export interface CanonicalActivitySummary {
  canonicalConceptKey: string;
  /** Number of distinct revisits to this canonical configuration (excluding initial encounter) */
  revisitCount: number;
  /** Raw evaluation events recorded locally on this exact canonical configuration */
  evaluationEventCount: number;
  /** Distinct local evaluators (0 or 1 in local-only prototype; never fabricated) */
  distinctLocalParticipants: number;
  /** Timestamped conception notes recorded on this canonical configuration */
  conceptionNoteCount: number;
  /** Number of versions/branches associated with this encounter lineage */
  branchCount: number;
  /** True when an explicit local pioneer proposal has already been recorded for this canonical key */
  hasExplicitPioneerProposal: boolean;
  /** Timestamp of the earliest explicit local pioneer proposal on this canonical key, if any */
  firstPioneerProposalAt?: string;
  /** True when this canonical key has no prior explicit pioneer proposal in this local universe */
  isPioneerEligibleLocal: boolean;
  /** True when no evaluation has ever been recorded on this canonical key locally */
  isUnexaminedLocal: boolean;
  /** Timestamp of earliest encounter or observation on this canonical key */
  firstEncounteredAt?: string;
}
