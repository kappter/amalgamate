import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Columns2,
  Maximize2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { getLeftBankAccretionSource, isEligibleAccretionCandidate, pickRandomAccretionCandidate } from "@/components/accretionLibrary";
import { AccretionModal } from "@/components/AccretionModal";
import { ActivityStrip } from "@/components/ActivityStrip";
import { ActivityCenterModal } from "@/components/ActivityCenterModal";
import { AuthModal } from "@/components/AuthModal";
import { BuzzBirthPanel } from "@/components/BuzzBirthPanel";
import { ConceptBankView } from "@/components/ConceptBankView";
import { ConceptInspector } from "@/components/ConceptInspector";
import { ConceptionNotesPanel } from "@/components/ConceptionNotesPanel";
import { EvaluationDeck } from "@/components/EvaluationDeck";
import { EvidenceCollectionPanel } from "@/components/EvidenceCollectionPanel";
import { ExplorationCompassBar } from "@/components/ExplorationCompassBar";
import { HistoryView } from "@/components/HistoryView";
import { KeyboardShortcutsModal } from "@/components/KeyboardShortcutsModal";
import { LineageNavigator } from "@/components/LineageNavigator";
import { LocalMigrationModal } from "@/components/LocalMigrationModal";
import {
  ObservatoryHeader,
  type ObservatoryTab,
} from "@/components/ObservatoryHeader";
import { OrbitalStage } from "@/components/OrbitalStage";
import { PassportView } from "@/components/PassportView";
import { PeripheralDrawer } from "@/components/PeripheralDrawer";
import { PotentialQuickConfirmModal } from "@/components/PotentialQuickConfirmModal";
import { SailboatDemoView } from "@/components/SailboatDemoView";
import { UniverseModal } from "@/components/UniverseModal";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { StudyCollectionHandoff } from "@/components/StudyCollectionHandoff";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import {
  getDisciplineMeta,
} from "@/modules/concept-banks";
import { resolveBranchConceptIdSet } from "@/modules/seed-engine";
import {
  classifyStageSwipe,
  reduceDrawerState,
} from "@/modules/dance/drawers";
import {
  parseObservatoryDeepLink,
  pushReturnSnapshot,
  type PreviousEncounterSnapshot,
} from "@/modules/deeplinks";
import type { CompassAction } from "@/modules/exploration";
import { canRevealCollectiveEvidence } from "@/modules/evidence";
import type { SharedActivityItem } from "@/modules/supabase/types";
import type {
  Concept,
  ConstituentRole,
  DisciplineId,
  EvidenceDraftInput,
  EvidenceReportReason,
} from "@/modules/types";
import { cn } from "@/lib/utils";

type EncounterLayoutMode = "dance" | "split";

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  ) {
    return true;
  }
  return Boolean(target.closest("[data-no-swipe='true']"));
}

