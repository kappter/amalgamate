import {
  DEFAULT_UNIVERSE_ID,
  SCHEMA_VERSION,
  type Amalgamation,
  type AmalgamationVersion,
  type Concept,
  type ConceptionNote,
  type Evaluation,
  type EvaluationClassification,
  type EvidencePreviewMetadata,
  type EvidenceVerificationStatus,
  type ExistenceEvidence,
  type IntellectualEvent,
  type LocalUniverseState,
} from "../types";

export const STORAGE_KEY = "amalgamator.local_universe.v1" as const;

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const VALID_CLASSIFICATIONS = new Set<EvaluationClassification>([
  "already_established",
  "potentially_novel_meaningful",
  "meaningful_trivial",
  "no_defensible_relationship",
  "insufficient_information",
]);

function getDefaultStorage(): StorageAdapter | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidAmalgamation(value: unknown): value is Amalgamation {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.universeId === "string" &&
    typeof value.rootVersionId === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.mode === "random" ||
      value.mode === "focus" ||
      value.mode === "demo")
  );
}

function isValidVersion(value: unknown): value is AmalgamationVersion {
  if (!isRecord(value)) return false;
  if (
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.amalgamationId !== "string" ||
    !value.amalgamationId ||
    typeof value.label !== "string" ||
    typeof value.versionNumber !== "number" ||
    typeof value.canonicalConceptKey !== "string" ||
    typeof value.createdAt !== "string" ||
    !Array.isArray(value.constituents) ||
    value.constituents.length < 2
  ) {
    return false;
  }
  return value.constituents.every(
    (c) =>
      isRecord(c) &&
      typeof c.conceptId === "string" &&
      c.conceptId.length > 0 &&
      typeof c.addedAt === "string"
  );
}

function isValidEvaluation(value: unknown): value is Evaluation {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.amalgamationId === "string" &&
    typeof value.versionId === "string" &&
    typeof value.classification === "string" &&
    VALID_CLASSIFICATIONS.has(
      value.classification as EvaluationClassification
    ) &&
    typeof value.isPositionChange === "boolean" &&
    typeof value.createdAt === "string"
  );
}

function isValidConceptionNote(value: unknown): value is ConceptionNote {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.amalgamationId === "string" &&
    typeof value.versionId === "string" &&
    typeof value.canonicalConceptKey === "string" &&
    typeof value.content === "string" &&
    value.content.trim().length > 0 &&
    typeof value.createdAt === "string"
  );
}

function isValidEvidence(value: unknown): value is ExistenceEvidence {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.amalgamationId === "string" &&
    typeof value.versionId === "string" &&
    typeof value.canonicalConceptKey === "string" &&
    typeof value.artifactName === "string" &&
    value.artifactName.trim().length >= 2 &&
    typeof value.sourceUrl === "string" &&
    /^https:\/\//i.test(value.sourceUrl) &&
    typeof value.explanation === "string" &&
    value.explanation.trim().length >= 5 &&
    typeof value.createdAt === "string"
  );
}

function isValidConcept(value: unknown): value is Concept {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    typeof value.definition === "string" &&
    value.definition.trim().length > 0 &&
    typeof value.discipline === "string" &&
    typeof value.difficulty === "string"
  );
}

function isValidEvent(value: unknown): value is IntellectualEvent {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.type === "string" &&
    typeof value.timestamp === "string"
  );
}

export function createEmptyUniverseState(
  now = new Date().toISOString(),
  universeId = DEFAULT_UNIVERSE_ID
): LocalUniverseState {
  return {
    schemaVersion: SCHEMA_VERSION,
    universeId,
    universeName: "Personal Observatory",
    createdAt: now,
    updatedAt: now,
    amalgamations: [],
    versions: [],
    evaluations: [],
    conceptionNotes: [],
    evidence: [],
    customConcepts: [],
    investigatedConceptIds: [],
    events: [],
    activeAmalgamationId: null,
    activeVersionId: null,
  };
}

