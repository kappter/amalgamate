import React from "react";
import {
  BookMarked,
  GitBranch,
  Scale,
  Sparkles,
  User,
} from "lucide-react";
import type { CanonicalActivitySummary } from "@/modules/types";

interface ActivityStripProps {
  summary: CanonicalActivitySummary;
  onOpenInvestigation?: () => void;
  onOpenEvaluation?: () => void;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

/**
 * Compact horizontal Activity Strip (D05, docs/THE_DANCE.md).
 *
 * Communicates honest local activity surrounding this canonical configuration:
 * - Raw evaluation count vs distinct local participant count
 * - Conception notes and branch count
 * - Eligible local pioneer indicator (explicitly scoped to local universe; never
 *   claims worldwide priority and never reveals pre-vote distributions or synthetic consensus).
 */
export function ActivityStrip({
  summary,
  onOpenInvestigation,
  onOpenEvaluation,
}: ActivityStripProps) {
  return (
    <div
      role="status"
      aria-label="Local encounter activity strip"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-400/14 bg-slate-950/75 px-4 py-2.5 text-xs sm:px-5"
    >
      {/* Left: Honest Local Counters */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {/* Raw evaluation count vs distinct participants */}
        <button
          type="button"
          onClick={onOpenEvaluation}
          className="group inline-flex items-center gap-1.5 text-slate-300 transition-colors hover:text-amber-200"
          title="Open Evaluation drawer — distinguishes raw evaluation events from distinct participants"
        >
          <Scale className="h-3.5 w-3.5 text-amber-300/90" />
          <span className="font-mono-meta font-medium text-slate-100">
            {summary.evaluationEventCount}
          </span>
          <span className="text-slate-400 group-hover:text-slate-200">
            {summary.evaluationEventCount === 1 ? "evaluation" : "evaluations"}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <User className="h-3 w-3 text-slate-500" />
            <span className="font-mono-meta text-slate-300">
              {summary.distinctLocalParticipants}
            </span>
            <span>local</span>
          </span>
        </button>

        {/* Timestamped conception notes */}
        <button
          type="button"
          onClick={onOpenInvestigation}
          className="group inline-flex items-center gap-1.5 text-slate-400 transition-colors hover:text-sky-200"
          title="Open Investigation & Conception Notes drawer"
        >
          <BookMarked className="h-3.5 w-3.5 text-sky-300/80" />
          <span className="font-mono-meta text-slate-200">
            {summary.conceptionNoteCount}
          </span>
          <span>
            {summary.conceptionNoteCount === 1 ? "note" : "notes"}
          </span>
        </button>

        {/* Lineage branches */}
        {summary.branchCount > 1 && (
          <button
            type="button"
            onClick={onOpenInvestigation}
            className="inline-flex items-center gap-1.5 text-violet-200/90 transition-colors hover:text-violet-100"
            title="View configuration lineage branches"
          >
            <GitBranch className="h-3.5 w-3.5 text-violet-300" />
            <span className="font-mono-meta">{summary.branchCount}</span>
            <span>versions</span>
          </button>
        )}
      </div>

      {/* Right: Pioneer Status & Honest Local Scope */}
      <div className="flex flex-wrap items-center gap-2">
        {summary.hasExplicitPioneerProposal ? (
          <span
            title="You recorded an explicit pioneer proposal in your local universe. Local timestamps do not establish worldwide originality."
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-300/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-200"
          >
            <Sparkles className="h-3 w-3 text-amber-300" />
            <span>
              Local pioneer proposal
              {summary.firstPioneerProposalAt
                ? ` · ${formatShortDate(summary.firstPioneerProposalAt)}`
                : ""}
            </span>
          </span>
        ) : summary.isUnexaminedLocal ? (
          <span
            title="No evaluation has been recorded for this configuration in your local universe yet—an invitation for independent judgment, not proof of worldwide priority."
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/8 px-2.5 py-0.5 text-[11px] font-medium text-amber-100"
          >
            <Sparkles className="h-3 w-3 text-amber-300" />
            <span>Unexamined locally · Pioneer eligible</span>
          </span>
        ) : (
          <span
            title="You have evaluated this configuration locally without recording an explicit pioneer proposal."
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-400/20 bg-slate-900/80 px-2.5 py-0.5 text-[11px] text-slate-300"
          >
            <span>Evaluated locally</span>
          </span>
        )}

        <span
          title="Milestone 0.1 runs locally in your browser without shared community consensus."
          className="font-mono-meta rounded-md border border-slate-400/15 bg-slate-900/60 px-2 py-0.5 text-[10px] text-slate-400"
        >
          Local universe
        </span>
      </div>
    </div>
  );
}
