import React, { useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookMarked,
  Download,
  GitBranch,
  History,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { getDisciplineMeta } from "@/modules/concept-banks";
import {
  getClassificationMeta,
  getConceptionNotesForVersion,
  getEvaluationsForVersion,
  getLatestEvaluationForVersion,
} from "@/modules/evaluations";
import { getAmalgamationVersions } from "@/modules/lineage";
import { cn } from "@/lib/utils";

interface HistoryViewProps {
  onRevisitEncounter: (amalgamationId: string, versionId?: string) => void;
}

type HistoryFilter =
  | "all"
  | "evaluated"
  | "unevaluated"
  | "noted"
  | "branched"
  | "revised"
  | "revisited";

export function HistoryView({ onRevisitEncounter }: HistoryViewProps) {
  const {
    state,
    catalog,
    metrics,
    exportLocalHistory,
    importLocalHistory,
    resetLocalHistory,
  } = useAmalgamator();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const enriched = useMemo(() => {
    return state.amalgamations
      .filter((a) => !a.isDemo)
      .map((amalgamation) => {
        const versions = getAmalgamationVersions(
          amalgamation.id,
          state.versions
        );
        const evals = state.evaluations.filter(
          (e) => e.amalgamationId === amalgamation.id
        );
        const notes = state.conceptionNotes.filter(
          (n) => n.amalgamationId === amalgamation.id
        );
        const hasPositionChange = evals.some((e) => e.isPositionChange);
        const hasPioneer = evals.some((e) => e.isExplicitPioneerProposal);
        const hasBranches = versions.length > 1;
        const revisitCount = versions.reduce(
          (max, v) =>
            Math.max(
              max,
              metrics.revisitCountByCanonicalKey[v.canonicalConceptKey] ?? 0
            ),
          0
        );

        const allConceptNames = Array.from(
          new Set(
            versions.flatMap((v) =>
              v.constituents.map(
                (c) => catalog.get(c.conceptId)?.name ?? c.conceptId
              )
            )
          )
        );
        const allText = evals
          .map((e) => e.rationale ?? "")
          .concat(notes.map((n) => n.content))
          .concat(versions.map((v) => v.accretionReason ?? ""))
          .join(" ");

        return {
          amalgamation,
          versions,
          evals,
          notes,
          hasPositionChange,
          hasPioneer,
          hasBranches,
          revisitCount,
          searchableText: `${allConceptNames.join(" ")} ${allText}`.toLowerCase(),
        };
      })
      .filter((item) => {
        if (filter === "evaluated" && item.evals.length === 0) return false;
        if (filter === "unevaluated" && item.evals.length > 0) return false;
        if (filter === "noted" && item.notes.length === 0) return false;
        if (filter === "branched" && !item.hasBranches) return false;
        if (filter === "revised" && !item.hasPositionChange) return false;
        if (filter === "revisited" && item.revisitCount === 0) return false;
        if (
          query.trim() &&
          !item.searchableText.includes(query.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      });
  }, [
    state.amalgamations,
    state.versions,
    state.evaluations,
    state.conceptionNotes,
    metrics.revisitCountByCanonicalKey,
    catalog,
    filter,
    query,
  ]);

  const handleExport = () => {
    const json = exportLocalHistory();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `amalgamator-local-universe-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage("Exported local intellectual history as versioned JSON.");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importLocalHistory(text);
      setStatusMessage("Imported local universe history successfully.");
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Failed to import backup file."
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Local Storage Portability Controls */}
      <section className="celestial-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-amber-300" />
              <span className="font-mono-meta text-xs font-semibold tracking-wider text-amber-200 uppercase">
                Local Intellectual History
              </span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-medium text-slate-50">
              Encounters, Conception Notes, Accretions &amp; Revisions
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Every encounter, conception note, branch, evaluation, explicit
              local pioneer proposal, and position change is preserved locally
              with device timestamps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-slate-900/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-300/40"
            >
              <Download className="h-3.5 w-3.5 text-amber-300" />
              Export JSON
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-slate-900/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-300/40"
            >
              <Upload className="h-3.5 w-3.5 text-sky-300" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/25 bg-red-500/8 px-3 py-1.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/18"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Local Data
              </button>
            ) : (
              <div className="flex items-center gap-1.5 rounded-xl border border-red-400/45 bg-red-500/15 px-2.5 py-1 text-xs">
                <span className="text-red-100">Reset local history?</span>
                <button
                  type="button"
                  onClick={() => {
                    resetLocalHistory();
                    setConfirmReset(false);
                    setStatusMessage("Local observatory cleared.");
                  }}
                  className="rounded bg-red-500 px-2 py-0.5 font-semibold text-white hover:bg-red-400"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded px-2 py-0.5 text-slate-200 hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {statusMessage && (
          <p className="mt-3 rounded-lg border border-sky-400/25 bg-sky-400/10 px-3 py-2 text-xs text-sky-100">
            {statusMessage}
          </p>
        )}

        {/* Search & Filter Row */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search concepts, conception notes, or rationales..."
              aria-label="Search encounter history"
              className="w-full rounded-xl border border-slate-400/20 bg-slate-950/75 py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "evaluated", label: "Evaluated" },
                { id: "unevaluated", label: "Unevaluated" },
                { id: "noted", label: "With Notes" },
                { id: "branched", label: "Branched" },
                { id: "revised", label: "Position Changes" },
                { id: "revisited", label: "Revisited" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                  filter === opt.id
                    ? "border-amber-300/55 bg-amber-300/12 text-amber-100"
                    : "border-slate-400/16 bg-slate-950/60 text-slate-300 hover:border-slate-300/35"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Encounter Cards */}
      {enriched.length === 0 ? (
        <div className="celestial-panel rounded-2xl p-10 text-center">
          <p className="font-display text-lg text-slate-200">
            No encounters match this filter yet.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Initiate a random or focus encounter in the Observatory to begin
            charting your conceptual lineage.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {enriched.map(
            ({
              amalgamation,
              versions,
              evals,
              notes,
              hasBranches,
              hasPositionChange,
              hasPioneer,
              revisitCount,
            }) => {
              const focusMeta = amalgamation.focusDiscipline
                ? getDisciplineMeta(amalgamation.focusDiscipline)
                : null;

              return (
                <article
                  key={amalgamation.id}
                  className="celestial-panel rounded-2xl p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/12 pb-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md border border-slate-400/20 bg-slate-900 px-2 py-0.5 font-medium text-slate-200">
                        {amalgamation.mode === "focus"
                          ? `Focus: ${focusMeta?.shortLabel ?? "Discipline"}`
                          : "Random Mode"}
                      </span>
                      {hasBranches && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/12 px-2 py-0.5 text-violet-200">
                          <GitBranch className="h-3 w-3" />
                          {versions.length} versions
                        </span>
                      )}
                      {hasPioneer && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/40 bg-amber-300/12 px-2 py-0.5 text-amber-200">
                          <Sparkles className="h-3 w-3" />
                          Local pioneer
                        </span>
                      )}
                      {hasPositionChange && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/35 bg-sky-400/10 px-2 py-0.5 text-sky-200">
                          <RefreshCw className="h-3 w-3" />
                          Position revised
                        </span>
                      )}
                      {notes.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 text-sky-200">
                          <BookMarked className="h-3 w-3" />
                          {notes.length} {notes.length === 1 ? "note" : "notes"}
                        </span>
                      )}
                      {revisitCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-cyan-200">
                          <RotateCw className="h-3 w-3" />
                          {revisitCount}{" "}
                          {revisitCount === 1 ? "revisit" : "revisits"}
                        </span>
                      )}
                      <span className="font-mono-meta text-[11px] text-slate-500">
                        {evals.length}{" "}
                        {evals.length === 1 ? "evaluation" : "evaluations"}
                      </span>
                    </div>

                    <time className="font-mono-meta text-[11px] text-slate-500">
                      {new Date(amalgamation.updatedAt).toLocaleString(
                        undefined,
                        {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        }
                      )}
                    </time>
                  </div>

                  {/* Every version in this encounter's lineage is directly revisitable */}
                  <div className="mt-3 space-y-2">
                    {versions.map((version) => {
                      const vEvals = getEvaluationsForVersion(
                        version.id,
                        state.evaluations
                      );
                      const vNotes = getConceptionNotesForVersion(
                        version.id,
                        state.conceptionNotes
                      );
                      const latest = getLatestEvaluationForVersion(
                        version.id,
                        state.evaluations
                      );
                      const latestMeta = latest
                        ? getClassificationMeta(latest.classification)
                        : null;
                      const names = version.constituents
                        .map((c) => catalog.get(c.conceptId)?.name ?? c.conceptId)
                        .join(" + ");

                      return (
                        <div
                          key={version.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-400/12 bg-slate-950/60 px-3.5 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-meta rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">
                                {version.label}
                              </span>
                              <span className="font-display text-base text-slate-100">
                                {names}
                              </span>
                            </div>
                            {version.accretionReason && (
                              <p className="mt-1 text-xs text-violet-200/90">
                                Accretion: {version.accretionReason}
                              </p>
                            )}
                            {vNotes.length > 0 && (
                              <p className="mt-1 text-xs text-sky-200/90">
                                Conception note ({vNotes.length}): &ldquo;
                                {vNotes[0].content}&rdquo;
                              </p>
                            )}
                            {latest?.rationale && (
                              <p className="mt-1 text-xs text-slate-400">
                                Justification: &ldquo;{latest.rationale}&rdquo;
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {latestMeta ? (
                              <span
                                className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                                style={{
                                  borderColor: `${latestMeta.accentHex}55`,
                                  color: latestMeta.accentHex,
                                  backgroundColor: `${latestMeta.accentHex}14`,
                                }}
                              >
                                {latestMeta.shortLabel}
                                {vEvals.length > 1
                                  ? ` (${vEvals.length})`
                                  : ""}
                              </span>
                            ) : (
                              <span className="font-mono-meta text-[11px] text-slate-500">
                                Unevaluated
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                onRevisitEncounter(amalgamation.id, version.id)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-300/10 px-2.5 py-1 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-300/20"
                            >
                              <span>Revisit</span>
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            }
          )}
        </div>
      )}
    </div>
  );
}
