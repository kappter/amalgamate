import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  buildConceptCatalog,
  createUserProposedConcept,
  getAllAvailableConcepts,
} from "@/modules/concept-banks";
import { SAILBOAT_CONCEPT_LIST } from "@/modules/demo/sailboat";
import {
  generateFocusEncounter,
  generateRandomEncounter,
} from "@/modules/encounters";
import {
  detectNewlyUnlockedBadges,
  evaluateParticipationBadges,
  type ParticipationBadgeDefinition,
  type ParticipationBadgeProgress,
} from "@/modules/badges";
import {
  DEFAULT_SIDE_TARGET,
  executeCompassAction,
  type CompassAction,
  type SideTargetConfig,
} from "@/modules/exploration";
import {
  createConceptionNote,
  getCanonicalActivitySummary,
  getConceptionNotesForVersion,
  getEvaluationsForVersion,
  getLatestEvaluationForVersion,
  recordEvaluation,
} from "@/modules/evaluations";
import {
  appendLocalEvidenceReport,
  createLocalEvidenceRecord,
  getEvidenceForCanonicalKey,
} from "@/modules/evidence";
import {
  branchConfigurationByAccretion,
  createRootEncounter,
  generateStableId,
  getAmalgamationVersions,
  getVersionAncestry,
} from "@/modules/lineage";
import { deriveParticipationMetrics } from "@/modules/metrics";
import {
  clearLocalUniverseState,
  exportUniverseJson,
  importUniverseJson,
  loadLocalUniverseState,
  saveLocalUniverseState,
} from "@/modules/persistence";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import { ALL_DISCIPLINES } from "@/modules/concept-banks";
import type {
  Amalgamation,
  AmalgamationVersion,
  CanonicalActivitySummary,
  Concept,
  ConceptionNote,
  ConstituentRole,
  DerivedParticipationMetrics,
  DifficultyTier,
  DisciplineId,
  Evaluation,
  EvaluationClassification,
  EvidenceDraftInput,
  EvidenceReportReason,
  ExistenceEvidence,
  IntellectualEvent,
  LocalUniverseState,
  ProposedNextAction,
} from "@/modules/types";

export interface AmalgamatorContextValue {
  state: LocalUniverseState;
  catalog: Map<string, Concept>;
  allConcepts: Concept[];
  activeAmalgamation: Amalgamation | null;
  activeVersion: AmalgamationVersion | null;
  activeAmalgamationVersions: AmalgamationVersion[];
  activeAncestry: AmalgamationVersion[];
  activeVersionEvaluations: Evaluation[];
  activeVersionConceptionNotes: ConceptionNote[];
  activeCanonicalEvidence: ExistenceEvidence[];
  activeLatestEvaluation: Evaluation | undefined;
  activeActivitySummary: CanonicalActivitySummary | null;
  metrics: DerivedParticipationMetrics;
  badgeProgress: ParticipationBadgeProgress;
  lastUnlockedBadges: ParticipationBadgeDefinition[];
  clearLastUnlockedBadges: () => void;
  leftTarget: SideTargetConfig;
  rightTarget: SideTargetConfig;
  setLeftTarget: React.Dispatch<React.SetStateAction<SideTargetConfig>>;
  setRightTarget: React.Dispatch<React.SetStateAction<SideTargetConfig>>;
  toggleLeftLock: () => void;
  toggleRightLock: () => void;
  resetTargets: () => void;
  compassNotice: string | null;
  clearCompassNotice: () => void;
  runCompassAction: (action: CompassAction) => {
    ok: boolean;
    version: AmalgamationVersion | null;
    isRevisit: boolean;
    visitKey: string | null;
    message: string;
  };
  storageWarning: string | null;
  startRandomEncounter: () => AmalgamationVersion;
  startFocusEncounter: (
    discipline: DisciplineId,
    preferCrossDisciplinary?: boolean
  ) => AmalgamationVersion;
  startEncounterFromConceptIds: (
    conceptIds: string[]
  ) => AmalgamationVersion | null;
  inspectConcept: (conceptId: string) => void;
  recordConceptionNote: (content: string) => ConceptionNote | null;
  submitEvaluation: (input: {
    classification: EvaluationClassification;
    proposedAction?: ProposedNextAction;
    confidence?: number;
    rationale?: string;
    isExplicitPioneerProposal?: boolean;
  }) => Evaluation | null;
  submitLocalEvidence: (input: {
    drafts: EvidenceDraftInput[];
    evaluationId?: string;
  }) => ExistenceEvidence[];
  reportLocalEvidence: (input: {
    evidenceId: string;
    reason: EvidenceReportReason;
    details?: string;
  }) => ExistenceEvidence | null;
  accreteExistingConcept: (input: {
    conceptId: string;
    role?: ConstituentRole;
    rationale?: string;
  }) => AmalgamationVersion | null;
  accreteCustomConcept: (input: {
    name: string;
    definition: string;
    discipline?: DisciplineId;
    subtopic?: string;
    difficulty?: DifficultyTier;
    role?: ConstituentRole;
    rationale?: string;
  }) => { concept: Concept; version: AmalgamationVersion } | null;
  localProposedNames: Record<
    string,
    { name: string; rationale: string; updatedAt: string }
  >;
  setLocalProposedName: (
    canonicalConceptKey: string,
    name: string,
    rationale?: string
  ) => void;
  clearLocalProposedName: (canonicalConceptKey: string) => void;
  selectEncounter: (amalgamationId: string, versionId?: string) => void;
  exportLocalHistory: () => string;
  importLocalHistory: (jsonText: string) => void;
  resetLocalHistory: () => void;
}

