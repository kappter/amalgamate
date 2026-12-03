import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Clock,
  Info,
  Scale,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { getContemplationPrompt } from "@/modules/dance/drawers";
import {
  DEFAULT_RATIONALE_MAX_CHARS,
  EVALUATION_CLASSIFICATIONS,
  getClassificationMeta,
  getNextActionMeta,
  normalizeConciseRationale,
  PROPOSED_NEXT_ACTIONS,
} from "@/modules/evaluations";
import type {
  AmalgamationVersion,
  CanonicalActivitySummary,
  Evaluation,
  EvaluationClassification,
  ProposedNextAction,
} from "@/modules/types";
import { cn } from "@/lib/utils";

interface EvaluationDeckProps {
  version: AmalgamationVersion;
  evaluations: readonly Evaluation[];
  latestEvaluation?: Evaluation;
  activitySummary?: CanonicalActivitySummary | null;
  uninspectedCount: number;
  maxRationaleChars?: number;
  onSubmitEvaluation: (input: {
    classification: EvaluationClassification;
    proposedAction?: ProposedNextAction;
    confidence?: number;
    rationale?: string;
    isExplicitPioneerProposal?: boolean;
  }) => void;
  onOpenAccretion?: () => void;
  onOpenConceptionNotes?: () => void;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function EvaluationDeck({
  version,
  evaluations,
  latestEvaluation,
  activitySummary,
  uninspectedCount,
  maxRationaleChars = DEFAULT_RATIONALE_MAX_CHARS,
  onSubmitEvaluation,
  onOpenAccretion,
  onOpenConceptionNotes,
}: EvaluationDeckProps) {
  const [selectedClassification, setSelectedClassification] =
    useState<EvaluationClassification | null>(null);
  const [proposedAction, setProposedAction] = useState<
    ProposedNextAction | undefined
  >(undefined);
  const [includeConfidence, setIncludeConfidence] = useState(false);
  const [confidence, setConfidence] = useState(60);
  const [rationale, setRationale] = useState("");
  const [explicitPioneerProposal, setExplicitPioneerProposal] = useState(false);
  const [justSubmittedId, setJustSubmittedId] = useState<string | null>(null);

  // Reset form cleanly only when switching to a different configuration version
  // (closing/reopening the peripheral drawer keeps draft state intact!)
  useEffect(() => {
    setSelectedClassification(null);
    setProposedAction(undefined);
    setIncludeConfidence(false);
    setConfidence(60);
    setRationale("");
    setExplicitPioneerProposal(false);
    setJustSubmittedId(null);
  }, [version.id]);

  // Uncheck explicit pioneer proposal if user switches away from potentially_novel_meaningful
  useEffect(() => {
    if (selectedClassification !== "potentially_novel_meaningful") {
      setExplicitPioneerProposal(false);
    }
  }, [selectedClassification]);

  const isRevising = Boolean(latestEvaluation);
  const willChangePosition =
    Boolean(latestEvaluation) &&
    selectedClassification !== null &&
    latestEvaluation?.classification !== selectedClassification;

  const rationaleCheck = normalizeConciseRationale(rationale, maxRationaleChars);
  const canOfferPioneerProposal =
    selectedClassification === "potentially_novel_meaningful" &&
    (activitySummary ? activitySummary.isPioneerEligibleLocal : true);

  const prompt = getContemplationPrompt({
    uninspectedCount,
    constituentCount: version.constituents.length,
    isBranchedVersion: version.parentVersionId !== null,
    evaluationEventCount: activitySummary?.evaluationEventCount ?? evaluations.length,
    isUnexaminedLocal: activitySummary?.isUnexaminedLocal ?? evaluations.length === 0,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassification || rationaleCheck.exceedsLimit) return;

    onSubmitEvaluation({
      classification: selectedClassification,
      proposedAction,
      confidence: includeConfidence ? confidence : undefined,
      rationale: rationaleCheck.value,
      isExplicitPioneerProposal: canOfferPioneerProposal
        ? explicitPioneerProposal
        : undefined,
    });

    setJustSubmittedId(`${version.id}_${Date.now()}`);
    setRationale("");
    setProposedAction(undefined);
    setIncludeConfidence(false);
    setExplicitPioneerProposal(false);
  };

  return (
    <section
      aria-label="Independent Evaluation"
      className="celestial-panel rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-amber-300" />
            <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Independent Evaluation · {version.label}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Form your own judgment on this specific configuration. You are never
            expected to find a connection—a reasoned rejection or open
            uncertainty is a complete outcome.
          </p>
        </div>

        {latestEvaluation && (
          <span
            className="rounded-full border px-2.5 py-1 text-xs font-medium"
            style={{
              borderColor: `${getClassificationMeta(latestEvaluation.classification).accentHex}55`,
              color: getClassificationMeta(latestEvaluation.classification)
                .accentHex,
              backgroundColor: `${getClassificationMeta(latestEvaluation.classification).accentHex}14`,
            }}
          >
            Current:{" "}
            {getClassificationMeta(latestEvaluation.classification).shortLabel}
          </span>
        )}
      </div>

      {/* Contextual, nonblocking contemplation prompt (D06) */}
      <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-300/22 bg-amber-300/7 px-3.5 py-2.5 text-xs text-amber-100/95">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
        <div>
          <div className="font-semibold text-amber-200">{prompt.headline}</div>
          <p className="mt-0.5 leading-relaxed text-slate-300">{prompt.body}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {/* Five Required Classifications */}
        <fieldset>
          <legend className="mb-2 text-xs font-medium text-slate-300">
            What is the nature of this conceptual relationship?
          </legend>
          <div className="grid gap-2">
            {EVALUATION_CLASSIFICATIONS.map((option) => {
              const checked = selectedClassification === option.id;
              return (
                <label
                  key={option.id}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
                    checked
                      ? "border-amber-300/65 bg-amber-300/10"
                      : "border-slate-400/16 bg-slate-950/55 hover:border-slate-300/32 hover:bg-slate-900/70"
                  )}
                >
                  <input
                    type="radio"
                    name={`classification-${version.id}`}
                    value={option.id}
                    checked={checked}
                    onChange={() => setSelectedClassification(option.id)}
                    className="mt-1 h-4 w-4 accent-amber-400"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: option.accentHex }}
                      />
                      <span className="text-sm font-medium text-slate-100">
                        {option.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                      {option.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Explicit Local Pioneer Proposal Opt-In (docs/INTELLECTUAL_LINEAGE.md) */}
        {canOfferPioneerProposal && (
          <div className="rounded-xl border border-amber-300/30 bg-amber-300/8 p-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={explicitPioneerProposal}
                onChange={(e) => setExplicitPioneerProposal(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-400"
              />
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>Record as explicit pioneer proposal (local universe)</span>
                </div>
                <p className="mt-1 leading-relaxed text-slate-300">
                  Marks this as your first explicit novel-relationship proposal
                  for this configuration in your local universe. Device
                  timestamps preserve personal lineage and do not establish
                  worldwide originality.
                </p>
              </div>
            </label>
          </div>
        )}

        {/* Optional Second Dimension: Proposed Next Action */}
        <div>
          <span className="block text-xs font-medium text-slate-300">
            Proposed next direction{" "}
            <span className="font-normal text-slate-500">(optional)</span>
          </span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PROPOSED_NEXT_ACTIONS.map((action) => {
              const active = proposedAction === action.id;
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() =>
                    setProposedAction(active ? undefined : action.id)
                  }
                  aria-pressed={active}
                  title={action.description}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-sky-400/55 bg-sky-400/15 text-sky-100"
                      : "border-slate-400/16 bg-slate-950/55 text-slate-300 hover:border-slate-300/30 hover:text-slate-100"
                  )}
                >
                  {action.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Confidence Indicator */}
        <div className="rounded-xl border border-slate-400/14 bg-slate-950/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-300">
              <input
                type="checkbox"
                checked={includeConfidence}
                onChange={(e) => setIncludeConfidence(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-400"
              />
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
              <span>Include confidence indicator (optional)</span>
            </label>
            {includeConfidence && (
              <span className="font-mono-meta text-xs font-semibold text-amber-200">
                {confidence}%
              </span>
            )}
          </div>
          {includeConfidence && (
            <div className="mt-2.5">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={confidence}
                onChange={(e) => setConfidence(Number(e.target.value))}
                aria-label="Confidence percentage"
                className="w-full accent-amber-400"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>Tentative (0%)</span>
                <span>Moderate (50%)</span>
                <span>High confidence (100%)</span>
              </div>
            </div>
          )}
        </div>

        {/* Concise Optional Justification with Live 280-char Counter (D07) */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`rationale-${version.id}`}
              className="block text-xs font-medium text-slate-300"
            >
              Concise justification{" "}
              <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <span
              aria-live="polite"
              className={cn(
                "font-mono-meta text-[11px]",
                rationaleCheck.exceedsLimit
                  ? "font-semibold text-red-300"
                  : rationaleCheck.remaining <= 30
                    ? "text-amber-300"
                    : "text-slate-400"
              )}
            >
              {rationaleCheck.length} / {maxRationaleChars}
            </span>
          </div>
          <textarea
            id={`rationale-${version.id}`}
            rows={3}
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
            aria-invalid={rationaleCheck.exceedsLimit}
            placeholder={
              willChangePosition
                ? "Briefly note what new perspective, boundary condition, or evidence prompted this revision..."
                : "Briefly explain why you see—or do not see—a relationship (up to 280 chars; use Moment of Conception notes for longer reflections)..."
            }
            className={cn(
              "mt-1.5 w-full rounded-xl border bg-slate-950/75 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none",
              rationaleCheck.exceedsLimit
                ? "border-red-400/70 focus:border-red-400"
                : "border-slate-400/20 focus:border-amber-300/60"
            )}
          />
          {rationaleCheck.exceedsLimit ? (
            <p className="mt-1 text-xs text-red-300">
              Concise justifications are capped at {maxRationaleChars}{" "}
              characters (proposed limit). Trim by{" "}
              {Math.abs(rationaleCheck.remaining)}{" "}
              {Math.abs(rationaleCheck.remaining) === 1
                ? "character"
                : "characters"}
              {onOpenConceptionNotes ? " or capture longer thoughts in " : "."}
              {onOpenConceptionNotes && (
                <button
                  type="button"
                  onClick={onOpenConceptionNotes}
                  className="font-semibold text-sky-300 underline hover:text-sky-200"
                >
                  Moment of Conception notes
                </button>
              )}
            </p>
          ) : (
            onOpenConceptionNotes && (
              <p className="mt-1 text-[11px] text-slate-500">
                Need room for longer research notes?{" "}
                <button
                  type="button"
                  onClick={onOpenConceptionNotes}
                  className="text-sky-300 hover:text-sky-200"
                >
                  Open Moment of Conception notes
                </button>
              </p>
            )
          )}
        </div>

        {/* Submit Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-400">
            {willChangePosition ? (
              <span className="text-amber-200">
                Records a position change while preserving your earlier
                evaluation.
              </span>
            ) : isRevising ? (
              <span>
                Appends a new timestamped record without erasing history.
              </span>
            ) : (
              <span>Stored locally with device timestamp.</span>
            )}
          </div>

          <button
            type="submit"
            disabled={!selectedClassification || rationaleCheck.exceedsLimit}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all",
              selectedClassification && !rationaleCheck.exceedsLimit
                ? "bg-[#e5b567] text-slate-950 shadow-[0_0_24px_-6px_rgba(229,181,103,0.65)] hover:bg-[#eec57d]"
                : "cursor-not-allowed bg-slate-800 text-slate-500"
            )}
          >
            <Check className="h-4 w-4" />
            <span>
              {willChangePosition
                ? "Record position revision"
                : isRevising
                  ? "Append evaluation"
                  : "Record evaluation"}
            </span>
          </button>
        </div>

        {/* Post-submission gentle invitation to branch or explore */}
        {justSubmittedId && onOpenAccretion && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100">
            <span>
              Evaluation preserved for <strong>{version.label}</strong>. Could a
              missing concept transform this encounter?
            </span>
            <button
              type="button"
              onClick={onOpenAccretion}
              className="inline-flex items-center gap-1 font-semibold text-amber-200 hover:text-amber-100"
            >
              Introduce a concept
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </form>

      {/* Timestamped Revision History for THIS Version */}
      {evaluations.length > 0 && (
        <div className="mt-5 border-t border-slate-400/14 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <span>
              Recorded Positions for {version.label} ({evaluations.length})
            </span>
          </div>

          <ol className="mt-3 space-y-2.5">
            {[...evaluations].reverse().map((ev) => {
              const meta = getClassificationMeta(ev.classification);
              const prevMeta = ev.previousClassification
                ? getClassificationMeta(ev.previousClassification)
                : null;
              const actionMeta = getNextActionMeta(ev.proposedAction);

              return (
                <li
                  key={ev.id}
                  className="rounded-xl border border-slate-400/12 bg-slate-950/60 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="font-semibold"
                        style={{ color: meta.accentHex }}
                      >
                        {meta.label}
                      </span>
                      {ev.isExplicitPioneerProposal && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-300/12 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                          <Sparkles className="h-2.5 w-2.5" />
                          Local pioneer
                        </span>
                      )}
                      {ev.isPositionChange && prevMeta && (
                        <span className="rounded-full border border-sky-400/35 bg-sky-400/12 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                          Revised from {prevMeta.shortLabel}
                        </span>
                      )}
                      {typeof ev.confidence === "number" && (
                        <span className="font-mono-meta rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {ev.confidence}% conf.
                        </span>
                      )}
                      {actionMeta && (
                        <span className="rounded bg-sky-500/12 px-1.5 py-0.5 text-[10px] text-sky-200">
                          Next: {actionMeta.label}
                        </span>
                      )}
                    </div>
                    <time className="font-mono-meta text-[11px] text-slate-500">
                      {formatTimestamp(ev.createdAt)}
                    </time>
                  </div>
                  {ev.rationale && (
                    <p className="mt-2 leading-relaxed text-slate-300">
                      {ev.rationale}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