export default function Home() {
  const {
    state,
    catalog,
    allConcepts,
    activeAmalgamation,
    activeVersion,
    activeAmalgamationVersions,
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
    activeImportedConceptBanks,
    branchTargetOptions,
    targetOrbWithBranch,
  } = useAmalgamator();

  const {
    hasActiveSession,
    activeUniverse,
    selectSpace,
    pendingInviteToken,
    sharedBuzz,
    sharedEvidence,
    sharedBuzzDetail,
    resolveSharedDeepLink,
    refreshUniverseConcepts,
    syncEncounterToActiveUniverse,
    syncEvaluationToActiveUniverse,
    syncEvidenceToActiveUniverse,
    reportSharedEvidenceInUniverse,
    syncBranchToActiveUniverse,
    syncPrivateNoteToActiveUniverse,
  } = useAuthUniverse();

  const [activeTab, setActiveTab] = useState<ObservatoryTab>("encounter");
  const [layoutMode, setLayoutMode] = useState<EncounterLayoutMode>("dance");
  const [openDrawer, dispatchDrawer] = useReducer(reduceDrawerState, "none");

  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(
    null
  );
  const [conceptionNoteDraft, setConceptionNoteDraft] = useState("");
  const [accretionOpen, setAccretionOpen] = useState(false);
  const [accretionNotice, setAccretionNotice] = useState<{ versionId: string; message: string } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [universesOpen, setUniversesOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [migrationOpen, setMigrationOpen] = useState(false);
  const [potentialConfirm, setPotentialConfirm] = useState<{
    open: boolean;
    source: "swipe_up" | "keyboard" | "button";
  }>({ open: false, source: "button" });
  const [returnStack, setReturnStack] = useState<PreviousEncounterSnapshot[]>([]);
  const [pendingDeepLink, setPendingDeepLink] = useState(() =>
    typeof window !== "undefined"
      ? parseObservatoryDeepLink(window.location.search)
      : null
  );
  const restoredDraftRef = useRef<string | null>(null);

  // Stable visit key per active encounter transition for shared-universe refresh deduplication (E05)
  const activeVisitKeyRef = useRef<string | null>(null);

  // Touch/swipe tracking for 4-way stage gestures (D04 + E04)
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    scrollY: number;
    inControl: boolean;
  } | null>(null);

  // Keep selected concept aligned when activeVersion changes; clear note draft only per version
  useEffect(() => {
    if (!activeVersion) return;
    const ids = activeVersion.constituents.map((c) => c.conceptId);
    if (!selectedConceptId || !ids.includes(selectedConceptId)) {
      const target = activeVersion.addedConceptId ?? ids[0] ?? null;
      setSelectedConceptId(target);
    }
  }, [activeVersion, selectedConceptId]);

  useEffect(() => {
    if (restoredDraftRef.current !== null) {
      setConceptionNoteDraft(restoredDraftRef.current);
      restoredDraftRef.current = null;
      return;
    }
    setConceptionNoteDraft("");
  }, [activeVersion?.id]);

  // Workstream B01: Hydrate shareable deep links (?u=<universeId>&a=<amalgamationId> or ?config=<canonicalKey>)
  useEffect(() => {
    if (!pendingDeepLink) return;
    if (pendingDeepLink.kind === "local_config" && pendingDeepLink.canonicalKey) {
      const ids = pendingDeepLink.canonicalKey
        .split("::")
        .filter((id: string) => catalog.has(id));
      if (ids.length >= 2) {
        const ver = startEncounterFromConceptIds(ids);
        if (ver) {
          setSelectedConceptId(ver.constituents[0]?.conceptId ?? null);
          setActiveTab("encounter");
          toast.success("Opened linked configuration on the Living Canvas.");
        }
      } else {
        toast.message(
          "The linked configuration references concepts outside your local bank."
        );
      }
      setPendingDeepLink(null);
      return;
    }

    if (!hasActiveSession) {
      toast.message(
        "Sign in and belong to this universe to open the linked shared amalgamation."
      );
      setAuthOpen(true);
      return;
    }

    if (!pendingDeepLink.universeId || !pendingDeepLink.amalgamationId) {
      setPendingDeepLink(null);
      return;
    }

    let cancelled = false;
    resolveSharedDeepLink(
      pendingDeepLink.universeId,
      pendingDeepLink.amalgamationId
    )
      .then(async (resolved) => {
        if (cancelled) return;
        if (activeUniverse?.id !== resolved.universeId) {
          selectSpace(resolved.universeId);
          await refreshUniverseConcepts().catch(() => []);
        }
        const keys = resolved.constituents.map((c) => c.stableKey);
        const ver = startEncounterFromConceptIds(keys);
        if (ver) {
          setSelectedConceptId(ver.constituents[0]?.conceptId ?? null);
          setActiveTab("encounter");
          dispatchDrawer({ type: "close" });
          toast.success(
            "Opened persistent shared amalgamation from link."
          );
        }
        setPendingDeepLink(null);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(
          err instanceof Error
            ? err.message
            : "Could not open linked shared amalgamation."
        );
        setPendingDeepLink(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    pendingDeepLink,
    hasActiveSession,
    activeUniverse?.id,
    catalog,
    resolveSharedDeepLink,
    selectSpace,
    refreshUniverseConcepts,
    startEncounterFromConceptIds,
  ]);

  // Automatically open Universe modal when arriving via an ?invite=<token> link
  useEffect(() => {
    if (pendingInviteToken) {
      setUniversesOpen(true);
    }
  }, [pendingInviteToken]);

  // Subtle, non-interruptive participation badge celebration toast (E03)
  useEffect(() => {
    if (lastUnlockedBadges.length === 0) return;
    for (const badge of lastUnlockedBadges) {
      toast.success(`Badge Earned: ${badge.name}`, {
        description: badge.tagline,
      });
    }
    clearLastUnlockedBadges();
  }, [lastUnlockedBadges, clearLastUnlockedBadges]);

  // Sync active encounter & refresh genuine shared Buzz when inside a shared universe
  useEffect(() => {
    if (!activeUniverse || !activeVersion || !activeAmalgamation) return;
    if (activeAmalgamation.isDemo) return;
    const conceptIds = activeVersion.constituents.map((c) => c.conceptId);
    const visitKey =
      activeVisitKeyRef.current ??
      `boot_${activeUniverse.id}_${activeVersion.id}`;
    syncEncounterToActiveUniverse({
      conceptIds,
      mode: activeAmalgamation.mode,
      focusDisciplineId: activeAmalgamation.focusDiscipline ?? null,
      clientVisitKey: visitKey,
    }).catch(() => {
      // Non-blocking: local stage remains responsive even if offline
    });
  }, [
    activeUniverse?.id,
    activeVersion?.id,
    activeAmalgamation?.id,
    activeAmalgamation?.isDemo,
    activeAmalgamation?.mode,
    activeAmalgamation?.focusDiscipline,
    activeVersion,
    activeUniverse,
    syncEncounterToActiveUniverse,
  ]);

  // Dismiss peripheral drawers automatically when leaving the Encounter view
  useEffect(() => {
    if (activeTab !== "encounter" && openDrawer !== "none") {
      dispatchDrawer({ type: "close" });
    }
  }, [activeTab, openDrawer]);

  const handleSelectConcept = (
    conceptId: string,
    openInvestigationIfDance = false
  ) => {
    setSelectedConceptId(conceptId);
    inspectConcept(conceptId);
    if (openInvestigationIfDance && layoutMode === "dance") {
      dispatchDrawer({ type: "open_left" });
    }
  };

  const handleNewRandom = () => {
    const res = runCompassAction("drift");
    if (res.ok && res.version) {
      activeVisitKeyRef.current = res.visitKey;
      setSelectedConceptId(res.version.constituents[0]?.conceptId ?? null);
      setActiveTab("encounter");
      dispatchDrawer({ type: "close" });
      toast.success(
        res.isRevisit
          ? "Drifted into a familiar configuration (revisit recorded)."
          : "Drifted across the full conceptual bank."
      );
    }
  };

  const handleCompassAction = (action: CompassAction) => {
    const res = runCompassAction(action);
    if (!res.ok) {
      toast.message(res.message);
      return;
    }
    if (res.version) {
      activeVisitKeyRef.current = res.visitKey;
      setSelectedConceptId(
        action === "right"
          ? (res.version.constituents[1]?.conceptId ??
              res.version.constituents[0]?.conceptId ??
              null)
          : (res.version.constituents[0]?.conceptId ?? null)
      );
      setActiveTab("encounter");
      dispatchDrawer({ type: "close" });
      if (res.isRevisit) {
        toast.message(
          "Returning to a previously encountered configuration (revisit tracked)."
        );
      }
    }
  };

  const handleFocusFromSubView = (discipline: DisciplineId) => {
    setLeftTarget({
      discipline,
      level: "any",
      locked: false,
      branchTargetKey: null,
      branchLabel: null,
    });
    setRightTarget({
      discipline: "any",
      level: "any",
      locked: false,
      branchTargetKey: null,
      branchLabel: null,
    });
    const version = startFocusEncounter(discipline, true);
    activeVisitKeyRef.current = `focus_${version.id}`;
    setSelectedConceptId(version.constituents[0]?.conceptId ?? null);
    setActiveTab("encounter");
    dispatchDrawer({ type: "close" });
    toast.success(
      `Targeting ${getDisciplineMeta(discipline).label} through Channel A.`
    );
  };

  const branchConceptResolver = useMemo(
    () => (key: string) =>
      resolveBranchConceptIdSet(activeImportedConceptBanks, key),
    [activeImportedConceptBanks]
  );

  const accretionLibrary = useMemo(
    () => getLeftBankAccretionSource(
      allConcepts,
      leftTarget,
      new Set(activeVersion?.constituents.map((constituent) => constituent.conceptId) ?? []),
      branchConceptResolver
    ),
    [allConcepts, leftTarget, activeVersion, branchConceptResolver]
  );

  // Lineage currently has no MAX_CONSTITUENTS cap; its documented model permits
  // any number of distinct concepts. Do not invent an arbitrary new limit here.
  const commitExistingAccretion = (input: {
    conceptId: string;
    role?: ConstituentRole;
    rationale?: string;
  }) => {
    if (!activeVersion) return;
    const currentIds = new Set(activeVersion.constituents.map((constituent) => constituent.conceptId));
    const currentSource = getLeftBankAccretionSource(allConcepts, leftTarget, currentIds, branchConceptResolver);
    if (!isEligibleAccretionCandidate(input.conceptId, currentSource.pool, currentIds)) {
      throw new Error("This entity is not eligible in the current Channel A source, or is already in the amalgamation. Choose another source entity.");
    }
    const parentConceptIds = activeVersion.constituents.map((constituent) => constituent.conceptId);
    const branched = accreteExistingConcept(input);
    if (!branched) throw new Error("The current encounter is no longer available. No entity was added.");
    setSelectedConceptId(input.conceptId);
    setAccretionNotice({
      versionId: branched.id,
      message: `Added ${catalog.get(input.conceptId)?.name ?? "an entity"}. Existing constituents retained.`,
    });
    if (activeUniverse) {
      syncBranchToActiveUniverse({
        parentConceptIds,
        addedConceptId: input.conceptId,
        role: input.role,
        accretionReason: input.rationale,
      }).catch((error) => {
        setAccretionNotice({
          versionId: branched.id,
          message: error instanceof Error ? error.message : "Added locally; shared lineage sync did not complete.",
        });
      });
    }
  };

  const handleQuickAccretion = () => {
    if (!activeVersion) return;
    const currentIds = new Set(activeVersion.constituents.map((constituent) => constituent.conceptId));
    const source = getLeftBankAccretionSource(allConcepts, leftTarget, currentIds, branchConceptResolver);
    const candidate = pickRandomAccretionCandidate(source.pool);
    if (!candidate) {
      setAccretionNotice({ versionId: activeVersion.id, message: source.emptyReason ?? "No additional entities are available in the Channel A source." });
      return;
    }
    try {
      commitExistingAccretion({ conceptId: candidate.id });
    } catch (error) {
      setAccretionNotice({ versionId: activeVersion.id, message: error instanceof Error ? error.message : "This entity could not be added." });
    }
  };

  const handleTargetBranchAndExplore = (
    side: "left" | "right" | "both",
    targetKey: string,
    branchLabel: string
  ) => {
    targetOrbWithBranch(side, targetKey, branchLabel);
    setActiveTab("encounter");
    dispatchDrawer({ type: "close" });
    toast.success(
      `Set ${side === "both" ? "both channels" : side === "left" ? "Channel A" : "Channel B"} to ${branchLabel}. Press Explore to draw from this branch.`
    );
  };

  const handleRevisit = (amalgamationId: string, versionId?: string) => {
    activeVisitKeyRef.current = `revisit_${amalgamationId}_${versionId ?? "latest"}_${Date.now()}`;
    selectEncounter(amalgamationId, versionId);
    setActiveTab("encounter");
    dispatchDrawer({ type: "close" });
  };

  // Workstream B03: Save current encounter + unfinished note before opening a notification target
  const captureCurrentEncounterForReturn = () => {
    if (!activeAmalgamation || !activeVersion) return;
    const names = activeVersion.constituents
      .map((c) => catalog.get(c.conceptId)?.name ?? c.conceptId)
      .slice(0, 3);
    setReturnStack((prev) =>
      pushReturnSnapshot(prev, {
        amalgamationId: activeAmalgamation.id,
        versionId: activeVersion.id,
        label: names.join(" × "),
        selectedConceptId,
        conceptionNoteDraft,
        savedAt: new Date().toISOString(),
      })
    );
  };

  const handleReturnToPreviousEncounter = () => {
    if (returnStack.length === 0) return;
    const snapshot = returnStack[returnStack.length - 1];
    setReturnStack((prev) => prev.slice(0, -1));
    restoredDraftRef.current = snapshot.conceptionNoteDraft;
    selectEncounter(snapshot.amalgamationId, snapshot.versionId);
    setSelectedConceptId(snapshot.selectedConceptId);
    setActiveTab("encounter");
    toast.success(`Returned to ${snapshot.label}. Unfinished note preserved.`);
  };

  const handleOpenActivityEvent = async (ev: SharedActivityItem) => {
    captureCurrentEncounterForReturn();
    if (ev.amalgamationId && activeUniverse) {
      try {
        const resolved = await resolveSharedDeepLink(
          activeUniverse.id,
          ev.amalgamationId
        );
        const ver = startEncounterFromConceptIds(
          resolved.constituents.map((c) => c.stableKey)
        );
        if (ver) {
          setSelectedConceptId(ver.constituents[0]?.conceptId ?? null);
          setActiveTab("encounter");
          dispatchDrawer({ type: "close" });
          toast.success("Opened amalgamation from The Buzz. Previous encounter saved.");
          return;
        }
      } catch {
        // Fallback to canonicalConceptKey below
      }
    }
    if (ev.canonicalConceptKey) {
      const ids = ev.canonicalConceptKey
        .split("::")
        .filter((k) => catalog.has(k));
      if (ids.length >= 2) {
        const ver = startEncounterFromConceptIds(ids);
        if (ver) {
          setSelectedConceptId(ver.constituents[0]?.conceptId ?? null);
          setActiveTab("encounter");
          dispatchDrawer({ type: "close" });
          toast.success("Opened amalgamation from The Buzz. Previous encounter saved.");
          return;
        }
      }
    }
    toast.info("This activity event does not map to a locally loaded concept pair.");
  };

  const handleSaveConceptionNote = (content: string) => {
    const saved = recordConceptionNote(content);
    if (saved) {
      if (activeUniverse && activeVersion) {
        syncPrivateNoteToActiveUniverse({
          conceptIds: activeVersion.constituents.map((c) => c.conceptId),
          content: saved.content,
          isInitialObservation: saved.isInitialObservation,
        }).catch((err) => {
          toast.error(
            err instanceof Error
              ? err.message
              : "Saved locally, but could not sync private note to universe."
          );
        });
      }
      toast.success(
        saved.isInitialObservation
          ? `Initial conception note timestamped for ${activeVersion?.label ?? "configuration"}.`
          : `Follow-up note appended to ${activeVersion?.label ?? "configuration"}.`
      );
    }
  };

  const handleSubmitEvaluation = (
    input: Parameters<typeof submitEvaluation>[0] & {
      evidenceDrafts?: EvidenceDraftInput[];
    }
  ) => {
    const created = submitEvaluation(input);
    if (created) {
      const drafts = input.evidenceDrafts ?? [];
      if (drafts.length > 0) {
        try {
          submitLocalEvidence({ drafts, evaluationId: created.id });
        } catch (err) {
          toast.error(
            err instanceof Error
              ? err.message
              : "Evaluation saved, but attached evidence could not be validated."
          );
        }
      }
      if (activeUniverse && activeVersion) {
        const conceptIds = activeVersion.constituents.map((c) => c.conceptId);
        syncEvaluationToActiveUniverse({
          conceptIds,
          classification: input.classification,
          proposedAction: input.proposedAction,
          confidence: input.confidence,
          rationale: input.rationale,
          claimPioneer: input.isExplicitPioneerProposal,
        })
          .then(async (res) => {
            if (res?.pioneerRecorded) {
              toast.success(
                `Verified pioneer proposal recorded in "${activeUniverse.name}".`
              );
            }
            if (drafts.length > 0) {
              await syncEvidenceToActiveUniverse({
                conceptIds,
                evaluationId: res?.evaluationId ?? null,
                drafts,
              });
              toast.success(
                `Recorded ${drafts.length} supporting evidence ${drafts.length === 1 ? "source" : "sources"} in "${activeUniverse.name}".`
              );
            }
          })
          .catch((err) => {
            toast.error(
              err instanceof Error
                ? err.message
                : "Saved locally, but could not sync evaluation to shared universe."
            );
          });
      }
      toast.success(
        created.isExplicitPioneerProposal
          ? `Pioneer proposal recorded for ${activeVersion?.label ?? "configuration"}.`
          : created.isPositionChange
            ? `Position change recorded on ${activeVersion?.label ?? "configuration"}.`
            : `Evaluation preserved for ${activeVersion?.label ?? "configuration"}.`
      );
    }
  };

  const handleAddStandaloneEvidence = async (draft: EvidenceDraftInput) => {
    if (!activeVersion) return;
    submitLocalEvidence({
      drafts: [draft],
      evaluationId: activeLatestEvaluation?.id,
    });
    if (activeUniverse) {
      await syncEvidenceToActiveUniverse({
        conceptIds: activeVersion.constituents.map((c) => c.conceptId),
        drafts: [draft],
      });
    }
    toast.success("Supporting evidence recorded (user-submitted · unverified).");
  };

  const handleReportEvidence = async (input: {
    evidenceId: string;
    reason: EvidenceReportReason;
    details?: string;
    isShared: boolean;
  }) => {
    if (!activeVersion) return;
    if (input.isShared && activeUniverse) {
      await reportSharedEvidenceInUniverse({
        conceptIds: activeVersion.constituents.map((c) => c.conceptId),
        evidenceId: input.evidenceId,
        reason: input.reason,
        details: input.details,
      });
    } else {
      reportLocalEvidence({
        evidenceId: input.evidenceId,
        reason: input.reason,
        details: input.details,
      });
    }
    toast.success("Evidence report recorded. Submission history remains preserved.");
  };

  // Horizontal touch swipe handler for peripheral drawers (vertical-scroll safe)
  // 4-way scroll-safe touch swipe handler (D04 horizontal drawers + E04 swipe-up Potential / swipe-down Explore)
  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (layoutMode !== "dance" || e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
      inControl: isInteractiveTarget(e.target),
    };
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (layoutMode !== "dance" || !touchStartRef.current) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!touch) return;

    const hasSelection =
      typeof window !== "undefined" &&
      Boolean(window.getSelection()?.toString().trim());

    const direction = classifyStageSwipe({
      startX: start.x,
      startY: start.y,
      endX: touch.clientX,
      endY: touch.clientY,
      elapsedMs: Date.now() - start.time,
      viewportWidth: typeof window !== "undefined" ? window.innerWidth : 1024,
      viewportHeight: typeof window !== "undefined" ? window.innerHeight : 768,
      startedInInteractiveControl: start.inControl,
      drawerOpen: openDrawer !== "none" || potentialConfirm.open,
      hasTextSelection: hasSelection,
      scrollYAtStart: start.scrollY,
      scrollYAtEnd: typeof window !== "undefined" ? window.scrollY : 0,
    });

    if (direction === "right") {
      dispatchDrawer({ type: "swipe_right" });
    } else if (direction === "left") {
      dispatchDrawer({ type: "swipe_left" });
    } else if (direction === "up") {
      setPotentialConfirm({ open: true, source: "swipe_up" });
    } else if (direction === "down") {
      handleCompassAction("explore");
    }
  };

  // Keyboard navigation & drawer shortcuts (paused inside inputs or open modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Locally owned dialogs (such as Stage Help) are not in Home's state.
      // Keep shortcuts paused through their exit animation as well; Escape and
      // focus return belong to the modal, not the encounter underneath it.
      if (
        e.defaultPrevented ||
        document.querySelector('[role="dialog"], dialog[open]') ||
        accretionOpen ||
        shortcutsOpen ||
        authOpen ||
        universesOpen ||
        activityOpen ||
        migrationOpen ||
        potentialConfirm.open
      ) {
        return;
      }

      if (e.key === "Escape" && openDrawer !== "none") {
        e.preventDefault();
        dispatchDrawer({ type: "close" });
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey) return;

      // Alt+Arrow compass shortcuts (E01)
      if (e.altKey && activeTab === "encounter") {
        if (e.key === "ArrowUp") {
          e.preventDefault();
          handleCompassAction("broaden");
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          handleCompassAction("deepen");
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          handleCompassAction("left");
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleCompassAction("right");
        }
        return;
      }
      if (e.altKey) return;

      // Shift+L / Shift+R foundational A1 / B1 lock shortcuts (E02)
      if (e.shiftKey && activeTab === "encounter") {
        if (e.key === "L") {
          e.preventDefault();
          toggleLeftLock();
          return;
        }
        if (e.key === "R") {
          e.preventDefault();
          toggleRightLock();
          return;
        }
      }

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if ((e.key === "n" || e.key === "N") && activeTab === "encounter") {
        e.preventDefault();
        handleCompassAction("explore");
      } else if ((e.key === "d" || e.key === "D") && activeTab === "encounter") {
        e.preventDefault();
        handleNewRandom();
      } else if ((e.key === "p" || e.key === "P") && activeTab === "encounter") {
        e.preventDefault();
        setPotentialConfirm({ open: true, source: "keyboard" });
      } else if ((e.key === "i" || e.key === "I") && activeTab === "encounter") {
        e.preventDefault();
        setAccretionOpen(true);
      } else if (e.key === "l" && activeTab === "encounter") {
        e.preventDefault();
        setLayoutMode((prev) => (prev === "dance" ? "split" : "dance"));
        dispatchDrawer({ type: "close" });
      } else if (
        activeTab === "encounter" &&
        layoutMode === "dance" &&
        (e.key === "[" || e.key === "ArrowLeft")
      ) {
        e.preventDefault();
        dispatchDrawer({ type: "toggle_left" });
      } else if (
        activeTab === "encounter" &&
        layoutMode === "dance" &&
        (e.key === "]" || e.key === "ArrowRight")
      ) {
        e.preventDefault();
        dispatchDrawer({ type: "toggle_right" });
      } else if (e.key === "1") {
        setActiveTab("encounter");
      } else if (e.key === "2") {
        setActiveTab("history");
      } else if (e.key === "3") {
        setActiveTab("passport");
      } else if (e.key === "4") {
        setActiveTab("bank");
      } else if (e.key === "5") {
        setActiveTab("demo");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const uninspectedCount = useMemo(() => {
    if (!activeVersion) return 0;
    const inspectedSet = new Set(state.investigatedConceptIds);
    return activeVersion.constituents.filter(
      (c) => !inspectedSet.has(c.conceptId)
    ).length;
  }, [activeVersion, state.investigatedConceptIds]);

  const nonDemoHistoryCount = useMemo(
    () => state.amalgamations.filter((a) => !a.isDemo).length,
    [state.amalgamations]
  );

  const evidenceUnlocked = useMemo(() => {
    if (!activeVersion) return false;
    return canRevealCollectiveEvidence({
      canonicalConceptKey: activeVersion.canonicalConceptKey,
      versions: state.versions,
      evaluations: state.evaluations,
      sharedCallerHasEvaluated: sharedBuzz?.callerHasEvaluated,
    });
  }, [
    activeVersion,
    state.versions,
    state.evaluations,
    sharedBuzz?.callerHasEvaluated,
  ]);

  const focusMeta = activeAmalgamation?.focusDiscipline
    ? getDisciplineMeta(activeAmalgamation.focusDiscipline)
    : undefined;

  const currentConcepts = useMemo(
    () =>
      (activeVersion?.constituents ?? [])
        .map((c) => catalog.get(c.conceptId))
        .filter((c): c is Concept => Boolean(c)),
    [activeVersion, catalog]
  );

  // Workstream B05: Sole extra conceptual content permitted on the live canvas —
  // either the born/accepted name, the revealed shared proposed name (never leaking peer
  // proposals before independent evaluation), or the user's own local working name.
  const activeLocalProposedName = activeVersion
    ? (localProposedNames[activeVersion.canonicalConceptKey] ?? null)
    : null;

  const canvasConceptName = useMemo<{
    name: string;
    status: "proposed" | "born";
  } | null>(() => {
    if (activeUniverse && sharedBuzzDetail) {
      if (sharedBuzzDetail.birth?.acceptedName) {
        return {
          name: sharedBuzzDetail.birth.acceptedName,
          status: "born",
        };
      }
      // Before independent evaluation: show ONLY caller's own active proposed name (never peer names)
      const visibleCandidates = sharedBuzzDetail.unlocked
        ? sharedBuzzDetail.proposedNames
        : sharedBuzzDetail.myProposedNames;
      const leadName = visibleCandidates.find(
        (n) =>
          (n.status === "accepted" || n.status === "proposed") &&
          n.moderationStatus === "visible"
      );
      if (leadName) {
        return {
          name: leadName.proposedName,
          status: "proposed",
        };
      }
      return null;
    }
    if (!activeUniverse && activeLocalProposedName?.name) {
      return {
        name: activeLocalProposedName.name,
        status: "proposed",
      };
    }
    return null;
  }, [activeUniverse, sharedBuzzDetail, activeLocalProposedName]);

  const isDanceMode = layoutMode === "dance";

  return (
    <div className="flex min-h-screen flex-col">
      {/* Skip-to-content accessibility link */}
      <a
        href="#observatory-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-amber-300 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950"
      >
        Skip to main content
      </a>

      <ObservatoryHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenUniverses={() => setUniversesOpen(true)}
        onOpenActivityCenter={() => setActivityOpen(true)}
        onInspectDiscoveryBlip={(ev) => {
          handleOpenActivityEvent(ev).catch(() => {});
        }}
        historyCount={nonDemoHistoryCount}
        evaluationCount={metrics.lifetimeEvaluationCount}
      />

      <main
        id="observatory-main"
        className={cn(
          "observatory-main mx-auto w-full flex-1 px-4 py-4 sm:px-6 sm:py-5",
          isDanceMode && activeTab === "encounter" ? "max-w-6xl" : "max-w-7xl"
        )}
      >
        <StudyCollectionHandoff />
        {storageWarning && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/12 px-4 py-3 text-xs text-amber-100"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>{storageWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className="rounded-lg border border-amber-300/45 bg-amber-300/15 px-3 py-1 font-semibold text-amber-100 hover:bg-amber-300/25"
            >
              Open History Export
            </button>
          </div>
        )}

        {activeTab === "encounter" && activeAmalgamation && activeVersion && (
          <div
            className="encounter-workspace space-y-4"
            onTouchStart={handleStageTouchStart}
            onTouchEnd={handleStageTouchEnd}
          >

            <div className={cn("grid gap-6", !isDanceMode && "lg:grid-cols-12")}>
              <div className={cn("encounter-primary min-w-0 space-y-3 sm:space-y-6", !isDanceMode && "lg:col-span-7")}>
                <div className="relative">
                  <OrbitalStage
                    layoutControls={
<div
                role="group"
                aria-label="Workspace layout mode"
                className="workspace-layout inline-flex rounded-xl border border-slate-400/16 bg-slate-950/70 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setLayoutMode("dance");
                    dispatchDrawer({ type: "close" });
                  }}
                  aria-pressed={isDanceMode}
                  title="Immersive contemplation mode — concepts center stage, tools in peripheral drawers (L)"
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    isDanceMode
                      ? "bg-amber-300/15 text-amber-100"
                      : "text-slate-400 hover:text-slate-200"
                  )}
                >
                  <Maximize2 className="h-3 w-3" />
                  <span><span className="hidden sm:inline">The </span>Dance</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLayoutMode("split");
                    dispatchDrawer({ type: "close" });
                  }}
                  aria-pressed={!isDanceMode}
                  title="Classic split workspace — keep panels visible beside the stage (L)"
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    !isDanceMode
                      ? "bg-amber-300/15 text-amber-100"
                      : "text-slate-400 hover:text-slate-200"
                  )}
                >
                  <Columns2 className="h-3 w-3" />
                  <span>Split</span>
                </button>
              </div>
                    }
                    returnControl={
returnStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleReturnToPreviousEncounter}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-300/12 px-3 py-1 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-300/20"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>
                      Return to{" "}
                      {returnStack[returnStack.length - 1]?.label ??
                        "previous encounter"}
                    </span>
                  </button>
                )
                    }
                    immersive={isDanceMode}
                    constituents={activeVersion.constituents}
                    catalog={catalog}
                    selectedConceptId={selectedConceptId}
                    investigatedIds={state.investigatedConceptIds}
                    onSelectConcept={(id) => handleSelectConcept(id, isDanceMode)}
                    onOpenAccretion={handleQuickAccretion}
                    onChooseAccretion={() => setAccretionOpen(true)}
                    versionLabel={activeVersion.label}
                    modeLabel={
                      activeAmalgamation.mode === "focus"
                        ? "Focus Mode"
                        : "Random Mode"
                    }
                    focusDisciplineLabel={focusMeta?.shortLabel}
                    accretionReason={activeVersion.accretionReason}
                    addedConceptId={activeVersion.addedConceptId}
                    canvasConceptName={canvasConceptName}
                    activityStrip={
                      activeActivitySummary ? (
                        <ActivityStrip
                          summary={activeActivitySummary}
                          sharedBuzz={sharedBuzz}
                          sharedUniverseName={activeUniverse?.name ?? null}
                          badgeProgress={badgeProgress}
                          onOpenInvestigation={
                            isDanceMode
                              ? () => dispatchDrawer({ type: "open_left" })
                              : undefined
                          }
                          onOpenEvaluation={
                            isDanceMode
                              ? () => dispatchDrawer({ type: "open_right" })
                              : undefined
                          }
                          onOpenPotentialConfirm={() =>
                            setPotentialConfirm({ open: true, source: "button" })
                          }
                          onOpenPassport={() => setActiveTab("passport")}
                          onOpenActivityCenter={() => setActivityOpen(true)}
                        />
                      ) : undefined
                    }
                  />

                  {/* The Dance keeps its stage-edge drawers and gestures. */}
                  {isDanceMode && (
                    <>
                      {/* Left Peripheral Drawer: Investigation, Moment of Conception & Lineage */}
                      <PeripheralDrawer
                        side="left"
                        open={openDrawer === "left"}
                        title="Investigation & Lineage"
                        subtitle="Definitions, conception notes, evidence, and version history"
                        handleLabel="Investigate"
                        handleBadge={
                          uninspectedCount > 0
                            ? `${uninspectedCount}`
                            : activeVersionConceptionNotes.length > 0
                              ? `${activeVersionConceptionNotes.length}`
                              : null
                        }
                        shortcutHint="[ or ←"
                        onToggle={() => dispatchDrawer({ type: "toggle_left" })}
                        onClose={() => dispatchDrawer({ type: "close" })}
                      >
                        <ConceptInspector
                          constituents={activeVersion.constituents}
                          catalog={catalog}
                          selectedConceptId={selectedConceptId}
                          investigatedIds={state.investigatedConceptIds}
                          onSelectConcept={(id) => handleSelectConcept(id, false)}
                        />

                        <ConceptionNotesPanel
                          version={activeVersion}
                          notes={activeVersionConceptionNotes}
                          draft={conceptionNoteDraft}
                          onDraftChange={setConceptionNoteDraft}
                          onSaveNote={handleSaveConceptionNote}
                        />

                        <EvidenceCollectionPanel
                          unlocked={evidenceUnlocked}
                          localEvidence={activeCanonicalEvidence}
                          sharedEvidence={sharedEvidence}
                          sharedUniverseName={activeUniverse?.name ?? null}
                          onAddEvidence={handleAddStandaloneEvidence}
                          onReportEvidence={handleReportEvidence}
                          onOpenEvaluation={() =>
                            dispatchDrawer({ type: "open_right" })
                          }
                        />

                        <LineageNavigator
                          versions={activeAmalgamationVersions}
                          activeVersionId={activeVersion.id}
                          evaluations={state.evaluations}
                          catalog={catalog}
                          onSelectVersion={(versionId) =>
                            selectEncounter(activeAmalgamation.id, versionId)
                          }
                          onOpenAccretion={() => {
                            dispatchDrawer({ type: "close" });
                            setAccretionOpen(true);
                          }}
                        />
                      </PeripheralDrawer>

                      {/* Right Peripheral Drawer: Independent Evaluation ("The Buzz") & Contributions */}
                      <PeripheralDrawer
                        side="right"
                        open={openDrawer === "right"}
                        title="Evaluation & Contributions"
                        subtitle="Independent judgment, concise justification, and accretion"
                        handleLabel="Evaluate"
                        handleBadge={
                          activeVersionEvaluations.length > 0
                            ? activeVersionEvaluations.length
                            : null
                        }
                        shortcutHint="] or →"
                        onToggle={() => dispatchDrawer({ type: "toggle_right" })}
                        onClose={() => dispatchDrawer({ type: "close" })}
                      >
                        <EvaluationDeck
                          version={activeVersion}
                          evaluations={activeVersionEvaluations}
                          latestEvaluation={activeLatestEvaluation}
                          activitySummary={activeActivitySummary}
                          sharedBuzz={sharedBuzz}
                          sharedUniverseName={activeUniverse?.name ?? null}
                          uninspectedCount={uninspectedCount}
                          onSubmitEvaluation={handleSubmitEvaluation}
                          onOpenAccretion={() => {
                            dispatchDrawer({ type: "close" });
                            setAccretionOpen(true);
                          }}
                          onOpenConceptionNotes={() =>
                            dispatchDrawer({ type: "open_left" })
                          }
                        />

                        <BuzzBirthPanel
                          version={activeVersion}
                          localProposedName={activeLocalProposedName}
                          onSaveLocalProposedName={(name, rationale) =>
                            setLocalProposedName(
                              activeVersion.canonicalConceptKey,
                              name,
                              rationale
                            )
                          }
                          onClearLocalProposedName={() =>
                            clearLocalProposedName(activeVersion.canonicalConceptKey)
                          }
                        />
                      </PeripheralDrawer>
                    </>
                  )}
                </div>

                {/* One mounted Compass directly below the stage in both layouts. */}
                <div data-no-swipe="true">
                  <ExplorationCompassBar
                    allConcepts={allConcepts}
                    currentConcepts={currentConcepts}
                    leftTarget={leftTarget}
                    rightTarget={rightTarget}
                    branchTargetOptions={branchTargetOptions}
                    branchConceptResolver={branchConceptResolver}
                    onChangeLeftTarget={setLeftTarget}
                    onChangeRightTarget={setRightTarget}
                    onToggleLeftLock={toggleLeftLock}
                    onToggleRightLock={toggleRightLock}
                    onResetTargets={resetTargets}
                    onCompassAction={handleCompassAction}
                    accretionNotice={accretionNotice?.versionId === activeVersion.id ? accretionNotice.message : null}
                    onClearAccretionNotice={() => setAccretionNotice(null)}
                    compassNotice={compassNotice}
                    onClearNotice={clearCompassNotice}
                    onOpenAccrete={() => setAccretionOpen(true)}
                  />
                </div>

                {/* Split's long panels follow the controls, never precede them on phones. */}
                {!isDanceMode && (
                  <div className="space-y-6">
                    <EvaluationDeck
                      version={activeVersion}
                      evaluations={activeVersionEvaluations}
                      latestEvaluation={activeLatestEvaluation}
                      activitySummary={activeActivitySummary}
                      sharedBuzz={sharedBuzz}
                      sharedUniverseName={activeUniverse?.name ?? null}
                      uninspectedCount={uninspectedCount}
                      onSubmitEvaluation={handleSubmitEvaluation}
                      onOpenAccretion={() => setAccretionOpen(true)}
                    />

                    <BuzzBirthPanel
                      version={activeVersion}
                      localProposedName={activeLocalProposedName}
                      onSaveLocalProposedName={(name, rationale) =>
                        setLocalProposedName(
                          activeVersion.canonicalConceptKey,
                          name,
                          rationale
                        )
                      }
                      onClearLocalProposedName={() =>
                        clearLocalProposedName(activeVersion.canonicalConceptKey)
                      }
                    />
                  </div>
                )}
              </div>

              {!isDanceMode && (
                <div className="space-y-6 lg:col-span-5">
                  <ConceptInspector
                    constituents={activeVersion.constituents}
                    catalog={catalog}
                    selectedConceptId={selectedConceptId}
                    investigatedIds={state.investigatedConceptIds}
                    onSelectConcept={(id) => handleSelectConcept(id, false)}
                  />

                  <ConceptionNotesPanel
                    version={activeVersion}
                    notes={activeVersionConceptionNotes}
                    draft={conceptionNoteDraft}
                    onDraftChange={setConceptionNoteDraft}
                    onSaveNote={handleSaveConceptionNote}
                  />

                  <EvidenceCollectionPanel
                    unlocked={evidenceUnlocked}
                    localEvidence={activeCanonicalEvidence}
                    sharedEvidence={sharedEvidence}
                    sharedUniverseName={activeUniverse?.name ?? null}
                    onAddEvidence={handleAddStandaloneEvidence}
                    onReportEvidence={handleReportEvidence}
                  />

                  <LineageNavigator
                    versions={activeAmalgamationVersions}
                    activeVersionId={activeVersion.id}
                    evaluations={state.evaluations}
                    catalog={catalog}
                    onSelectVersion={(versionId) =>
                      selectEncounter(activeAmalgamation.id, versionId)
                    }
                    onOpenAccretion={() => setAccretionOpen(true)}
                  />

                  <aside className="rounded-2xl border border-slate-400/12 bg-slate-950/50 p-4 text-xs leading-relaxed text-slate-400">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-300">
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      <span>Milestone 1.2: The Buzz and the Birth</span>
                    </div>
                    <p className="mt-1.5 italic text-slate-300">
                      &ldquo;The technology should recede when the human being is
                      thinking. The concepts should dance.&rdquo;
                    </p>
                  </aside>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "history" && (
          <HistoryView onRevisitEncounter={handleRevisit} />
        )}

        {activeTab === "passport" && (
          <PassportView
            onFocusDiscipline={(d) => handleFocusFromSubView(d)}
            onTargetBranchAndExplore={handleTargetBranchAndExplore}
          />
        )}

        {activeTab === "bank" && (
          <ConceptBankView
            onFocusDiscipline={(d) => handleFocusFromSubView(d)}
            onTargetBranchAndExplore={handleTargetBranchAndExplore}
          />
        )}

        {activeTab === "demo" && (
          <SailboatDemoView
            onBeginOwnEncounter={() => setActiveTab("encounter")}
          />
        )}
      </main>

      <footer className="mt-8 border-t border-slate-400/12 bg-slate-950/60 py-4 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <p className="font-display text-sm text-slate-300">
            Embrace the random. Investigate the relationship. Preserve the
            journey.
          </p>
          <p className="font-mono-meta text-[11px] text-slate-500">
            Amalgamator M1.3 · The Seed Engine ·{" "}
            {activeUniverse
              ? `Shared Universe: ${activeUniverse.name}`
              : "Local Browser Universe"}
          </p>
        </div>
      </footer>

      {/* Accretion Modal (D09) */}
      {activeVersion && (
        <AccretionModal
          open={accretionOpen}
          onClose={() => setAccretionOpen(false)}
          activeVersion={activeVersion}
          customConcepts={state.customConcepts}
          eligibleLibraryConcepts={accretionLibrary.pool}
          librarySourceLabel={accretionLibrary.label}
          libraryEmptyReason={accretionLibrary.emptyReason}
          onAccreteExisting={commitExistingAccretion}
          onAccreteCustom={(input) => {
            const result = accreteCustomConcept(input);
            if (result) {
              setSelectedConceptId(result.concept.id);
              toast.success(
                `Introduced "${result.concept.name}" and branched ${result.version.label}.`
              );
            }
          }}
        />
      )}

      {/* Keyboard Shortcuts Reference Modal */}
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Milestone 1.1 (E04): Lightweight Swipe-Up Potential Confirmation Modal */}
      <PotentialQuickConfirmModal
        open={potentialConfirm.open}
        concepts={currentConcepts}
        isPioneerEligible={
          activeUniverse && sharedBuzz
            ? !sharedBuzz.hasVerifiedPioneer
            : (activeActivitySummary?.isPioneerEligibleLocal ?? true)
        }
        triggerSource={potentialConfirm.source}
        onClose={() =>
          setPotentialConfirm((prev) => ({ ...prev, open: false }))
        }
        onConfirmPotential={({ rationale, isExplicitPioneerProposal }) => {
          handleSubmitEvaluation({
            classification: "potentially_novel_meaningful",
            rationale,
            isExplicitPioneerProposal,
          });
          setPotentialConfirm((prev) => ({ ...prev, open: false }));
        }}
        onOpenFullBuzz={() => {
          setPotentialConfirm((prev) => ({ ...prev, open: false }));
          dispatchDrawer({ type: "open_right" });
        }}
      />

      {/* Milestone 1 Modals: Auth, Independent Universes, Buzz Activity Center, Local History Migration */}
      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onOpenUniverses={() => setUniversesOpen(true)}
      />

      <UniverseModal
        open={universesOpen}
        onClose={() => setUniversesOpen(false)}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenMigration={() => setMigrationOpen(true)}
      />

      <ActivityCenterModal
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        catalog={catalog}
        onOpenActivityEvent={(ev) => {
          handleOpenActivityEvent(ev).catch(() => {});
        }}
        onEncounterConcepts={(conceptIds) => {
          captureCurrentEncounterForReturn();
          const ver = startEncounterFromConceptIds(conceptIds);
          if (ver) {
            setSelectedConceptId(ver.constituents[0]?.conceptId ?? null);
            setActiveTab("encounter");
            dispatchDrawer({ type: "close" });
            toast.success("Opened shared configuration on the Living Canvas.");
          }
        }}
      />

      <LocalMigrationModal
        open={migrationOpen}
        onClose={() => setMigrationOpen(false)}
      />
    </div>
  );
}