/**
 * Validates and normalizes parsed JSON into a referentially consistent LocalUniverseState.
 * Backwards-compatible with Milestone 0 backups that predate `conceptionNotes`.
 * When strict=true (used for explicit JSON import), throws descriptive errors on
 * unsupported future schema versions or malformed records.
 */
export function hydrateUniverseState(
  raw: unknown,
  options: { strict?: boolean } = {}
): LocalUniverseState {
  const { strict = false } = options;

  if (!isRecord(raw)) {
    if (strict) {
      throw new Error("Invalid Amalgamator backup: expected a JSON object.");
    }
    return createEmptyUniverseState();
  }

  // Enforce schema version compatibility rather than silently rewriting future versions
  if (typeof raw.schemaVersion === "number") {
    if (raw.schemaVersion > SCHEMA_VERSION) {
      const msg = `Unsupported backup schemaVersion ${raw.schemaVersion} (this version supports up to v${SCHEMA_VERSION}).`;
      if (strict) throw new Error(msg);
      return createEmptyUniverseState();
    }
  } else if (strict && raw.schemaVersion !== undefined) {
    throw new Error("Invalid backup schemaVersion field.");
  }

  if (
    strict &&
    (!Array.isArray(raw.amalgamations) || !Array.isArray(raw.versions))
  ) {
    throw new Error(
      "Backup file is missing required amalgamations or versions arrays."
    );
  }

  const rawAmalgamations = Array.isArray(raw.amalgamations)
    ? raw.amalgamations
    : [];
  const rawVersions = Array.isArray(raw.versions) ? raw.versions : [];
  const rawEvaluations = Array.isArray(raw.evaluations) ? raw.evaluations : [];
  const rawConceptionNotes = Array.isArray(raw.conceptionNotes)
    ? raw.conceptionNotes
    : [];
  const rawEvidence = Array.isArray(raw.evidence) ? raw.evidence : [];
  const rawCustomConcepts = Array.isArray(raw.customConcepts)
    ? raw.customConcepts
    : [];
  const rawEvents = Array.isArray(raw.events) ? raw.events : [];

  if (strict) {
    if (!rawAmalgamations.every(isValidAmalgamation)) {
      throw new Error("Backup contains malformed amalgamation records.");
    }
    if (!rawVersions.every(isValidVersion)) {
      throw new Error("Backup contains malformed configuration version records.");
    }
    if (!rawEvaluations.every(isValidEvaluation)) {
      throw new Error("Backup contains malformed evaluation records.");
    }
    if (!rawConceptionNotes.every(isValidConceptionNote)) {
      throw new Error("Backup contains malformed conception note records.");
    }
    if (!rawEvidence.every(isValidEvidence)) {
      throw new Error("Backup contains malformed evidence records.");
    }
    if (!rawCustomConcepts.every(isValidConcept)) {
      throw new Error("Backup contains malformed custom concept records.");
    }
  }

  const amalgamations = rawAmalgamations.filter(isValidAmalgamation);
  const amalgamationIds = new Set(amalgamations.map((a) => a.id));

  // Keep only versions referencing an existing amalgamation
  const versions = rawVersions
    .filter(isValidVersion)
    .filter((v) => amalgamationIds.has(v.amalgamationId));
  const versionMap = new Map(versions.map((v) => [v.id, v]));

  // Keep only evaluations whose versionId exists and belongs to the same amalgamationId
  const evaluations = rawEvaluations.filter(isValidEvaluation).filter((ev) => {
    const version = versionMap.get(ev.versionId);
    return Boolean(version && version.amalgamationId === ev.amalgamationId);
  });

  // Keep only conception notes whose versionId exists and belongs to the same amalgamationId
  const conceptionNotes = rawConceptionNotes
    .filter(isValidConceptionNote)
    .filter((note) => {
      const version = versionMap.get(note.versionId);
      return Boolean(version && version.amalgamationId === note.amalgamationId);
    })
    .map((note) => ({
      ...note,
      isInitialObservation: Boolean(note.isInitialObservation),
    }));

  const evidence = rawEvidence
    .filter(isValidEvidence)
    .filter((item) => {
      const version = versionMap.get(item.versionId);
      return Boolean(version && version.amalgamationId === item.amalgamationId);
    })
    .map((item) => ({
      ...item,
      reports: Array.isArray(item.reports) ? item.reports : [],
      previewMetadata: isRecord(item.previewMetadata)
        ? (item.previewMetadata as EvidencePreviewMetadata)
        : {},
      verificationStatus:
        (item.verificationStatus === "independently_verified" ||
        item.verificationStatus === "disputed"
          ? item.verificationStatus
          : "user_submitted") as EvidenceVerificationStatus,
    }));

  const customConcepts = rawCustomConcepts.filter(isValidConcept);
  const events = rawEvents.filter(isValidEvent);

  const investigatedConceptIds = Array.isArray(raw.investigatedConceptIds)
    ? Array.from(
        new Set(
          raw.investigatedConceptIds.filter(
            (id): id is string => typeof id === "string" && id.length > 0
          )
        )
      )
    : [];

  // Reconcile activeAmalgamationId and activeVersionId so they always refer to a matching pair
  let activeAmalgamationId: string | null =
    typeof raw.activeAmalgamationId === "string" &&
    amalgamationIds.has(raw.activeAmalgamationId)
      ? raw.activeAmalgamationId
      : amalgamations[0]?.id ?? null;

  let activeVersionId: string | null = null;
  if (activeAmalgamationId) {
    const candidateVersion =
      typeof raw.activeVersionId === "string"
        ? versionMap.get(raw.activeVersionId)
        : undefined;
    if (
      candidateVersion &&
      candidateVersion.amalgamationId === activeAmalgamationId
    ) {
      activeVersionId = candidateVersion.id;
    } else {
      const matching = versions.filter(
        (v) => v.amalgamationId === activeAmalgamationId
      );
      activeVersionId = matching[matching.length - 1]?.id ?? null;
      if (!activeVersionId) {
        activeAmalgamationId = null;
      }
    }
  }

  const now = new Date().toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    universeId:
      typeof raw.universeId === "string" && raw.universeId
        ? raw.universeId
        : DEFAULT_UNIVERSE_ID,
    universeName:
      typeof raw.universeName === "string" && raw.universeName
        ? raw.universeName
        : "Personal Observatory",
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now,
    amalgamations,
    versions,
    evaluations,
    conceptionNotes,
    evidence,
    customConcepts,
    investigatedConceptIds,
    events,
    activeAmalgamationId,
    activeVersionId,
  };
}

export function loadLocalUniverseState(
  storage: StorageAdapter | null = getDefaultStorage()
): LocalUniverseState {
  if (!storage) return createEmptyUniverseState();
  try {
    const serialized = storage.getItem(STORAGE_KEY);
    if (!serialized) return createEmptyUniverseState();
    const parsed = JSON.parse(serialized);
    return hydrateUniverseState(parsed, { strict: false });
  } catch {
    return createEmptyUniverseState();
  }
}

export function saveLocalUniverseState(
  state: LocalUniverseState,
  storage: StorageAdapter | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const payload: LocalUniverseState = {
      ...state,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalUniverseState(
  storage: StorageAdapter | null = getDefaultStorage()
): LocalUniverseState {
  if (storage) {
    try {
      storage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore storage errors */
    }
  }
  return createEmptyUniverseState();
}

export function exportUniverseJson(state: LocalUniverseState): string {
  return JSON.stringify(
    {
      ...state,
      exportedAt: new Date().toISOString(),
      schemaVersion: SCHEMA_VERSION,
    },
    null,
    2
  );
}

export function importUniverseJson(jsonText: string): LocalUniverseState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Backup file is not valid JSON.");
  }
  return hydrateUniverseState(parsed, { strict: true });
}
