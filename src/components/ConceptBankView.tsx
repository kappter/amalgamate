import React, { useMemo, useState } from "react";
import { BookOpen, CheckCircle2, Compass, FileSpreadsheet, Search } from "lucide-react";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { SeedEngineImporter } from "@/components/SeedEngineImporter";
import {
  ALL_DISCIPLINES,
  DIFFICULTY_LABELS,
  getDisciplineMeta,
  searchConcepts,
  SEED_BANK_INFO,
} from "@/modules/concept-banks";
import type { DifficultyTier, DisciplineId } from "@/modules/types";
import { cn } from "@/lib/utils";

interface ConceptBankViewProps {
  onFocusDiscipline: (discipline: DisciplineId) => void;
  onTargetBranchAndExplore?: (
    side: "left" | "right" | "both",
    targetKey: string,
    branchLabel: string
  ) => void;
}

export function ConceptBankView({
  onFocusDiscipline,
  onTargetBranchAndExplore,
}: ConceptBankViewProps) {
  const {
    state,
    allConcepts,
    activeImportedConceptBanks,
    inspectConcept,
    targetOrbWithBranch,
  } = useAmalgamator();
  const [subView, setSubView] = useState<"seed-engine" | "catalog">("seed-engine");
  const [query, setQuery] = useState("");
  const [discipline, setDiscipline] = useState<DisciplineId | "all">("all");
  const [difficulty, setDifficulty] = useState<DifficultyTier | "all">("all");

  const investigatedSet = useMemo(
    () => new Set(state.investigatedConceptIds),
    [state.investigatedConceptIds]
  );

  const extraCatalogConcepts = useMemo(
    () =>
      allConcepts.filter(
        (c) =>
          c.bankId !== SEED_BANK_INFO.bankId &&
          c.source !== "demo"
      ),
    [allConcepts]
  );

  const filtered = useMemo(
    () =>
      searchConcepts(query, {
        discipline,
        difficulty,
        customConcepts: extraCatalogConcepts,
      }),
    [query, discipline, difficulty, extraCatalogConcepts]
  );

  // Group filtered concepts by discipline -> subtopic for textbook-like readability
  const groupedByDiscipline = useMemo(() => {
    const groups = new Map<DisciplineId, typeof filtered>();
    for (const concept of filtered) {
      const list = groups.get(concept.discipline) ?? [];
      list.push(concept);
      groups.set(concept.discipline, list);
    }
    return Array.from(groups.entries());
  }, [filtered]);

  return (
    <div className="space-y-5">
      {/* Sub-navigation between Seed Engine CSV Importer and Concept Catalog */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Concept Bank workspace"
          className="inline-flex rounded-xl border border-slate-400/18 bg-slate-950/75 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === "seed-engine"}
            data-testid="tab-seed-engine"
            onClick={() => setSubView("seed-engine")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
              subView === "seed-engine"
                ? "bg-amber-300/18 text-amber-100 border border-amber-300/35"
                : "text-slate-400 hover:text-slate-200"
            )}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Seed Engine (CSV Importer)</span>
            {activeImportedConceptBanks.length > 0 && (
              <span className="font-mono-meta rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-[10px] text-emerald-200">
                {activeImportedConceptBanks.length}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "catalog"}
            data-testid="tab-concept-catalog"
            onClick={() => setSubView("catalog")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
              subView === "catalog"
                ? "bg-amber-300/18 text-amber-100 border border-amber-300/35"
                : "text-slate-400 hover:text-slate-200"
            )}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Browse All Concepts ({allConcepts.length})</span>
          </button>
        </div>
      </div>

      {subView === "seed-engine" ? (
        <SeedEngineImporter
          onTargetBranchAndExplore={(side, targetKey, branchLabel) => {
            if (onTargetBranchAndExplore) {
              onTargetBranchAndExplore(side, targetKey, branchLabel);
            } else {
              targetOrbWithBranch(side, targetKey, branchLabel);
            }
          }}
        />
      ) : (
        <>
      <section className="celestial-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-amber-300" />
              <span className="font-mono-meta text-xs font-semibold tracking-wider text-amber-200 uppercase">
                {SEED_BANK_INFO.bankName} · v{SEED_BANK_INFO.bankVersion}
              </span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-medium text-slate-50">
              Extensible Concept Library
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">
              Structured JSON seed data separated from application logic,
              organized across 10 disciplines and textbook-style subtopics.
              Click any concept card to mark it investigated, or anchor a
              discipline in Focus Mode.
            </p>
          </div>
          <div className="font-mono-meta rounded-xl border border-slate-400/18 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
            Showing {filtered.length} concepts ({state.customConcepts.length}{" "}
            user-proposed · {activeImportedConceptBanks.length} imported{" "}
            {activeImportedConceptBanks.length === 1 ? "bank" : "banks"})
          </div>
        </div>

        {/* Search & Filters */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search concepts, definitions, or subtopics..."
              aria-label="Search concept library"
              className="w-full rounded-xl border border-slate-400/20 bg-slate-950/75 py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
            />
          </div>
          <select
            value={discipline}
            onChange={(e) =>
              setDiscipline(e.target.value as DisciplineId | "all")
            }
            aria-label="Filter by discipline"
            className="rounded-xl border border-slate-400/20 bg-slate-950/75 px-3 py-2 text-xs text-slate-200 focus:border-amber-300/60 focus:outline-none sm:col-span-3"
          >
            <option value="all">All 10+ disciplines</option>
            {ALL_DISCIPLINES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          <select
            value={difficulty}
            onChange={(e) =>
              setDifficulty(e.target.value as DifficultyTier | "all")
            }
            aria-label="Filter by difficulty"
            className="rounded-xl border border-slate-400/20 bg-slate-950/75 px-3 py-2 text-xs text-slate-200 focus:border-amber-300/60 focus:outline-none sm:col-span-3"
          >
            <option value="all">All difficulty tiers</option>
            {(Object.keys(DIFFICULTY_LABELS) as DifficultyTier[]).map((tier) => (
              <option key={tier} value={tier}>
                {DIFFICULTY_LABELS[tier]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Grouped Disciplines */}
      {groupedByDiscipline.length === 0 ? (
        <div className="celestial-panel rounded-2xl p-10 text-center text-sm text-slate-400">
          No concepts matched your filter criteria.
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDiscipline.map(([discId, concepts]) => {
            const meta = getDisciplineMeta(discId);
            return (
              <section
                key={discId}
                className="celestial-panel rounded-2xl p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/12 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: meta.accentHex }}
                      />
                      <h2 className="font-display text-xl font-medium text-slate-50">
                        {meta.label}
                      </h2>
                      <span className="font-mono-meta text-xs text-slate-500">
                        ({concepts.length})
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {meta.description}
                    </p>
                  </div>

                  {discId !== "custom" && (
                    <button
                      type="button"
                      onClick={() => onFocusDiscipline(discId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-300/20"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      Focus Encounter
                    </button>
                  )}
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {concepts.map((concept) => {
                    const investigated = investigatedSet.has(concept.id);
                    return (
                      <button
                        key={concept.id}
                        type="button"
                        onClick={() => inspectConcept(concept.id)}
                        className={cn(
                          "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors",
                          investigated
                            ? "border-emerald-400/30 bg-emerald-500/6 hover:border-emerald-300/50"
                            : "border-slate-400/14 bg-slate-950/60 hover:border-slate-300/35 hover:bg-slate-900/75"
                        )}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-display text-base font-medium text-slate-100">
                              {concept.name}
                            </span>
                            {investigated && (
                              <CheckCircle2
                                className="h-4 w-4 shrink-0 text-emerald-400"
                                aria-label="Investigated"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] font-medium text-slate-400">
                            {concept.subtopic}
                          </p>
                          <p className="mt-2 text-xs leading-relaxed text-slate-300">
                            {concept.definition}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-400/10 pt-2 text-[10px] text-slate-500">
                          <span className="font-mono-meta">{concept.id}</span>
                          <span className="font-mono-meta rounded bg-slate-900 px-1.5 py-0.5 text-slate-300">
                            {DIFFICULTY_LABELS[concept.difficulty]}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
}
