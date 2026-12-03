import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Compass,
  Plus,
  Sailboat,
  Shuffle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AccretionModal } from "@/components/AccretionModal";
import { ConceptBankView } from "@/components/ConceptBankView";
import { ConceptInspector } from "@/components/ConceptInspector";
import { EvaluationDeck } from "@/components/EvaluationDeck";
import { HistoryView } from "@/components/HistoryView";
import { KeyboardShortcutsModal } from "@/components/KeyboardShortcutsModal";
import { LineageNavigator } from "@/components/LineageNavigator";
import {
  ObservatoryHeader,
  type ObservatoryTab,
} from "@/components/ObservatoryHeader";
import { OrbitalStage } from "@/components/OrbitalStage";
import { PassportView } from "@/components/PassportView";
import { SailboatDemoView } from "@/components/SailboatDemoView";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import {
  getDisciplineMeta,
  SEED_DISCIPLINES,
} from "@/modules/concept-banks";
import type { DisciplineId } from "@/modules/types";

export default function Home() {
  const {
    state,
    catalog,
    activeAmalgamation,
    activeVersion,
    activeAmalgamationVersions,
    activeVersionEvaluations,
    activeLatestEvaluation,
    metrics,
    storageWarning,
    startRandomEncounter,
    startFocusEncounter,
    inspectConcept,
    submitEvaluation,
    accreteExistingConcept,
    accreteCustomConcept,
    selectEncounter,
  } = useAmalgamator();

  const [activeTab, setActiveTab] = useState<ObservatoryTab>("encounter");
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(
    null
  );
  const [focusDiscipline, setFocusDiscipline] = useState<DisciplineId>(
    SEED_DISCIPLINES[0]?.id ?? "physics-astronomy"
  );
  const [preferCrossDisciplinary, setPreferCrossDisciplinary] = useState(true);
  const [accretionOpen, setAccretionOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Keep selected concept aligned when activeVersion changes
  useEffect(() => {
    if (!activeVersion) return;
    const ids = activeVersion.constituents.map((c) => c.conceptId);
    if (!selectedConceptId || !ids.includes(selectedConceptId)) {
      // Focus the newly added concept on a branch, or the first concept on v1
      const target = activeVersion.addedConceptId ?? ids[0] ?? null;
      setSelectedConceptId(target);
    }
  }, [activeVersion, selectedConceptId]);

  const handleSelectConcept = (conceptId: string) => {
    setSelectedConceptId(conceptId);
    inspectConcept(conceptId);
  };

  const handleNewRandom = () => {
    const version = startRandomEncounter();
    setSelectedConceptId(version.constituents[0]?.conceptId ?? null);
    setActiveTab("encounter");
    toast.success("New random encounter initiated.");
  };

  const handleNewFocus = (disciplineOverride?: DisciplineId) => {
    const chosen = disciplineOverride ?? focusDiscipline;
    setFocusDiscipline(chosen);
    const version = startFocusEncounter(chosen, preferCrossDisciplinary);
    setSelectedConceptId(version.constituents[0]?.conceptId ?? null);
    setActiveTab("encounter");
    toast.success(
      `Focus encounter anchored in ${getDisciplineMeta(chosen).label}.`
    );
  };

  const handleRevisit = (amalgamationId: string, versionId?: string) => {
    selectEncounter(amalgamationId, versionId);
    setActiveTab("encounter");
  };

  // Keyboard shortcuts (paused while typing inside form fields or while dialogs are open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (accretionOpen || shortcutsOpen) {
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

  const focusMeta = activeAmalgamation?.focusDiscipline
    ? getDisciplineMeta(activeAmalgamation.focusDiscipline)
    : undefined;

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
        historyCount={nonDemoHistoryCount}
        evaluationCount={metrics.lifetimeEvaluationCount}
      />

      <main
        id="observatory-main"
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6"
      >
        {storageWarning && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/12 px-4 py-3 text-xs text-amber-100"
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
          <div className="space-y-6">
            {/* Encounter Mode Command Bar */}
            <section
              aria-label="Encounter mode controls"
              className="celestial-panel rounded-2xl p-4 sm:px-5 sm:py-4"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                {/* Random Mode Action */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleNewRandom}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#e5b567] px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_0_24px_-6px_rgba(229,181,103,0.65)] transition-colors hover:bg-[#eec57d]"
                  >
                    <Shuffle className="h-4 w-4" />
                    <span>New Random Encounter</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAccretionOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/14 px-3.5 py-2.5 text-sm font-medium text-violet-100 transition-colors hover:border-violet-300/65 hover:bg-violet-500/24"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Introduce a Concept</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("demo")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-slate-900/75 px-3 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-200"
                  >
                    <Sailboat className="h-3.5 w-3.5 text-amber-300" />
                    <span>Sailboat Demo</span>
                  </button>
                </div>

                {/* Focus Mode Anchor Selector */}
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-400/16 bg-slate-950/60 p-2">
                  <div className="flex items-center gap-1.5 pl-1 text-xs font-medium text-sky-200">
                    <Compass className="h-3.5 w-3.5 text-sky-300" />
                    <span>Focus Mode</span>
                  </div>
                  <select
                    value={focusDiscipline}
                    onChange={(e) =>
                      setFocusDiscipline(e.target.value as DisciplineId)
                    }
                    aria-label="Select discipline for Focus Mode"
                    className="rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  >
                    {SEED_DISCIPLINES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                  <label className="flex cursor-pointer items-center gap-1.5 px-1 text-[11px] text-slate-400">
                    <input
                      type="checkbox"
                      checked={preferCrossDisciplinary}
                      onChange={(e) =>
                        setPreferCrossDisciplinary(e.target.checked)
                      }
                      className="h-3.5 w-3.5 accent-sky-400"
                    />
                    <span>Cross-discipline pair</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleNewFocus()}
                    className="rounded-lg border border-sky-400/40 bg-sky-400/15 px-3 py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-400/25"
                  >
                    Launch Focus
                  </button>
                </div>
              </div>
            </section>

            {/* Primary Asymmetric Observatory Workspace */}
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left 7 Columns: Orbital Stage + Independent Evaluation */}
              <div className="space-y-6 lg:col-span-7">
                <OrbitalStage
                  constituents={activeVersion.constituents}
                  catalog={catalog}
                  selectedConceptId={selectedConceptId}
                  investigatedIds={state.investigatedConceptIds}
                  onSelectConcept={handleSelectConcept}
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
                />

                <EvaluationDeck
                  version={activeVersion}
                  evaluations={activeVersionEvaluations}
                  latestEvaluation={activeLatestEvaluation}
                  uninspectedCount={uninspectedCount}
                  onSubmitEvaluation={(input) => {
                    const created = submitEvaluation(input);
                    if (created) {
                      toast.success(
                        created.isPositionChange
                          ? `Position change recorded on ${activeVersion.label}.`
                          : `Evaluation preserved for ${activeVersion.label}.`
                      );
                    }
                  }}
                  onOpenAccretion={() => setAccretionOpen(true)}
                />
              </div>

              {/* Right 5 Columns: Concept Investigation + Lineage Tree */}
              <div className="space-y-6 lg:col-span-5">
                <ConceptInspector
                  constituents={activeVersion.constituents}
                  catalog={catalog}
                  selectedConceptId={selectedConceptId}
                  investigatedIds={state.investigatedConceptIds}
                  onSelectConcept={handleSelectConcept}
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

                {/* Quiet Philosophical Anchor */}
                <aside className="rounded-2xl border border-slate-400/12 bg-slate-950/50 p-4 text-xs leading-relaxed text-slate-400">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-300">
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    <span>Milestone 0: The First Encounter</span>
                  </div>
                  <p className="mt-1.5 italic text-slate-300">
                    &ldquo;Can we teach the conditions of discovery without
                    prescribing what must be discovered?&rdquo;
                  </p>
                  <p className="mt-1.5 text-slate-400">
                    Everything in this prototype stays local in your browser.
                    Community voting, badges, and crystallization review belong
                    to subsequent milestones.
                  </p>
                </aside>
              </div>
            </div>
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

      <footer className="mt-10 border-t border-slate-400/12 bg-slate-950/60 py-5 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <p className="font-display text-sm text-slate-300">
            Embrace the random. Investigate the relationship. Preserve the
            journey.
          </p>
          <p className="font-mono-meta text-[11px] text-slate-500">
            Amalgamator M0 · Local Browser Universe · 100 Seed Concepts
          </p>
        </div>
      </footer>

      {/* Accretion Modal */}
      {activeVersion && (
        <AccretionModal
          open={accretionOpen}
          onClose={() => setAccretionOpen(false)}
          activeVersion={activeVersion}
          customConcepts={state.customConcepts}
          onAccreteExisting={(input) => {
            const branched = accreteExistingConcept(input);
            if (branched) {
              setSelectedConceptId(input.conceptId);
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
    </div>
  );
}