const AmalgamatorContext = createContext<AmalgamatorContextValue | null>(null);

const LOCAL_PROPOSED_NAMES_KEY = "amalgamator.localProposedNames.v1";
const VALID_DISCIPLINE_IDS = new Set<string>(ALL_DISCIPLINES.map((d) => d.id));

function loadLocalProposedNames(): Record<
  string,
  { name: string; rationale: string; updatedAt: string }
> {
  try {
    if (typeof window === "undefined") return {};
    const raw = window.localStorage.getItem(LOCAL_PROPOSED_NAMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function AmalgamatorProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { activeUniverse, universeBornConcepts } = useAuthUniverse();
  const [state, setState] = useState<LocalUniverseState>(() => {
    const loaded = loadLocalUniverseState();
    // Seed a welcoming first encounter on clean boot without fabricating any evaluations
    if (loaded.amalgamations.length === 0) {
      const available = getAllAvailableConcepts(loaded.customConcepts);
      const pair = generateRandomEncounter(available);
      const now = new Date().toISOString();
      const { amalgamation, version } = createRootEncounter({
        conceptIds: [pair.concepts[0].id, pair.concepts[1].id],
        mode: "random",
        universeId: loaded.universeId,
        now,
      });
      const event: IntellectualEvent = {
        id: generateStableId("evt"),
        universeId: loaded.universeId,
        type: "encounter_created",
        timestamp: now,
        amalgamationId: amalgamation.id,
        versionId: version.id,
        metadata: { mode: "random", initialBoot: true },
      };
      return {
        ...loaded,
        amalgamations: [amalgamation],
        versions: [version],
        events: [event],
        activeAmalgamationId: amalgamation.id,
        activeVersionId: version.id,
        updatedAt: now,
      };
    }
    return loaded;
  });
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [leftTarget, setLeftTarget] = useState<SideTargetConfig>(
    DEFAULT_SIDE_TARGET
  );
  const [rightTarget, setRightTarget] = useState<SideTargetConfig>(
    DEFAULT_SIDE_TARGET
  );
  const [compassNotice, setCompassNotice] = useState<string | null>(null);
  const [lastUnlockedBadges, setLastUnlockedBadges] = useState<
    ParticipationBadgeDefinition[]
  >([]);
  const [localProposedNames, setLocalProposedNames] = useState<
    Record<string, { name: string; rationale: string; updatedAt: string }>
  >(() => loadLocalProposedNames());

  const clearCompassNotice = useCallback(() => setCompassNotice(null), []);
  const clearLastUnlockedBadges = useCallback(
    () => setLastUnlockedBadges([]),
    []
  );
  const toggleLeftLock = useCallback(() => {
    setLeftTarget((prev) => ({ ...prev, locked: !prev.locked }));
    setCompassNotice(null);
  }, []);
  const toggleRightLock = useCallback(() => {
    setRightTarget((prev) => ({ ...prev, locked: !prev.locked }));
    setCompassNotice(null);
  }, []);
  const resetTargets = useCallback(() => {
    setLeftTarget(DEFAULT_SIDE_TARGET);
    setRightTarget(DEFAULT_SIDE_TARGET);
    setCompassNotice(null);
  }, []);

  useEffect(() => {
    const ok = saveLocalUniverseState(state);
    setStorageWarning(
      ok
        ? null
        : "Local browser storage is unavailable or full. Your session remains active in memory—export a JSON backup from History to preserve your work."
    );
  }, [state]);

  const setLocalProposedName = useCallback(
    (canonicalConceptKey: string, name: string, rationale = "") => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setLocalProposedNames((prev) => {
        const next = {
          ...prev,
          [canonicalConceptKey]: {
            name: trimmed.slice(0, 120),
            rationale: rationale.trim().slice(0, 500),
            updatedAt: new Date().toISOString(),
          },
        };
        try {
          window.localStorage.setItem(
            LOCAL_PROPOSED_NAMES_KEY,
            JSON.stringify(next)
          );
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    []
  );

  const clearLocalProposedName = useCallback((canonicalConceptKey: string) => {
    setLocalProposedNames((prev) => {
      const next = { ...prev };
      delete next[canonicalConceptKey];
      try {
        window.localStorage.setItem(
          LOCAL_PROPOSED_NAMES_KEY,
          JSON.stringify(next)
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Workstream B07: Universe-born concepts become reusable in future encounters
  // strictly within the originating universe (never promoted into the global seed bank).
  const activeUniverseConcepts = useMemo<Concept[]>(() => {
    if (!activeUniverse || universeBornConcepts.length === 0) return [];
    return universeBornConcepts.map((item) => {
      const discipline: DisciplineId = VALID_DISCIPLINE_IDS.has(item.disciplineId)
        ? (item.disciplineId as DisciplineId)
        : "custom";
      return {
        id: item.stableKey,
        name: item.name,
        discipline,
        subtopic: item.originAmalgamationId
          ? "Born in Universe"
          : item.subtopic || "Universe Concept",
        definition: item.definition,
        difficulty: "foundational",
        bankId: `universe:${activeUniverse.id}`,
        bankVersion: "1.0.0",
        version: 1,
        source: "user_proposed",
        createdAt: item.createdAt,
      };
    });
  }, [activeUniverse, universeBornConcepts]);

  const mergedExtraConcepts = useMemo(() => {
    if (activeUniverseConcepts.length === 0) return state.customConcepts;
    const seen = new Set(state.customConcepts.map((c) => c.id));
    const additions = activeUniverseConcepts.filter((c) => !seen.has(c.id));
    return [...additions, ...state.customConcepts];
  }, [activeUniverseConcepts, state.customConcepts]);

  const catalog = useMemo(
    () => buildConceptCatalog(mergedExtraConcepts, SAILBOAT_CONCEPT_LIST),
    [mergedExtraConcepts]
  );

  const allConcepts = useMemo(
    () => getAllAvailableConcepts(mergedExtraConcepts),
    [mergedExtraConcepts]
  );

  const activeAmalgamation = useMemo(() => {
    if (!state.activeAmalgamationId) return null;
    return (
      state.amalgamations.find((a) => a.id === state.activeAmalgamationId) ??
      null
    );
  }, [state.amalgamations, state.activeAmalgamationId]);

  const activeVersion = useMemo(() => {
    if (!state.activeVersionId) return null;
    return state.versions.find((v) => v.id === state.activeVersionId) ?? null;
  }, [state.versions, state.activeVersionId]);

  const activeAmalgamationVersions = useMemo(() => {
    if (!activeAmalgamation) return [];
    return getAmalgamationVersions(activeAmalgamation.id, state.versions);
  }, [activeAmalgamation, state.versions]);

  const activeAncestry = useMemo(() => {
    if (!activeVersion) return [];
    return getVersionAncestry(activeVersion.id, state.versions);
  }, [activeVersion, state.versions]);

  const activeVersionEvaluations = useMemo(() => {
    if (!activeVersion) return [];
    return getEvaluationsForVersion(activeVersion.id, state.evaluations);
  }, [activeVersion, state.evaluations]);

  const activeVersionConceptionNotes = useMemo(() => {
    if (!activeVersion) return [];
    return getConceptionNotesForVersion(
      activeVersion.id,
      state.conceptionNotes
    );
  }, [activeVersion, state.conceptionNotes]);

  const activeCanonicalEvidence = useMemo(() => {
    if (!activeVersion) return [];
    return getEvidenceForCanonicalKey(
      activeVersion.canonicalConceptKey,
      state.evidence
    );
  }, [activeVersion, state.evidence]);

  const activeLatestEvaluation = useMemo(() => {
    if (!activeVersion) return undefined;
    return getLatestEvaluationForVersion(activeVersion.id, state.evaluations);
  }, [activeVersion, state.evaluations]);

  const activeActivitySummary = useMemo(() => {
    if (!activeVersion) return null;
    return getCanonicalActivitySummary(activeVersion, state);
  }, [activeVersion, state]);

  const metrics = useMemo(
    () => deriveParticipationMetrics(state, SAILBOAT_CONCEPT_LIST),
    [state]
  );

  const badgeProgress = useMemo(
    () => evaluateParticipationBadges(metrics.distinctConfigurationsEvaluated),
    [metrics.distinctConfigurationsEvaluated]
  );

  const commitNewRootEncounter = useCallback(
    (input: {
      conceptIds: string[];
      mode: "random" | "focus";
      focusDiscipline?: DisciplineId;
      anchoredConceptId?: string;
      metadata?: Record<string, string | number | boolean>;
    }): { version: AmalgamationVersion; isRevisit: boolean; visitKey: string } => {
      const now = new Date().toISOString();
      const visitKey = generateStableId("visit");
      const { amalgamation, version } = createRootEncounter({
        conceptIds: input.conceptIds,
        mode: input.mode,
        focusDiscipline: input.focusDiscipline,
        anchoredConceptId: input.anchoredConceptId,
        universeId: state.universeId,
        now,
      });

      const demoIds = new Set(
        state.amalgamations.filter((a) => a.isDemo).map((a) => a.id)
      );
      const previouslySeen = state.versions.some(
        (v) =>
          !demoIds.has(v.amalgamationId) &&
          v.canonicalConceptKey === version.canonicalConceptKey
      );

      const eventsToAdd: IntellectualEvent[] = [
        {
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "encounter_created",
          timestamp: now,
          amalgamationId: amalgamation.id,
          versionId: version.id,
          discipline: input.focusDiscipline,
          metadata: {
            mode: input.mode,
            canonicalConceptKey: version.canonicalConceptKey,
            visitKey,
            ...(input.metadata ?? {}),
          },
        },
      ];

      if (previouslySeen) {
        eventsToAdd.push({
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "encounter_revisited",
          timestamp: now,
          amalgamationId: amalgamation.id,
          versionId: version.id,
          metadata: {
            canonicalConceptKey: version.canonicalConceptKey,
            visitKey,
            source: "repeat_root",
          },
        });
      }

      setState((prev) => ({
        ...prev,
        amalgamations: [amalgamation, ...prev.amalgamations],
        versions: [...prev.versions, version],
        events: [...prev.events, ...eventsToAdd],
        activeAmalgamationId: amalgamation.id,
        activeVersionId: version.id,
        updatedAt: now,
      }));

      return { version, isRevisit: previouslySeen, visitKey };
    },
    [state.amalgamations, state.universeId, state.versions]
  );

  const runCompassAction = useCallback(
    (action: CompassAction) => {
      const currentConcepts = (activeVersion?.constituents ?? [])
        .map((c) => catalog.get(c.conceptId))
        .filter((c): c is Concept => Boolean(c));

      const result = executeCompassAction(action, {
        allConcepts,
        currentConcepts,
        leftTarget,
        rightTarget,
        previousCanonicalKey: activeVersion?.canonicalConceptKey ?? null,
      });

      if (!result.ok) {
        setCompassNotice(result.message);
        return {
          ok: false,
          version: null,
          isRevisit: false,
          visitKey: null,
          message: result.message,
        };
      }

      setLeftTarget(result.nextLeftTarget);
      setRightTarget(result.nextRightTarget);
      setCompassNotice(result.boundaryNote ?? null);

      const hasFocusConstraint =
        action !== "drift" &&
        (result.nextLeftTarget.discipline !== "any" ||
          result.nextRightTarget.discipline !== "any");
      const focusDiscipline =
        result.nextLeftTarget.discipline !== "any"
          ? result.nextLeftTarget.discipline
          : result.nextRightTarget.discipline !== "any"
            ? result.nextRightTarget.discipline
            : undefined;

      const committed = commitNewRootEncounter({
        conceptIds: result.concepts.map((c) => c.id),
        mode: hasFocusConstraint ? "focus" : "random",
        focusDiscipline,
        anchoredConceptId: result.nextLeftTarget.locked
          ? result.concepts[0]?.id
          : result.nextRightTarget.locked
            ? result.concepts[1]?.id
            : undefined,
        metadata: { compassAction: action },
      });

      return {
        ok: true,
        version: committed.version,
        isRevisit: committed.isRevisit,
        visitKey: committed.visitKey,
        message: result.boundaryNote ?? result.description,
      };
    },
    [
      activeVersion,
      allConcepts,
      catalog,
      commitNewRootEncounter,
      leftTarget,
      rightTarget,
    ]
  );

  const startRandomEncounter = useCallback(() => {
    const previousKey = activeVersion?.canonicalConceptKey ?? null;
    const pair = generateRandomEncounter(allConcepts, {
      previousCanonicalKey: previousKey,
    });
    const committed = commitNewRootEncounter({
      conceptIds: [pair.concepts[0].id, pair.concepts[1].id],
      mode: "random",
    });
    return committed.version;
  }, [allConcepts, activeVersion?.canonicalConceptKey, commitNewRootEncounter]);

  const startFocusEncounter = useCallback(
    (discipline: DisciplineId, preferCrossDisciplinary = false) => {
      const previousKey = activeVersion?.canonicalConceptKey ?? null;
      const pair = generateFocusEncounter(allConcepts, discipline, {
        previousCanonicalKey: previousKey,
        preferCrossDisciplinary,
      });
      const committed = commitNewRootEncounter({
        conceptIds: [pair.concepts[0].id, pair.concepts[1].id],
        mode: "focus",
        focusDiscipline: discipline,
        anchoredConceptId: pair.anchoredConceptId,
        metadata: { preferCrossDisciplinary },
      });
      return committed.version;
    },
    [allConcepts, activeVersion?.canonicalConceptKey, commitNewRootEncounter]
  );

  const startEncounterFromConceptIds = useCallback(
    (conceptIds: string[]) => {
      const validIds = Array.from(
        new Set(conceptIds.filter((id) => catalog.has(id)))
      );
      if (validIds.length < 2) return null;
      const committed = commitNewRootEncounter({
        conceptIds: validIds,
        mode: "random",
        metadata: { source: "shared_open" },
      });
      return committed.version;
    },
    [catalog, commitNewRootEncounter]
  );

  const inspectConcept = useCallback(
    (conceptId: string) => {
      const concept = catalog.get(conceptId);
      if (!concept || concept.source === "demo") return;

      setState((prev) => {
        const alreadyInvestigated =
          prev.investigatedConceptIds.includes(conceptId);
        const now = new Date().toISOString();
        const event: IntellectualEvent = {
          id: generateStableId("evt"),
          universeId: prev.universeId,
          type: "concept_investigated",
          timestamp: now,
          conceptId,
          discipline: concept.discipline,
          amalgamationId: prev.activeAmalgamationId ?? undefined,
          versionId: prev.activeVersionId ?? undefined,
        };

        return {
          ...prev,
          investigatedConceptIds: alreadyInvestigated
            ? prev.investigatedConceptIds
            : [...prev.investigatedConceptIds, conceptId],
          events: alreadyInvestigated ? prev.events : [...prev.events, event],
          updatedAt: now,
        };
      });
    },
    [catalog]
  );

  const recordConceptionNote = useCallback(
    (content: string) => {
      if (!activeAmalgamation || !activeVersion) return null;
      const trimmed = content.trim();
      if (!trimmed) return null;

      const now = new Date().toISOString();
      const note = createConceptionNote({
        amalgamationId: activeAmalgamation.id,
        versionId: activeVersion.id,
        canonicalConceptKey: activeVersion.canonicalConceptKey,
        content: trimmed,
        existingNotes: state.conceptionNotes,
        universeId: state.universeId,
        now,
      });

      const event: IntellectualEvent = {
        id: generateStableId("evt"),
        universeId: state.universeId,
        type: "conception_noted",
        timestamp: now,
        amalgamationId: activeAmalgamation.id,
        versionId: activeVersion.id,
        noteId: note.id,
        metadata: {
          isInitialObservation: note.isInitialObservation,
          canonicalConceptKey: activeVersion.canonicalConceptKey,
        },
      };

      setState((prev) => ({
        ...prev,
        conceptionNotes: [...prev.conceptionNotes, note],
        amalgamations: prev.amalgamations.map((a) =>
          a.id === activeAmalgamation.id ? { ...a, updatedAt: now } : a
        ),
        events: [...prev.events, event],
        updatedAt: now,
      }));

      return note;
    },
    [activeAmalgamation, activeVersion, state.conceptionNotes, state.universeId]
  );

  const submitEvaluation = useCallback(
    (input: {
      classification: EvaluationClassification;
      proposedAction?: ProposedNextAction;
      confidence?: number;
      rationale?: string;
      isExplicitPioneerProposal?: boolean;
    }) => {
      if (!activeAmalgamation || !activeVersion) return null;

      const now = new Date().toISOString();
      const created = recordEvaluation({
        amalgamationId: activeAmalgamation.id,
        versionId: activeVersion.id,
        classification: input.classification,
        proposedAction: input.proposedAction,
        confidence: input.confidence,
        rationale: input.rationale,
        isExplicitPioneerProposal: input.isExplicitPioneerProposal,
        existingEvaluations: state.evaluations,
        universeId: state.universeId,
        now,
      });

      const newEvents: IntellectualEvent[] = [
        {
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "evaluation_recorded",
          timestamp: now,
          amalgamationId: activeAmalgamation.id,
          versionId: activeVersion.id,
          evaluationId: created.id,
          metadata: {
            classification: created.classification,
            hasRationale: Boolean(created.rationale),
            isExplicitPioneerProposal: Boolean(
              created.isExplicitPioneerProposal
            ),
          },
        },
      ];

      if (created.isExplicitPioneerProposal) {
        newEvents.push({
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "pioneer_proposal_recorded",
          timestamp: now,
          amalgamationId: activeAmalgamation.id,
          versionId: activeVersion.id,
          evaluationId: created.id,
          metadata: {
            canonicalConceptKey: activeVersion.canonicalConceptKey,
            hasRationale: Boolean(created.rationale),
          },
        });
      }

      if (created.isPositionChange) {
        newEvents.push({
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "position_changed",
          timestamp: now,
          amalgamationId: activeAmalgamation.id,
          versionId: activeVersion.id,
          evaluationId: created.id,
          metadata: {
            from: created.previousClassification ?? "",
            to: created.classification,
            hasRationale: Boolean(created.rationale),
          },
        });
      }

      // Detect newly unlocked participation badge(s) without firing on duplicate re-evaluations
      if (!activeAmalgamation.isDemo) {
        const demoIds = new Set(
          state.amalgamations.filter((a) => a.isDemo).map((a) => a.id)
        );
        const vMap = new Map(state.versions.map((v) => [v.id, v]));
        const priorKeys = new Set<string>();
        for (const ev of state.evaluations) {
          if (demoIds.has(ev.amalgamationId)) continue;
          const v = vMap.get(ev.versionId);
          if (v) priorKeys.add(v.canonicalConceptKey);
        }
        const prevDistinct = priorKeys.size;
        priorKeys.add(activeVersion.canonicalConceptKey);
        const nextDistinct = priorKeys.size;
        const newlyUnlocked = detectNewlyUnlockedBadges(
          prevDistinct,
          nextDistinct
        );
        if (newlyUnlocked.length > 0) {
          setLastUnlockedBadges(newlyUnlocked);
        }
      }

      setState((prev) => ({
        ...prev,
        evaluations: [...prev.evaluations, created],
        amalgamations: prev.amalgamations.map((a) =>
          a.id === activeAmalgamation.id ? { ...a, updatedAt: now } : a
        ),
        events: [...prev.events, ...newEvents],
        updatedAt: now,
      }));

      return created;
    },
    [
      activeAmalgamation,
      activeVersion,
      state.amalgamations,
      state.evaluations,
      state.universeId,
      state.versions,
    ]
  );

  const submitLocalEvidence = useCallback(
    (input: { drafts: EvidenceDraftInput[]; evaluationId?: string }) => {
      if (!activeAmalgamation || !activeVersion || input.drafts.length === 0) {
        return [];
      }
      const now = new Date().toISOString();
      const createdItems: ExistenceEvidence[] = input.drafts.map((draft) =>
        createLocalEvidenceRecord({
          version: activeVersion,
          evaluationId: input.evaluationId,
          draft,
          universeId: state.universeId,
          now,
        })
      );
      const newEvents: IntellectualEvent[] = createdItems.map((item) => ({
        id: generateStableId("evt"),
        universeId: state.universeId,
        type: "evidence_submitted",
        timestamp: now,
        amalgamationId: activeAmalgamation.id,
        versionId: activeVersion.id,
        evaluationId: input.evaluationId,
        metadata: {
          evidenceId: item.id,
          sourceDomain: item.sourceDomain,
        },
      }));
      setState((prev) => ({
        ...prev,
        evidence: [...prev.evidence, ...createdItems],
        amalgamations: prev.amalgamations.map((a) =>
          a.id === activeAmalgamation.id ? { ...a, updatedAt: now } : a
        ),
        events: [...prev.events, ...newEvents],
        updatedAt: now,
      }));
      return createdItems;
    },
    [activeAmalgamation, activeVersion, state.universeId]
  );

  const reportLocalEvidence = useCallback(
    (input: {
      evidenceId: string;
      reason: EvidenceReportReason;
      details?: string;
    }) => {
      const target = state.evidence.find((e) => e.id === input.evidenceId);
      if (!target) return null;
      const now = new Date().toISOString();
      const updated = appendLocalEvidenceReport({
        evidence: target,
        reason: input.reason,
        details: input.details,
        now,
      });
      const event: IntellectualEvent = {
        id: generateStableId("evt"),
        universeId: state.universeId,
        type: "evidence_reported",
        timestamp: now,
        amalgamationId: target.amalgamationId,
        versionId: target.versionId,
        metadata: {
          evidenceId: target.id,
          reason: input.reason,
        },
      };
      setState((prev) => ({
        ...prev,
        evidence: prev.evidence.map((item) =>
          item.id === target.id ? updated : item
        ),
        events: [...prev.events, event],
        updatedAt: now,
      }));
      return updated;
    },
    [state.evidence, state.universeId]
  );

  const accreteExistingConcept = useCallback(
    (input: {
      conceptId: string;
      role?: ConstituentRole;
      rationale?: string;
    }) => {
      if (!activeAmalgamation || !activeVersion) return null;
      const now = new Date().toISOString();

      const existingInAmalgamation = getAmalgamationVersions(
        activeAmalgamation.id,
        state.versions
      );

      const branched = branchConfigurationByAccretion({
        parentVersion: activeVersion,
        existingVersionsInAmalgamation: existingInAmalgamation,
        addedConceptId: input.conceptId,
        role: input.role,
        rationale: input.rationale,
        now,
      });

      const event: IntellectualEvent = {
        id: generateStableId("evt"),
        universeId: state.universeId,
        type: "accretion_branched",
        timestamp: now,
        amalgamationId: activeAmalgamation.id,
        versionId: branched.id,
        conceptId: input.conceptId,
        metadata: {
          parentVersionId: activeVersion.id,
          role: input.role ?? "unspecified",
        },
      };

      setState((prev) => ({
        ...prev,
        versions: [...prev.versions, branched],
        amalgamations: prev.amalgamations.map((a) =>
          a.id === activeAmalgamation.id ? { ...a, updatedAt: now } : a
        ),
        events: [...prev.events, event],
        activeVersionId: branched.id,
        updatedAt: now,
      }));

      return branched;
    },
    [activeAmalgamation, activeVersion, state.versions, state.universeId]
  );

  const accreteCustomConcept = useCallback(
    (input: {
      name: string;
      definition: string;
      discipline?: DisciplineId;
      subtopic?: string;
      difficulty?: DifficultyTier;
      role?: ConstituentRole;
      rationale?: string;
    }) => {
      if (!activeAmalgamation || !activeVersion) return null;
      const now = new Date().toISOString();

      const concept = createUserProposedConcept({
        name: input.name,
        definition: input.definition,
        discipline: input.discipline ?? "custom",
        subtopic: input.subtopic,
        difficulty: input.difficulty,
        createdAt: now,
      });

      const existingInAmalgamation = getAmalgamationVersions(
        activeAmalgamation.id,
        state.versions
      );

      const branched = branchConfigurationByAccretion({
        parentVersion: activeVersion,
        existingVersionsInAmalgamation: existingInAmalgamation,
        addedConceptId: concept.id,
        role: input.role,
        rationale: input.rationale,
        now,
      });

      const events: IntellectualEvent[] = [
        {
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "concept_proposed",
          timestamp: now,
          conceptId: concept.id,
          discipline: concept.discipline,
          amalgamationId: activeAmalgamation.id,
          versionId: branched.id,
        },
        {
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "concept_investigated",
          timestamp: now,
          conceptId: concept.id,
          discipline: concept.discipline,
          amalgamationId: activeAmalgamation.id,
          versionId: branched.id,
          metadata: { source: "authored_proposal" },
        },
        {
          id: generateStableId("evt"),
          universeId: state.universeId,
          type: "accretion_branched",
          timestamp: now,
          amalgamationId: activeAmalgamation.id,
          versionId: branched.id,
          conceptId: concept.id,
          metadata: {
            parentVersionId: activeVersion.id,
            role: input.role ?? "unspecified",
            customConcept: true,
          },
        },
      ];

      setState((prev) => ({
        ...prev,
        customConcepts: [concept, ...prev.customConcepts],
        investigatedConceptIds: prev.investigatedConceptIds.includes(concept.id)
          ? prev.investigatedConceptIds
          : [...prev.investigatedConceptIds, concept.id],
        versions: [...prev.versions, branched],
        amalgamations: prev.amalgamations.map((a) =>
          a.id === activeAmalgamation.id ? { ...a, updatedAt: now } : a
        ),
        events: [...prev.events, ...events],
        activeVersionId: branched.id,
        updatedAt: now,
      }));

      return { concept, version: branched };
    },
    [activeAmalgamation, activeVersion, state.versions, state.universeId]
  );

  const selectEncounter = useCallback(
    (amalgamationId: string, versionId?: string) => {
      setState((prev) => {
        const target = prev.amalgamations.find((a) => a.id === amalgamationId);
        if (!target) return prev;
        const versions = getAmalgamationVersions(amalgamationId, prev.versions);
        const resolvedVersion =
          (versionId && versions.find((v) => v.id === versionId)) ||
          versions[versions.length - 1] ||
          null;
        const nextVersionId = resolvedVersion?.id ?? target.rootVersionId;
        // Never inflate revisits when clicking the already-active version or demo records
        const isGenuineRevisit =
          !target.isDemo &&
          Boolean(resolvedVersion) &&
          nextVersionId !== prev.activeVersionId;
        const now = new Date().toISOString();
        const nextEvents =
          isGenuineRevisit && resolvedVersion
            ? [
                ...prev.events,
                {
                  id: generateStableId("evt"),
                  universeId: prev.universeId,
                  type: "encounter_revisited" as const,
                  timestamp: now,
                  amalgamationId: target.id,
                  versionId: resolvedVersion.id,
                  metadata: {
                    canonicalConceptKey: resolvedVersion.canonicalConceptKey,
                    visitKey: generateStableId("visit"),
                    source: "history_reopen",
                  },
                },
              ]
            : prev.events;
        return {
          ...prev,
          activeAmalgamationId: target.id,
          activeVersionId: nextVersionId,
          events: nextEvents,
          updatedAt: isGenuineRevisit ? now : prev.updatedAt,
        };
      });
    },
    []
  );

  const exportLocalHistory = useCallback(
    () => exportUniverseJson(state),
    [state]
  );

  const importLocalHistory = useCallback((jsonText: string) => {
    const imported = importUniverseJson(jsonText);
    setState(imported);
  }, []);

  const resetLocalHistory = useCallback(() => {
    const cleared = clearLocalUniverseState();
    const available = getAllAvailableConcepts([]);
    const pair = generateRandomEncounter(available);
    const now = new Date().toISOString();
    const { amalgamation, version } = createRootEncounter({
      conceptIds: [pair.concepts[0].id, pair.concepts[1].id],
      mode: "random",
      universeId: cleared.universeId,
      now,
    });
    setState({
      ...cleared,
      amalgamations: [amalgamation],
      versions: [version],
      activeAmalgamationId: amalgamation.id,
      activeVersionId: version.id,
      updatedAt: now,
    });
  }, []);

  const value: AmalgamatorContextValue = {
    state,
    catalog,
    allConcepts,
    activeAmalgamation,
    activeVersion,
    activeAmalgamationVersions,
    activeAncestry,
    activeVersionEvaluations,
    activeVersionConceptionNotes,
    activeCanonicalEvidence,
    activeLatestEvaluation,
    activeActivitySummary,
    metrics,
    badgeProgress,
    lastUnlockedBadges,
    clearLastUnlockedBadges,
    leftTarget,
    rightTarget,
    setLeftTarget,
    setRightTarget,
    toggleLeftLock,
    toggleRightLock,
    resetTargets,
    compassNotice,
    clearCompassNotice,
    runCompassAction,
    storageWarning,
    startRandomEncounter,
    startFocusEncounter,
    startEncounterFromConceptIds,
    inspectConcept,
    recordConceptionNote,
    submitEvaluation,
    submitLocalEvidence,
    reportLocalEvidence,
    accreteExistingConcept,
    accreteCustomConcept,
    localProposedNames,
    setLocalProposedName,
    clearLocalProposedName,
    selectEncounter,
    exportLocalHistory,
    importLocalHistory,
    resetLocalHistory,
  };

  return (
    <AmalgamatorContext.Provider value={value}>
      {children}
    </AmalgamatorContext.Provider>
  );
}

export function useAmalgamator() {
  const ctx = useContext(AmalgamatorContext);
  if (!ctx) {
    throw new Error("useAmalgamator must be used within AmalgamatorProvider");
  }
  return ctx;
}
