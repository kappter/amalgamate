import React from "react";
import {
  ArrowUp,
  Award,
  BookMarked,
  GitBranch,
  Globe2,
  RotateCw,
  Scale,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import { ResponsiveDisclosure } from "@/components/ResponsiveDisclosure";
import type { ParticipationBadgeProgress } from "@/modules/badges";
import type { SharedBuzzSummary } from "@/modules/supabase/types";
import type { CanonicalActivitySummary } from "@/modules/types";

interface ActivityStripProps {
  summary: CanonicalActivitySummary;
  sharedBuzz?: SharedBuzzSummary | null;
  sharedUniverseName?: string | null;
  badgeProgress?: ParticipationBadgeProgress;
  onOpenInvestigation?: () => void;
  onOpenEvaluation?: () => void;
  onOpenPotentialConfirm?: () => void;
  onOpenPassport?: () => void;
  onOpenActivityCenter?: () => void;
}

function formatShortDate(iso?: string | null): string {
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
 * Compact horizontal Activity Strip ("The Buzz", D05 + Workstream F).
 *
 * - In Local Universe mode: displays honest local-only counts.
 * - In Shared Universe mode: displays genuine shared universe participation counts
 *   from PostgreSQL without revealing collective judgments until the caller has
 *   evaluated independently (blind-until-evaluated).
 */
export function ActivityStrip({
  summary,
  sharedBuzz,
  sharedUniverseName,
  badgeProgress,
  onOpenInvestigation,
  onOpenEvaluation,
  onOpenPotentialConfirm,
  onOpenPassport,
  onOpenActivityCenter,
}: ActivityStripProps) {
  const isShared = Boolean(sharedUniverseName && sharedBuzz);

  const evalCount = isShared
    ? sharedBuzz!.totalEvaluationEvents
    : summary.evaluationEventCount;
  const participantCount = isShared
    ? sharedBuzz!.distinctParticipants
    : summary.distinctLocalParticipants;
  const noteCount = isShared
    ? Math.max(sharedBuzz!.visibleConceptionNotes, summary.conceptionNoteCount)
    : summary.conceptionNoteCount;
  const branchCount = isShared
    ? Math.max(sharedBuzz!.distinctVersions, summary.branchCount)
    : summary.branchCount;

  return (
    <div
      role="region"
      data-testid="activity-strip"
      data-no-swipe="true"
      aria-label={
        isShared
          ? "Shared universe activity strip"
          : "Local encounter activity strip"
      }
      className="activity-strip flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-400/14 bg-slate-950/75 px-4 py-2.5 text-xs sm:px-5"
    >
      <div className="activity-quick-action">        {/* Accessible desktop/keyboard equivalent of Swipe-Up Potential (E04) */}
        {onOpenPotentialConfirm && (
          <button
            type="button"
            onClick={onOpenPotentialConfirm}
            data-testid="quick-potential-btn"
            title="Mark as Potential (opens confirmation — equivalent to Swipe Up or shortcut P)"
            className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-400/20 transition-colors cursor-pointer"
          >
            <ArrowUp className="h-3 w-3" />
            <span>Potential</span>
          </button>
        )}
      </div>
      <ResponsiveDisclosure
        className="activity-disclosure"
        summaryClassName="activity-details-trigger"
        label="Activity details and universe scope"
        testId="activity-details-toggle"
        summary={<span>Activity details <span aria-hidden="true">⌄</span></span>}
      >
      <div className="activity-details-content flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {/* Left: Honest Activity Counters */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <button
          type="button"
          onClick={onOpenEvaluation}
          className="group inline-flex items-center gap-1.5 text-slate-300 transition-colors hover:text-amber-200"
          title={
            isShared
              ? "Genuine shared activity count. Collective evaluations remain hidden until you submit your own independent judgment."
              : "Open Evaluation drawer — distinguishes raw evaluation events from distinct participants"
          }
        >
          <Scale className="h-3.5 w-3.5 text-amber-300/90" />
          <span className="font-mono-meta font-medium text-slate-100">
            {evalCount}
          </span>
          <span className="text-slate-400 group-hover:text-slate-200">
            {evalCount === 1 ? "evaluation" : "evaluations"}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            {isShared ? (
              <Users className="h-3 w-3 text-sky-300/80" />
            ) : (
              <User className="h-3 w-3 text-slate-500" />
            )}
            <span className="font-mono-meta text-slate-300">
              {participantCount}
            </span>
            <span>
              {isShared
                ? participantCount === 1
                  ? "participant"
                  : "participants"
                : "local"}
            </span>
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
          <span className="font-mono-meta text-slate-200">{noteCount}</span>
          <span>{noteCount === 1 ? "note" : "notes"}</span>
        </button>

        {/* Lineage branches */}
        {branchCount > 1 && (
          <button
            type="button"
            onClick={onOpenInvestigation}
            className="inline-flex items-center gap-1.5 text-violet-200/90 transition-colors hover:text-violet-100"
            title="View configuration lineage branches"
          >
            <GitBranch className="h-3.5 w-3.5 text-violet-300" />
            <span className="font-mono-meta">{branchCount}</span>
            <span>versions</span>
          </button>
        )}

        {/* Canonical Revisits (E05) */}
        {summary.revisitCount > 0 && (
          <span
            title="Canonical revisits recorded for this concept configuration (independent of constituent ordering)"
            className="inline-flex items-center gap-1 text-sky-300/90"
          >
            <RotateCw className="h-3 w-3" />
            <span className="font-mono-meta">{summary.revisitCount}</span>
            <span>{summary.revisitCount === 1 ? "revisit" : "revisits"}</span>
          </span>
        )}


      </div>

      {/* Right: Honest Pioneer & Universe Scope */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Subtle inviting opening-10 progress pill (E03) */}
        {badgeProgress?.isOpeningTenArc && badgeProgress.nextBadge && (
          <button
            type="button"
            onClick={onOpenPassport}
            title="View your Intellectual Passport & Participation Badges"
            className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-400/[0.07] px-2 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-emerald-400/15 transition-colors cursor-pointer"
          >
            <Award className="h-3 w-3 text-emerald-300" />
            <span className="font-mono-meta">
              {badgeProgress.qualifyingDistinctConfigurations}/
              {badgeProgress.nextBadge.definition.threshold}
            </span>
            <span className="inline">
              {badgeProgress.nextBadge.definition.name}
            </span>
          </button>
        )}
        {isShared ? (
          sharedBuzz!.hasVerifiedPioneer ? (
            <span
              title="A verified universe-first pioneer proposal is recorded transactionally for this configuration."
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-300/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-200"
            >
              <Sparkles className="h-3 w-3 text-amber-300" />
              <span>
                {sharedBuzz!.isCallerPioneer
                  ? "Your verified pioneer proposal"
                  : "Prior pioneer recorded"}
                {sharedBuzz!.pioneerRecordedAt
                  ? ` · ${formatShortDate(sharedBuzz!.pioneerRecordedAt)}`
                  : ""}
              </span>
            </span>
          ) : sharedBuzz!.totalEvaluationEvents === 0 ? (
            <span
              title="No evaluation has been recorded in this shared universe yet — an invitation for independent judgment."
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/8 px-2.5 py-0.5 text-[11px] font-medium text-amber-100"
            >
              <Sparkles className="h-3 w-3 text-amber-300" />
              <span>Unexamined in universe · Pioneer eligible</span>
            </span>
          ) : (
            <span
              title="Genuine activity exists in this universe; judgments stay hidden until you evaluate independently."
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-200"
            >
              <span>
                {sharedBuzz!.callerHasEvaluated
                  ? "Evaluated · Collective view unlocked"
                  : "Evaluate independently to unlock breakdown"}
              </span>
            </span>
          )
        ) : summary.hasExplicitPioneerProposal ? (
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

        {isShared ? (
          <button
            type="button"
            onClick={onOpenActivityCenter}
            className="font-mono-meta inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-400/20"
            title="Open Shared Activity Center"
          >
            <Globe2 className="h-3 w-3" />
            <span className="break-words">{sharedUniverseName}</span>
          </button>
        ) : (
          <span
            title="Exploring privately in your browser's local universe."
            className="font-mono-meta rounded-md border border-slate-400/15 bg-slate-900/60 px-2 py-0.5 text-[10px] text-slate-400"
          >
            Local universe
          </span>
        )}
      </div>
      </div>
      </ResponsiveDisclosure>
    </div>
  );
}
