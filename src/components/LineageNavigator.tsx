import React from "react";
import { GitBranch, Layers, Plus } from "lucide-react";
import {
  getClassificationMeta,
  getEvaluationsForVersion,
} from "@/modules/evaluations";
import { getRoleMeta } from "@/modules/lineage";
import type {
  AmalgamationVersion,
  Concept,
  Evaluation,
} from "@/modules/types";
import { cn } from "@/lib/utils";

interface LineageNavigatorProps {
  versions: readonly AmalgamationVersion[];
  activeVersionId: string;
  evaluations: readonly Evaluation[];
  catalog: Map<string, Concept>;
  onSelectVersion: (versionId: string) => void;
  onOpenAccretion: () => void;
}

export function LineageNavigator({
  versions,
  activeVersionId,
  evaluations,
  catalog,
  onSelectVersion,
  onOpenAccretion,
}: LineageNavigatorProps) {
  const versionById = new Map(versions.map((v) => [v.id, v]));

  return (
    <section
      aria-label="Configuration Lineage and Branches"
      className="celestial-panel rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-violet-300" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Configuration Lineage
          </h2>
          <span className="font-mono-meta rounded-full bg-slate-800/90 px-2 py-0.5 text-[11px] text-slate-300">
            {versions.length} {versions.length === 1 ? "version" : "versions"}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenAccretion}
          className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/12 px-2.5 py-1 text-xs font-medium text-violet-200 transition-colors hover:border-violet-300/60 hover:bg-violet-500/22"
        >
          <Plus className="h-3.5 w-3.5" />
          Branch with new concept
        </button>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Introducing an additional concept branches a new configuration while
        preserving its ancestry. Each branch receives independent evaluations—parent
        judgments are never overwritten or transferred.
      </p>

      <ol className="mt-3 space-y-2">
        {versions.map((version) => {
          const isActive = version.id === activeVersionId;
          const versionEvals = getEvaluationsForVersion(version.id, evaluations);
          const latest =
            versionEvals.length > 0
              ? versionEvals[versionEvals.length - 1]
              : undefined;
          const parent = version.parentVersionId
            ? versionById.get(version.parentVersionId)
            : undefined;
          const addedConcept = version.addedConceptId
            ? catalog.get(version.addedConceptId)
            : undefined;
          const addedConstituent = version.addedConceptId
            ? version.constituents.find(
                (c) => c.conceptId === version.addedConceptId
              )
            : undefined;
          const addedRole = getRoleMeta(addedConstituent?.role);

          const names = version.constituents
            .map((c) => catalog.get(c.conceptId)?.name ?? c.conceptId)
            .join(" + ");

          return (
            <li key={version.id}>
              <button
                type="button"
                onClick={() => onSelectVersion(version.id)}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "flex w-full flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors",
                  isActive
                    ? "border-amber-300/55 bg-amber-300/10"
                    : "border-slate-400/14 bg-slate-950/55 hover:border-slate-300/30 hover:bg-slate-900/70"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "font-mono-meta rounded px-1.5 py-0.5 text-[11px] font-semibold",
                        isActive
                          ? "bg-amber-300/20 text-amber-200"
                          : "bg-slate-800 text-slate-300"
                      )}
                    >
                      {version.label}
                    </span>
                    {parent ? (
                      <span className="text-[11px] text-violet-300">
                        branched from {parent.label}
                        {addedConcept ? ` + ${addedConcept.name}` : ""}
                        {addedRole ? ` (${addedRole.label})` : ""}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <Layers className="h-3 w-3" />
                        Root configuration
                      </span>
                    )}
                  </div>

                  {latest ? (
                    <span
                      className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                      style={{
                        borderColor: `${getClassificationMeta(latest.classification).accentHex}55`,
                        color: getClassificationMeta(latest.classification).accentHex,
                        backgroundColor: `${getClassificationMeta(latest.classification).accentHex}14`,
                      }}
                    >
                      {getClassificationMeta(latest.classification).shortLabel}
                      {versionEvals.length > 1
                        ? ` · ${versionEvals.length} records`
                        : ""}
                    </span>
                  ) : (
                    <span className="font-mono-meta text-[11px] text-slate-500">
                      Not yet evaluated
                    </span>
                  )}
                </div>

                <p className="font-display text-sm text-slate-100">{names}</p>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
