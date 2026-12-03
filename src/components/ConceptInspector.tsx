import React from "react";
import {
  Anchor,
  BookOpen,
  CheckCircle2,
  Compass,
  Sparkles,
} from "lucide-react";
import {
  DIFFICULTY_LABELS,
  getDisciplineMeta,
} from "@/modules/concept-banks";
import { getRoleMeta } from "@/modules/lineage";
import type { Concept, Constituent } from "@/modules/types";
import { cn } from "@/lib/utils";

interface ConceptInspectorProps {
  constituents: readonly Constituent[];
  catalog: Map<string, Concept>;
  selectedConceptId: string | null;
  investigatedIds: readonly string[];
  onSelectConcept: (conceptId: string) => void;
}

export function ConceptInspector({
  constituents,
  catalog,
  selectedConceptId,
  investigatedIds,
  onSelectConcept,
}: ConceptInspectorProps) {
  const investigatedSet = new Set(investigatedIds);
  const selectedConstituent =
    constituents.find((c) => c.conceptId === selectedConceptId) ??
    constituents[0];
  const concept = selectedConstituent
    ? catalog.get(selectedConstituent.conceptId)
    : undefined;

  if (!concept || !selectedConstituent) {
    return null;
  }

  const discipline = getDisciplineMeta(concept.discipline);
  const roleMeta = getRoleMeta(selectedConstituent.role);
  const isInvestigated = investigatedSet.has(concept.id);

  return (
    <section
      aria-label="Concept Investigation"
      className="celestial-panel flex flex-col rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-amber-300" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Concept Investigation
          </h2>
        </div>
        {isInvestigated && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
            <CheckCircle2 className="h-3 w-3" />
            Investigated
          </span>
        )}
      </div>

      {/* Quick switcher buttons for all concepts in this configuration */}
      <div
        role="group"
        aria-label="Concepts in this encounter"
        className="mt-3 flex flex-wrap gap-1.5"
      >
        {constituents.map((item) => {
          const c = catalog.get(item.conceptId);
          if (!c) return null;
          const d = getDisciplineMeta(c.discipline);
          const active = c.id === concept.id;
          const inspected = investigatedSet.has(c.id);
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectConcept(c.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "border-amber-300/55 bg-amber-300/12 text-amber-100"
                  : "border-slate-400/18 bg-slate-900/70 text-slate-300 hover:border-slate-300/35 hover:text-slate-100"
              )}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: d.accentHex }}
              />
              <span>{c.name}</span>
              {inspected && (
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              )}
            </button>
          );
        })}
      </div>

      {/* Inspected Concept Details */}
      <div className="mt-4 rounded-xl border border-slate-400/14 bg-slate-950/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-2xl font-medium tracking-tight text-slate-50">
              {concept.name}
            </h3>
            <p
              className="mt-0.5 text-xs font-medium"
              style={{ color: discipline.accentHex }}
            >
              {discipline.label} · {concept.subtopic}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono-meta rounded-md border border-slate-400/20 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
              {DIFFICULTY_LABELS[concept.difficulty]}
            </span>
            {concept.uncertainty === "fringe" && (
              <span className="font-mono-meta rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-200">
                Fringe
              </span>
            )}
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-200">
          {concept.definition}
        </p>

        {/* Contextual role / anchored / accretion rationale */}
        {(selectedConstituent.anchored ||
          roleMeta ||
          selectedConstituent.rationale) && (
          <div className="mt-3.5 space-y-2 border-t border-slate-400/12 pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {selectedConstituent.anchored && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/10 px-2.5 py-0.5 text-sky-200">
                  <Anchor className="h-3 w-3" />
                  Anchored via Focus Mode
                </span>
              )}
              {roleMeta && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-violet-200">
                  <Sparkles className="h-3 w-3" />
                  Role: {roleMeta.label} — {roleMeta.description}
                </span>
              )}
            </div>
            {selectedConstituent.rationale && (
              <p className="text-slate-300">
                <span className="font-medium text-violet-200">
                  Why introduced:{" "}
                </span>
                {selectedConstituent.rationale}
              </p>
            )}
          </div>
        )}

        {/* Interrogation Prompts (from docs/VISION.md) */}
        <div className="mt-4 rounded-lg border border-slate-400/10 bg-slate-900/55 px-3 py-2.5 text-xs text-slate-400">
          <div className="flex items-center gap-1.5 font-medium text-slate-300">
            <Compass className="h-3.5 w-3.5 text-amber-300" />
            <span>Questions for interrogation</span>
          </div>
          <p className="mt-1 leading-relaxed">
            What properties define <strong className="text-slate-200">{concept.name}</strong>?
            Under what boundary conditions does it operate—and what happens when
            placed alongside its neighbors?
          </p>
        </div>

        {/* Stable Identifier & Provenance Footer */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="font-mono-meta">{concept.id}</span>
          <span>
            {concept.source === "seed"
              ? `Seed Bank v${concept.bankVersion}`
              : concept.source === "demo"
                ? "Sailboat Illustration"
                : "User-Proposed Concept"}
          </span>
        </div>
      </div>
    </section>
  );
}
