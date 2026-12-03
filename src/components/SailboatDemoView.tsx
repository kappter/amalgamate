import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  GitBranch,
  Info,
  Orbit,
  Sailboat,
  Sparkles,
} from "lucide-react";
import { ConceptInspector } from "@/components/ConceptInspector";
import { OrbitalStage } from "@/components/OrbitalStage";
import {
  SAILBOAT_CONCEPT_LIST,
  SAILBOAT_DEMO_DISCLAIMER,
  SAILBOAT_DEMO_STEPS,
} from "@/modules/demo/sailboat";
import type { Concept, Constituent } from "@/modules/types";
import { cn } from "@/lib/utils";

interface SailboatDemoViewProps {
  onBeginOwnEncounter: () => void;
}

export function SailboatDemoView({
  onBeginOwnEncounter,
}: SailboatDemoViewProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const currentStep = SAILBOAT_DEMO_STEPS[stepIndex];
  const [selectedConceptId, setSelectedConceptId] = useState<string>(
    SAILBOAT_DEMO_STEPS[0].constituents[0].concept.id
  );
  const [inspectedDemoIds, setInspectedDemoIds] = useState<string[]>([
    SAILBOAT_DEMO_STEPS[0].constituents[0].concept.id,
  ]);

  const demoCatalog = useMemo(() => {
    const map = new Map<string, Concept>();
    for (const c of SAILBOAT_CONCEPT_LIST) {
      map.set(c.id, c);
    }
    return map;
  }, []);

  const stageConstituents: Constituent[] = useMemo(
    () =>
      currentStep.constituents.map((item) => ({
        conceptId: item.concept.id,
        role: item.role,
        rationale: item.rationale,
        addedAt: "2026-12-02T00:00:00.000Z",
      })),
    [currentStep]
  );

  const handleSelectConcept = (conceptId: string) => {
    setSelectedConceptId(conceptId);
    setInspectedDemoIds((prev) =>
      prev.includes(conceptId) ? prev : [...prev, conceptId]
    );
  };

  const goToStep = (nextIndex: number) => {
    const bounded = Math.max(
      0,
      Math.min(SAILBOAT_DEMO_STEPS.length - 1, nextIndex)
    );
    setStepIndex(bounded);
    const nextStep = SAILBOAT_DEMO_STEPS[bounded];
    // Focus newly introduced concept automatically when stepping forward
    const focusConcept =
      nextStep.constituents[nextStep.constituents.length - 1]?.concept.id ??
      nextStep.constituents[0].concept.id;
    setSelectedConceptId(focusConcept);
    setInspectedDemoIds((prev) =>
      prev.includes(focusConcept) ? prev : [...prev, focusConcept]
    );
  };

  const addedConceptId =
    stepIndex === 2
      ? "concept_demo_wind"
      : stepIndex === 3
        ? "concept_demo_steering"
        : undefined;

  return (
    <div className="space-y-6">
      {/* Guided Banner */}
      <section className="celestial-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2">
              <Sailboat className="h-5 w-5 text-amber-300" />
              <span className="font-mono-meta text-xs font-semibold tracking-wider text-amber-200 uppercase">
                Guided Conceptual Demonstration
              </span>
            </div>
            <h1 className="font-display mt-2 text-2xl font-medium text-slate-50 sm:text-3xl">
              The Sailboat: How an Enabling Concept Transforms an Encounter
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Walk through how <strong className="text-slate-100">Sail</strong>,{" "}
              <strong className="text-slate-100">Boat</strong>, and{" "}
              <strong className="text-slate-100">Wind</strong> demonstrate
              conceptual independence, accretion, and preserved lineage without
              ever overwriting earlier judgments.
            </p>
          </div>

          <button
            type="button"
            onClick={onBeginOwnEncounter}
            className="inline-flex items-center gap-2 rounded-xl bg-[#e5b567] px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-[#eec57d]"
          >
            <Orbit className="h-4 w-4" />
            <span>Start Your Own Encounter</span>
          </button>
        </div>

        {/* Explicit Historical Disclaimer */}
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-sky-400/25 bg-sky-400/8 px-3.5 py-2.5 text-xs text-sky-100">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
          <span>{SAILBOAT_DEMO_DISCLAIMER}</span>
        </div>

        {/* Interactive Stepper */}
        <ol className="mt-5 grid gap-2 sm:grid-cols-4">
          {SAILBOAT_DEMO_STEPS.map((step, idx) => {
            const active = idx === stepIndex;
            const visited = idx < stepIndex;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => goToStep(idx)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex h-full w-full flex-col rounded-xl border p-3 text-left transition-colors",
                    active
                      ? "border-amber-300/65 bg-amber-300/12"
                      : visited
                        ? "border-violet-400/30 bg-violet-500/8 hover:border-violet-300/50"
                        : "border-slate-400/15 bg-slate-950/55 hover:border-slate-300/30"
                  )}
                >
                  <span className="font-mono-meta text-[11px] font-semibold text-amber-200">
                    Step {step.stepNumber} of {SAILBOAT_DEMO_STEPS.length}
                  </span>
                  <span className="mt-1 text-xs font-semibold text-slate-100">
                    {step.title.replace(/^[^:]+:\s*/, "")}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Main Step Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <OrbitalStage
            constituents={stageConstituents}
            catalog={demoCatalog}
            selectedConceptId={selectedConceptId}
            investigatedIds={inspectedDemoIds}
            onSelectConcept={handleSelectConcept}
            versionLabel={currentStep.versionLabel}
            modeLabel="Guided Demonstration"
            addedConceptId={addedConceptId}
            accretionReason={
              stepIndex === 2
                ? "Wind supplies the external kinetic energy that makes the relationship between Sail and Boat functional."
                : stepIndex === 3
                  ? "Mast (Structural support), Rigging & Rope (Connector), and Steering (Regulator) illustrate multi-role accretion in a versioned hypergraph."
                  : undefined
            }
            readOnlyDemo
          />

          {/* Step Narrative Card */}
          <div className="celestial-panel rounded-2xl p-5">
            <h2 className="font-display text-xl font-medium text-slate-50">
              {currentStep.title}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-amber-200">
              {currentStep.subtitle}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              {currentStep.narrative}
            </p>

            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-violet-400/25 bg-violet-500/10 p-3.5 text-xs leading-relaxed text-violet-100">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
              <span>{currentStep.principleHighlight}</span>
            </div>

            {/* Step Controls */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-400/12 pt-4">
              <button
                type="button"
                onClick={() => goToStep(stepIndex - 1)}
                disabled={stepIndex === 0}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors",
                  stepIndex === 0
                    ? "cursor-not-allowed border-slate-400/10 text-slate-600"
                    : "border-slate-400/25 text-slate-200 hover:bg-slate-800"
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Previous step
              </button>

              {stepIndex < SAILBOAT_DEMO_STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goToStep(stepIndex + 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-violet-300"
                >
                  <span>
                    {stepIndex === 1
                      ? "Introduce Wind (Branch to v2)"
                      : "Next step"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onBeginOwnEncounter}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#e5b567] px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-[#eec57d]"
                >
                  <Orbit className="h-3.5 w-3.5" />
                  <span>Enter the Observatory</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Concept Inspector + Lineage Comparison */}
        <div className="space-y-4 lg:col-span-5">
          <ConceptInspector
            constituents={stageConstituents}
            catalog={demoCatalog}
            selectedConceptId={selectedConceptId}
            investigatedIds={inspectedDemoIds}
            onSelectConcept={handleSelectConcept}
          />

          {/* Side-by-side Lineage Snapshot illustrating non-destructive branching */}
          <section className="celestial-panel rounded-2xl p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-violet-300" />
              <h3 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                Preserved Lineage Illustration
              </h3>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div
                className={cn(
                  "rounded-xl border p-3",
                  stepIndex <= 1
                    ? "border-amber-300/50 bg-amber-300/10"
                    : "border-slate-400/14 bg-slate-950/60"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-meta font-semibold text-amber-200">
                    v1 · Sail + Boat
                  </span>
                  <span className="text-slate-400">
                    {stepIndex >= 1
                      ? "Evaluated: Insufficient info"
                      : "Initial encounter"}
                  </span>
                </div>
                <p className="mt-1 text-slate-400">
                  Original pair and its evaluation remain preserved even after
                  branching.
                </p>
              </div>

              <div
                className={cn(
                  "rounded-xl border p-3 transition-opacity",
                  stepIndex < 2
                    ? "border-dashed border-slate-400/15 opacity-45"
                    : stepIndex === 2
                      ? "border-violet-400/60 bg-violet-500/14"
                      : "border-slate-400/14 bg-slate-950/60"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-meta font-semibold text-violet-200">
                    v2 · Sail + Boat + Wind
                  </span>
                  <span className="text-violet-300">Role: Enabler</span>
                </div>
                <p className="mt-1 text-slate-300">
                  Branched from v1. Evaluated independently—inherits ancestry,
                  never parent votes.
                </p>
              </div>

              <div
                className={cn(
                  "rounded-xl border p-3 transition-opacity",
                  stepIndex < 3
                    ? "border-dashed border-slate-400/15 opacity-45"
                    : "border-amber-300/55 bg-amber-300/10"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-meta font-semibold text-amber-200">
                    v3 · + Mast, Rope, Steering
                  </span>
                  <span className="text-slate-300">6-concept hyperedge</span>
                </div>
                <p className="mt-1 text-slate-300">
                  Demonstrates arbitrary-size configurations under a single
                  versioned hypergraph model.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
