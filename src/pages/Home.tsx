import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  Columns2,
  Compass,
  Maximize2,
  Shuffle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AccretionModal } from "@/components/AccretionModal";
import { ActivityStrip } from "@/components/ActivityStrip";
import { ActivityCenterModal } from "@/components/ActivityCenterModal";
import { AuthModal } from "@/components/AuthModal";
import { ConceptBankView } from "@/components/ConceptBankView";
import { ConceptInspector } from "@/components/ConceptInspector";
import { ConceptionNotesPanel } from "@/components/ConceptionNotesPanel";
import { EvaluationDeck } from "@/components/EvaluationDeck";
import { EvidenceCollectionPanel } from "@/components/EvidenceCollectionPanel";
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
import { SailboatDemoView } from "@/components/SailboatDemoView";
import { UniverseModal } from "@/components/UniverseModal";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import {
  getDisciplineMeta,
  SEED_DISCIPLINES,
} from "@/modules/concept-banks";
import {
  classifyHorizontalSwipe,
  reduceDrawerState,
} from "@/modules/dance/drawers";
import { canRevealCollectiveEvidence } from "@/modules/evidence";
import type {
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
    activeAmalgamation,
    activeVersion,
    activeAmalgamationVersions,
    activeVersionEvaluations,
    activeVersionConceptionNotes,
    activeCanonicalEvidence,
    activeLatestEvaluation,
    activeActivitySummary,
    metrics,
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
    selectEncounter,
  } = useAmalgamator();

  const {
    activeUniverse,
    pendingInviteToken,
    sharedBuzz,
    sharedEvidence,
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
  const [focusDiscipline, setFocusDiscipline] = useState<DisciplineId>(
    SEED_DISCIPLINES[0]?.id ?? "physics-astronomy"
  );
  const [preferCrossDisciplinary, setPreferCrossDisciplinary] = useState(true);
  const [conceptionNoteDraft, setConceptionNoteDraft] = useState("");
  const [accretionOpen, setAccretionOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [universesOpen, setUniversesOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [migrationOpen, setMigrationOpen] = useState(false);

  // Touch/swipe tracking for peripheral drawers (D04)
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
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
    setConceptionNoteDraft("");
  }, [activeVersion?.id]);

  // Automatically open Universe modal when arriving via an ?invite=<token> link
  useEffect(() => {
    if (pendingInviteToken) {
      setUniversesOpen(true);
    }
  }, [pendingInviteToken]);

  // Sync active encounter & refresh genuine shared Buzz when inside a shared universe
  useEffect(() => {
    if (!activeUniverse || !activeVersion || !activeAmalgamation) return;
    if (activeAmalgamation.isDemo) return;
    const conceptIds = activeVersion.constituents.map((c) => c.conceptId);
    syncEncounterToActiveUniverse({
      conceptIds,
      mode: activeAmalgamation.mode,
      focusDisciplineId: activeAmalgamation.focusDiscipline ?? null,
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
    const version = startRandomEncounter();
    setSelectedConceptId(version.constituents[0]?.conceptId ?? null);
    setActiveTab("encounter");
    dispatchDrawer({ type: "close" });
    toast.success("New random encounter initiated.");
  };

  const handleNewFocus = (disciplineOverride?: DisciplineId) => {
    const chosen = disciplineOverride ?? focusDiscipline;
    setFocusDiscipline(chosen);
    const version = startFocusEncounter(chosen, preferCrossDisciplinary);
    setSelectedConceptId(version.constituents[0]?.conceptId ?? null);
    setActiveTab("encounter");
    dispatchDrawer({ type: "close" });
    toast.success(
      `Focus encounter anchored in ${getDisciplineMeta(chosen).label}.`
    );
  };

  const handleRevisit = (amalgamationId: string, versionId?: string) => {
    selectEncounter(amalgamationId, versionId);
    setActiveTab("encounter");
    dispatchDrawer({ type: "close" });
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
  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (layoutMode !== "dance" || e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      inControl: isInteractiveTarget(e.target),
    };
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (layoutMode !== "dance" || !touchStartRef.current) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!touch) return;

    const direction = classifyHorizontalSwipe({
      startX: start.x,
      startY: start.y,
      endX: touch.clientX,
      endY: touch.clientY,
      elapsedMs: Date.now() - start.time,
      viewportWidth: typeof window !== "undefined" ? window.innerWidth : 1024,
      startedInInteractiveControl: start.inControl,
    });

    if (direction === "right") {
      dispatchDrawer({ type: "swipe_right" });
    } else if (direction === "left") {
      dispatchDrawer({ type: "swipe_left" });
    }
  };

  // Keyboard navigation & drawer shortcuts (paused inside inputs or open modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        accretionOpen ||
        shortcutsOpen ||
        authOpen ||
        universesOpen ||
        activityOpen ||
        migrationOpen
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
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        handleNewRandom();
      } else if ((e.key === "i" || e.key === "I") && activeTab === "encounter") {
        e.preventDefault();
        setAccretionOpen(true);
      } else if ((e.key === "l" || e.key === "L") && activeTab === "encounter") {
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
        historyCount={nonDemoHistoryCount}
        evaluationCount={metrics.lifetimeEvaluationCount}
      />

      <main
        id="observatory-main"
        className={cn(
          "mx-auto w-full flex-1 px-4 py-4 sm:px-6 sm:py-5",
          isDanceMode && activeTab === "encounter" ? "max-w-6xl" : "max-w-7xl"
        )}
      >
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
            className="space-y-4"
            onTouchStart={handleStageTouchStart}
            onTouchEnd={handleStageTouchEnd}
          >
            {/* Rapid Mode Switching & Layout Bar (D01, D09, D10) */}
            <section
              aria-label="Encounter mode controls"
              className="celestial-panel rounded-2xl px-3.5 py-2.5 sm:px-4"
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                {/* Left: Primary Random encounter trigger */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleNewRandom}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#e5b567] px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-[0_0_24px_-6px_rgba(229,181,103,0.65)] transition-colors hover:bg-[#eec57d] sm:text-sm"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    <span>Random</span>
                  </button>
                </div>

                {/* Right: Rapid Focus Mode + Contemplation/Split Layout Selector */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-400/16 bg-slate-950/60 px-2 py-1.5">
                    <div className="flex items-center gap-1 pl-0.5 text-xs font-medium text-sky-200">
                      <Compass className="h-3.5 w-3.5 text-sky-300" />
                      <span className="hidden sm:inline">Focus</span>
                    </div>
                    <select
                      value={focusDiscipline}
                      onChange={(e) =>
                        setFocusDiscipline(e.target.value as DisciplineId)
                      }
                      aria-label="Select discipline for Focus Mode"
                      className="max-w-[165px] rounded-lg border border-slate-400/20 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                    >
                      {SEED_DISCIPLINES.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                    <label
                      className="flex cursor-pointer items-center gap-1 px-1 text-[11px] text-slate-400"
                      title="Pair anchored discipline concept with a concept from another discipline"
                    >
                      <input
                        type="checkbox"
                        checked={preferCrossDisciplinary}
                        onChange={(e) =>
                          setPreferCrossDisciplinary(e.target.checked)
                        }
                        className="h-3.5 w-3.5 accent-sky-400"
                      />
                      <span className="hidden xl:inline">Cross-discipline</span>
                      <span className="xl:hidden">Cross</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleNewFocus()}
                      className="rounded-lg border border-sky-400/40 bg-sky-400/15 px-2.5 py-1 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-400/25"
                    >
                      Go
                    </button>
                  </div>

                  {/* Selectable Layout Toggle: The Dance (Immersive) vs Classic Split View */}
                  <div
                    role="group"
                    aria-label="Workspace layout mode"
                    className="inline-flex rounded-xl border border-slate-400/20 bg-slate-950/75 p-0.5"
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
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                        isDanceMode
                          ? "bg-amber-300/15 text-amber-100"
                          : "text-slate-400 hover:text-slate-200"
                      )}
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>The Dance</span>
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
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                        !isDanceMode
                          ? "bg-amber-300/15 text-amber-100"
                          : "text-slate-400 hover:text-slate-200"
                      )}
                    >
                      <Columns2 className="h-3 w-3" />
                      <span>Split</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* LAYOUT A: Immersive Contemplation Mode ("The Dance") — D01-D09 */}
            {isDanceMode ? (
              <div className="relative">
                <OrbitalStage
                  immersive
                  constituents={activeVersion.constituents}
                  catalog={catalog}
                  selectedConceptId={selectedConceptId}
                  investigatedIds={state.investigatedConceptIds}
                  onSelectConcept={(id) => handleSelectConcept(id, true)}
                  onOpenAccretion={() => setAccretionOpen(true)}
                  versionLabel={activeVersion.label}
                  modeLabel={
                    activeAmalgamation.mode === "focus"
                      ? "Focus Mode"
                      : "Random Mode"
                  }
                  focusDisciplineLabel={focusMeta?.shortLabel}
                  accretionReason={activeVersion.accretionReason}
                  addedConceptId={activeVersion.addedConceptId}
                  activityStrip={
                    activeActivitySummary ? (
                      <ActivityStrip
                        summary={activeActivitySummary}
                        sharedBuzz={sharedBuzz}
                        sharedUniverseName={activeUniverse?.name ?? null}
                        onOpenInvestigation={() =>
                          dispatchDrawer({ type: "open_left" })
                        }
                        onOpenEvaluation={() =>
                          dispatchDrawer({ type: "open_right" })
                        }
                        onOpenActivityCenter={() => setActivityOpen(true)}
                      />
                    ) : undefined
                  }
                />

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
                </PeripheralDrawer>
              </div>
            ) : (
              /* LAYOUT B: Classic Split Workspace (Preserved Milestone 0 Option) */
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="space-y-6 lg:col-span-7">
                  <OrbitalStage
                    constituents={activeVersion.constituents}
                    catalog={catalog}
                    selectedConceptId={selectedConceptId}
                    investigatedIds={state.investigatedConceptIds}
                    onSelectConcept={(id) => handleSelectConcept(id, false)}
                    onOpenAccretion={() => setAccretionOpen(true)}
                    versionLabel={activeVersion.label}
                    modeLabel={
                      activeAmalgamation.mode === "focus"
                        ? "Focus Mode"
                        : "Random Mode"
                    }
                    focusDisciplineLabel={focusMeta?.shortLabel}
                    accretionReason={activeVersion.accretionReason}
                    addedConceptId={activeVersion.addedConceptId}
                    activityStrip={
                      activeActivitySummary ? (
                        <ActivityStrip
                          summary={activeActivitySummary}
                          sharedBuzz={sharedBuzz}
                          sharedUniverseName={activeUniverse?.name ?? null}
                          onOpenActivityCenter={() => setActivityOpen(true)}
                        />
                      ) : undefined
                    }
                  />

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
                </div>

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
                      <span>Milestone 1: First Contact</span>
                    </div>
                    <p className="mt-1.5 italic text-slate-300">
                      &ldquo;The technology should recede when the human being is
                      thinking. The concepts should dance.&rdquo;
                    </p>
                  </aside>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <HistoryView onRevisitEncounter={handleRevisit} />
        )}

        {activeTab === "passport" && (
          <PassportView onFocusDiscipline={(d) => handleNewFocus(d)} />
        )}

        {activeTab === "bank" && (
          <ConceptBankView onFocusDiscipline={(d) => handleNewFocus(d)} />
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
            Amalgamator M1 · First Contact ·{" "}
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
          onAccreteExisting={(input) => {
            const parentConceptIds = activeVersion.constituents.map(
              (c) => c.conceptId
            );
            const branched = accreteExistingConcept(input);
            if (branched) {
              setSelectedConceptId(input.conceptId);
              if (activeUniverse) {
                syncBranchToActiveUniverse({
                  parentConceptIds,
                  addedConceptId: input.conceptId,
                  role: input.role,
                  accretionReason: input.rationale,
                }).catch((err) => {
                  toast.error(
                    err instanceof Error
                      ? err.message
                      : "Branched locally, but could not sync lineage to shared universe."
                  );
                });
              }
              toast.success(
                `Branched ${branched.label}. Parent configuration and its evaluations remain intact.`
              );
            }
          }}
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
        onEncounterConcepts={(conceptIds) => {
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
