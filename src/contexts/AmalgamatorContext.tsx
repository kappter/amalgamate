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
  type CompassAction,
  type SideTargetConfig,
} from "@/modules/exploration";
import {
  executeIdentityCompassAction,
  foundationalConceptId,
  resolveConstituentIdentities,
  useIdentityPreferences,
  withConstituentIdentities,
  type ChannelPalette,
  type ConstituentIdentity,
  type IdentityAssignment,
} from "@/modules/identity";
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
import {
  buildBranchTargetOptions,
  buildLocalBankImportTransaction,
  computeBankBranchCoverageSummaries,
  computeTextSha256Hex,
  loadLocalSeedEngineState,
  resolveBranchConceptIdSet,
  reverseLocalBankImport,
  saveLocalSeedEngineState,
  type BankCoverageSummary,
  type BranchBadgeConfig,
  type BranchTargetOption,
  type ImportedConceptBankRecord,
  type LocalSeedEngineState,
  type SeedImportPreview,
} from "@/modules/seed-engine";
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
  activeConstituentIdentities: Map<string, ConstituentIdentity>;
  lockedConceptIds: ReadonlySet<string>;
  toggleConstituentLock: (conceptId: string) => void;
  channelPalette: ChannelPalette;
  setChannelColor: (channel: "A" | "B", hex: string) => void;
  resetChannelPalette: () => void;
  identityStorageWarning: string | null;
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
  // Milestone 1.3: The Seed Engine
  importedConceptBanks: ImportedConceptBankRecord[];
  activeImportedConceptBanks: ImportedConceptBankRecord[];
  branchTargetOptions: BranchTargetOption[];
  branchCoverageSummaries: BankCoverageSummary[];
  canImportConceptBanks: boolean;
  importConceptBankAuthorizationReason: string | null;
  commitSeedBankImport: (input: {
    bankName: string;
    bankSlug?: string;
    bankDescription?: string;
    sourceFilename: string;
    csvText: string;
    sourceAttribution?: string;
    rightsSummary?: string;
    preview: SeedImportPreview;
  }) => Promise<{ bankName: string; versionLabel: string; conceptCount: number }>;
  reverseConceptBankImport: (
    bankImportId: string,
    reason?: string
  ) => Promise<void>;
  saveBranchBadgeConfig: (input: {
    bankImportId: string;
    branchNodeKey: string;
    badgeSlug: string;
    badgeName: string;
    badgeDescription?: string;
    minDistinctConcepts: number;
    minCoverageRatio?: number | null;
    accentHex?: string;
    isActive?: boolean;
  }) => Promise<void>;
  targetOrbWithBranch: (
    side: "left" | "right" | "both",
    targetKey: string | null,
    branchLabel?: string | null
  ) => void;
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
  const {
    user,
    activeUniverse,
    universeBornConcepts,
    sharedConceptBanks,
    sharedImportedConcepts,
    sharedBranchCoverage,
    importSharedConceptBank,
    reverseSharedConceptBank,
    upsertSharedBranchBadge,
  } = useAuthUniverse();
  const identityPreferences = useIdentityPreferences(user?.id ?? "local-participant");
  const [localSeedState, setLocalSeedState] = useState<LocalSeedEngineState>(
    () => loadLocalSeedEngineState()
  );
  const [state, setState] = useState<LocalUniverseState>(() => {
    const loaded = loadLocalUniverseState();
    // Seed a welcoming first encounter on clean boot without fabricating any evaluations
    if (loaded.amalgamations.length === 0) {
      const available = getAllAvailableConcepts(loaded.customConcepts);
      const pair = generateRandomEncounter(available);
      const now = new Date().toISOString();
      const { amalgamation, version: rootVersion } = createRootEncounter({
        conceptIds: [pair.concepts[0].id, pair.concepts[1].id],
        mode: "random",
        universeId: loaded.universeId,
        now,
      });
      const version = withConstituentIdentities(rootVersion, { catalog: new Map(available.map((c) => [c.id, c])) });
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
  const [leftTargetState, setLeftTarget] = useState<SideTargetConfig>(
    DEFAULT_SIDE_TARGET
  );
  const [rightTargetState, setRightTarget] = useState<SideTargetConfig>(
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

  useEffect(() => {
    const res = saveLocalSeedEngineState(localSeedState);
    if (!res.ok && res.warning) {
      setStorageWarning(res.warning);
    }
  }, [localSeedState]);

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

  const importedConceptBanks = useMemo<ImportedConceptBankRecord[]>(() => {
    if (activeUniverse) {
      return sharedConceptBanks;
    }
    return localSeedState.banks;
  }, [activeUniverse, sharedConceptBanks, localSeedState.banks]);

  const activeImportedConceptBanks = useMemo(
    () => importedConceptBanks.filter((b) => b.status === "active"),
    [importedConceptBanks]
  );

  const activeImportedConcepts = useMemo<Concept[]>(() => {
    if (activeUniverse) {
      return sharedImportedConcepts;
    }
    return localSeedState.importedConcepts;
  }, [activeUniverse, sharedImportedConcepts, localSeedState.importedConcepts]);

  const branchTargetOptions = useMemo(
    () => buildBranchTargetOptions(activeImportedConceptBanks),
    [activeImportedConceptBanks]
  );

  const branchConceptResolver = useCallback(
    (branchTargetKey: string) =>
      resolveBranchConceptIdSet(activeImportedConceptBanks, branchTargetKey),
    [activeImportedConceptBanks]
  );

  const canImportConceptBanks = useMemo(() => {
    if (!activeUniverse) return true; // Local workspace owner
    return activeUniverse.role === "administrator";
  }, [activeUniverse]);

  const importConceptBankAuthorizationReason = useMemo(() => {
    if (!activeUniverse) return null;
    if (activeUniverse.role === "administrator") return null;
    return `Only universe administrators can import or reverse concept banks in "${activeUniverse.name}". Your role is "${activeUniverse.role}".`;
  }, [activeUniverse]);

  const mergedExtraConcepts = useMemo(() => {
    const combined: Concept[] = [];
    const seen = new Set<string>();
    const pushIfNew = (list: readonly Concept[]) => {
      for (const c of list) {
        if (!seen.has(c.id)) {
          seen.add(c.id);
          combined.push(c);
        }
      }
    };
    pushIfNew(activeUniverseConcepts);
    pushIfNew(activeImportedConcepts);
    pushIfNew(state.customConcepts);
    return combined;
  }, [activeUniverseConcepts, activeImportedConcepts, state.customConcepts]);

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

  const activeConstituentIdentities = useMemo(
    () => resolveConstituentIdentities(activeVersion, state.versions),
    [activeVersion, state.versions]
  );
  const lockedConceptIds = useMemo<ReadonlySet<string>>(() => {
    const membershipIds = new Set(identityPreferences.preferences.lockedMembershipIds);
    return new Set([...activeConstituentIdentities].filter(([, identity]) => membershipIds.has(identity.id)).map(([conceptId]) => conceptId));
  }, [activeConstituentIdentities, identityPreferences.preferences.lockedMembershipIds]);
  const toggleConstituentLock = useCallback((conceptId: string) => {
    const identity = activeConstituentIdentities.get(conceptId);
    if (!identity) return;
    identityPreferences.toggleLock(identity.id);
    setCompassNotice(null);
  }, [activeConstituentIdentities, identityPreferences.toggleLock]);
  const foundationalA = foundationalConceptId(activeConstituentIdentities, "A");
  const foundationalB = foundationalConceptId(activeConstituentIdentities, "B");
  const leftTarget = useMemo(() => ({ ...leftTargetState, locked: Boolean(foundationalA && lockedConceptIds.has(foundationalA)) }), [leftTargetState, foundationalA, lockedConceptIds]);
  const rightTarget = useMemo(() => ({ ...rightTargetState, locked: Boolean(foundationalB && lockedConceptIds.has(foundationalB)) }), [rightTargetState, foundationalB, lockedConceptIds]);
  const toggleLeftLock = useCallback(() => { if (foundationalA) toggleConstituentLock(foundationalA); }, [foundationalA, toggleConstituentLock]);
  const toggleRightLock = useCallback(() => { if (foundationalB) toggleConstituentLock(foundationalB); }, [foundationalB, toggleConstituentLock]);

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

  const localExposedConceptIds = useMemo(() => {
    const demoIds = new Set(
      state.amalgamations.filter((a) => a.isDemo).map((a) => a.id)
    );
    const exposed = new Set<string>();
    for (const v of state.versions) {
      if (demoIds.has(v.amalgamationId)) continue;
      for (const c of v.constituents) {
        exposed.add(c.conceptId);
      }
    }
    for (const cid of state.investigatedConceptIds) {
      exposed.add(cid);
    }
    return exposed;
  }, [state.amalgamations, state.versions, state.investigatedConceptIds]);

  const branchCoverageSummaries = useMemo<BankCoverageSummary[]>(() => {
    if (activeUniverse) {
      return sharedBranchCoverage;
    }
    return computeBankBranchCoverageSummaries(
      activeImportedConceptBanks,
      localExposedConceptIds,
      localSeedState.branchBadges
    );
  }, [
    activeUniverse,
    sharedBranchCoverage,
    activeImportedConceptBanks,
    localExposedConceptIds,
    localSeedState.branchBadges,
  ]);

  const commitNewRootEncounter = useCallback(
    (input: {
      conceptIds: string[];
      mode: "random" | "focus";
      focusDiscipline?: DisciplineId;
      anchoredConceptId?: string;
      metadata?: Record<string, string | number | boolean>;
      identityAssignments?: ReadonlyMap<string, IdentityAssignment>;
      /** null for unrestricted draws: do not claim current selected branch provenance. */
      identityTargets?: { A: SideTargetConfig; B: SideTargetConfig } | null;
    }): { version: AmalgamationVersion; isRevisit: boolean; visitKey: string } => {
      const now = new Date().toISOString();
      const visitKey = generateStableId("visit");
      const { amalgamation, version: rootVersion } = createRootEncounter({
        conceptIds: input.conceptIds,
        mode: input.mode,
        focusDiscipline: input.focusDiscipline,
        anchoredConceptId: input.anchoredConceptId,
        universeId: state.universeId,
        now,
      });
      const identified = withConstituentIdentities(rootVersion, {
        retained: activeConstituentIdentities,
        assignments: input.identityAssignments,
        catalog,
        targets: input.identityTargets === null ? undefined : input.identityTargets ?? { A: leftTarget, B: rightTarget },
        banks: activeImportedConceptBanks,
      });
      const retainedConstituents = new Map(activeVersion?.constituents.map((c) => [c.conceptId, c]) ?? []);
      const version = { ...identified, constituents: identified.constituents.map((c) => {
        const prior = retainedConstituents.get(c.conceptId);
        return prior ? { ...c, ...prior, identity: c.identity } : c;
      }) };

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
    [state.amalgamations, state.universeId, state.versions, activeConstituentIdentities, activeVersion, catalog, leftTarget, rightTarget, activeImportedConceptBanks]
  );

  const runCompassAction = useCallback(
    (action: CompassAction) => {
      const currentConcepts = (activeVersion?.constituents ?? [])
        .map((c) => catalog.get(c.conceptId))
        .filter((c): c is Concept => Boolean(c));

      if (activeVersion && currentConcepts.length !== activeVersion.constituents.length) {
        const message = "Some historical concepts are unavailable in the current catalog. Existing constituents and locks were preserved.";
        setCompassNotice(message);
        return { ok: false, version: null, isRevisit: false, visitKey: null, message };
      }
      const result = executeIdentityCompassAction(action, {
        allConcepts,
        currentConcepts,
        identities: activeConstituentIdentities,
        lockedConceptIds,
        leftTarget,
        rightTarget,
        branchConceptResolver,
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
          result.nextRightTarget.discipline !== "any" ||
          Boolean(result.nextLeftTarget.branchTargetKey) ||
          Boolean(result.nextRightTarget.branchTargetKey));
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
        anchoredConceptId: foundationalA && lockedConceptIds.has(foundationalA)
          ? foundationalA
          : foundationalB && lockedConceptIds.has(foundationalB)
            ? foundationalB
            : undefined,
        metadata: { compassAction: action },
        identityAssignments: result.identityAssignments,
        identityTargets: action === "drift" ? null : { A: result.nextLeftTarget, B: result.nextRightTarget },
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
      branchConceptResolver,
      catalog,
      commitNewRootEncounter,
      leftTarget,
      rightTarget,
      activeConstituentIdentities,
      foundationalA,
      foundationalB,
      lockedConceptIds,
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
      identityTargets: null,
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
        identityTargets: null,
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
        identityTargets: null,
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

      const rawBranch = branchConfigurationByAccretion({
        parentVersion: activeVersion,
        existingVersionsInAmalgamation: existingInAmalgamation,
        addedConceptId: input.conceptId,
        role: input.role,
        rationale: input.rationale,
        now,
      });
      const branched = withConstituentIdentities(rawBranch, {
        retained: activeConstituentIdentities,
        catalog,
        targets: { A: leftTarget, B: rightTarget },
        banks: activeImportedConceptBanks,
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
    [activeAmalgamation, activeVersion, state.versions, state.universeId, activeConstituentIdentities, catalog, leftTarget, rightTarget, activeImportedConceptBanks]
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

      const rawBranch = branchConfigurationByAccretion({
        parentVersion: activeVersion,
        existingVersionsInAmalgamation: existingInAmalgamation,
        addedConceptId: concept.id,
        role: input.role,
        rationale: input.rationale,
        now,
      });
      // Authored proposals originate in their own local concept bank, not the current
      // imported source branch. Channel A records the introduction, not invented provenance.
      const branched = withConstituentIdentities(rawBranch, {
        retained: activeConstituentIdentities,
        catalog: new Map([...catalog, [concept.id, concept]]),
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
    [activeAmalgamation, activeVersion, state.versions, state.universeId, activeConstituentIdentities, catalog]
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
    const { amalgamation, version: rootVersion } = createRootEncounter({
      conceptIds: [pair.concepts[0].id, pair.concepts[1].id],
      mode: "random",
      universeId: cleared.universeId,
      now,
    });
    const version = withConstituentIdentities(rootVersion, { catalog: new Map(available.map((c) => [c.id, c])) });
    setState({
      ...cleared,
      amalgamations: [amalgamation],
      versions: [version],
      activeAmalgamationId: amalgamation.id,
      activeVersionId: version.id,
      updatedAt: now,
    });
  }, []);

  const commitSeedBankImport = useCallback(
    async (input: {
      bankName: string;
      bankSlug?: string;
      bankDescription?: string;
      sourceFilename: string;
      csvText: string;
      sourceAttribution?: string;
      rightsSummary?: string;
      preview: SeedImportPreview;
    }) => {
      if (!canImportConceptBanks) {
        throw new Error(
          importConceptBankAuthorizationReason ||
            "You are not authorized to import concept banks into this universe."
        );
      }
      if (!input.preview.valid) {
        throw new Error("Resolve all CSV validation errors before importing.");
      }

      if (activeUniverse) {
        const sha256 = await computeTextSha256Hex(input.csvText);
        const receipt = await importSharedConceptBank({
          bankSlug: input.bankSlug || input.bankName || input.sourceFilename,
          bankName: input.bankName,
          bankDescription: input.bankDescription,
          sourceFilename: input.sourceFilename,
          sourceSha256: sha256,
          sourceAttribution: input.sourceAttribution,
          rightsSummary: input.rightsSummary,
          nodes: input.preview.rows.map((r) => ({
            node_id: r.nodeId,
            parent_id: r.parentId,
            name: r.name,
            type: r.type,
            definition: r.definition,
            source_url: r.sourceUrl,
            rights: r.rights,
            difficulty: r.difficulty,
            source_ref: r.sourceRef,
          })),
        });
        return {
          bankName: receipt.bankName,
          versionLabel: receipt.versionLabel,
          conceptCount: receipt.conceptCount,
        };
      }

      const tx = await buildLocalBankImportTransaction({
        universeId: state.universeId,
        bankName: input.bankName,
        bankSlug: input.bankSlug,
        bankDescription: input.bankDescription,
        sourceFilename: input.sourceFilename,
        csvText: input.csvText,
        sourceAttribution: input.sourceAttribution,
        rightsSummary: input.rightsSummary,
        preview: input.preview,
        existingCatalog: allConcepts,
        priorBanks: localSeedState.banks,
      });

      setLocalSeedState((prev) => ({
        ...prev,
        banks: tx.nextBanks,
        importedConcepts: [
          ...prev.importedConcepts,
          ...tx.newCanonicalConcepts,
        ],
      }));

      return {
        bankName: tx.createdBank.bankName,
        versionLabel: tx.createdBank.versionLabel,
        conceptCount: tx.createdBank.conceptCount,
      };
    },
    [
      canImportConceptBanks,
      importConceptBankAuthorizationReason,
      activeUniverse,
      importSharedConceptBank,
      state.universeId,
      allConcepts,
      localSeedState.banks,
    ]
  );

  const reverseConceptBankImport = useCallback(
    async (bankImportId: string, reason?: string) => {
      if (!canImportConceptBanks) {
        throw new Error(
          importConceptBankAuthorizationReason ||
            "You are not authorized to reverse concept bank imports."
        );
      }
      if (activeUniverse) {
        await reverseSharedConceptBank(bankImportId, reason);
      } else {
        setLocalSeedState((prev) => ({
          ...prev,
          banks: reverseLocalBankImport(prev.banks, bankImportId, reason),
        }));
      }
      // Clear any active orb targeting pointing at the reversed bank import
      const prefix = `${bankImportId}::`;
      setLeftTarget((prev) =>
        prev.branchTargetKey?.startsWith(prefix)
          ? { ...prev, branchTargetKey: null, branchLabel: null }
          : prev
      );
      setRightTarget((prev) =>
        prev.branchTargetKey?.startsWith(prefix)
          ? { ...prev, branchTargetKey: null, branchLabel: null }
          : prev
      );
    },
    [
      canImportConceptBanks,
      importConceptBankAuthorizationReason,
      activeUniverse,
      reverseSharedConceptBank,
    ]
  );

  const saveBranchBadgeConfig = useCallback(
    async (input: {
      bankImportId: string;
      branchNodeKey: string;
      badgeSlug: string;
      badgeName: string;
      badgeDescription?: string;
      minDistinctConcepts: number;
      minCoverageRatio?: number | null;
      accentHex?: string;
      isActive?: boolean;
    }) => {
      if (!canImportConceptBanks) {
        throw new Error(
          importConceptBankAuthorizationReason ||
            "Only authorized administrators can configure branch exploration badges."
        );
      }
      if (activeUniverse) {
        await upsertSharedBranchBadge(input);
        return;
      }
      const now = new Date().toISOString();
      const slug =
        input.badgeSlug
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, "-")
          .replace(/^-+|-+$/g, "") || generateStableId("bbadge");
      const targetBank = localSeedState.banks.find(
        (b) => b.id === input.bankImportId
      );
      const targetNode = targetBank?.nodes.find(
        (n) => n.nodeKey === input.branchNodeKey
      );
      const newCfg: BranchBadgeConfig = {
        id: generateStableId("bbadge"),
        universeId: state.universeId,
        bankImportId: input.bankImportId,
        bankSlug: targetBank?.bankSlug ?? "imported-bank",
        branchNodeKey: input.branchNodeKey,
        branchName: targetNode?.name ?? input.branchNodeKey,
        badgeSlug: slug,
        badgeName: input.badgeName.trim(),
        badgeDescription: (input.badgeDescription ?? "").trim(),
        minDistinctConcepts: Math.max(1, Math.floor(input.minDistinctConcepts)),
        minCoverageRatio:
          input.minCoverageRatio === undefined ? null : input.minCoverageRatio,
        accentHex: input.accentHex || "#e5b567",
        isActive: input.isActive ?? true,
        createdAt: now,
      };
      setLocalSeedState((prev) => ({
        ...prev,
        branchBadges: [
          newCfg,
          ...prev.branchBadges.filter(
            (b) =>
              !(
                b.bankImportId === newCfg.bankImportId &&
                b.branchNodeKey === newCfg.branchNodeKey &&
                b.badgeSlug === newCfg.badgeSlug
              )
          ),
        ],
      }));
    },
    [
      canImportConceptBanks,
      importConceptBankAuthorizationReason,
      activeUniverse,
      upsertSharedBranchBadge,
      state.universeId,
    ]
  );

  const targetOrbWithBranch = useCallback(
    (
      side: "left" | "right" | "both",
      targetKey: string | null,
      branchLabel?: string | null
    ) => {
      const resolvedLabel =
        branchLabel ??
        (targetKey
          ? (branchTargetOptions.find((o) => o.targetKey === targetKey)
              ?.branchName ?? "Imported Branch")
          : null);
      const apply = (prev: SideTargetConfig): SideTargetConfig => ({
        ...prev,
        discipline: targetKey ? "any" : prev.discipline,
        branchTargetKey: targetKey,
        branchLabel: targetKey ? resolvedLabel : null,
      });
      if (side === "left" || side === "both") {
        setLeftTarget(apply);
      }
      if (side === "right" || side === "both") {
        setRightTarget(apply);
      }
      setCompassNotice(
        targetKey
          ? `Targeted ${side === "both" ? "both orbs" : `${side} orb`} to ${resolvedLabel}. Press Explore to draw from this branch.`
          : null
      );
    },
    [branchTargetOptions]
  );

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
    activeConstituentIdentities,
    lockedConceptIds,
    toggleConstituentLock,
    channelPalette: identityPreferences.preferences.channelPalette,
    setChannelColor: identityPreferences.setChannelColor,
    resetChannelPalette: identityPreferences.resetChannelPalette,
    identityStorageWarning: identityPreferences.warning,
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
    importedConceptBanks,
    activeImportedConceptBanks,
    branchTargetOptions,
    branchCoverageSummaries,
    canImportConceptBanks,
    importConceptBankAuthorizationReason,
    commitSeedBankImport,
    reverseConceptBankImport,
    saveBranchBadgeConfig,
    targetOrbWithBranch,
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
