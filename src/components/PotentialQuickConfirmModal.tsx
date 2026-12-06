import React, { useEffect, useRef, useState } from "react";
import { Sparkles, X, ArrowUpRight, Compass } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DEFAULT_RATIONALE_MAX_CHARS } from "@/modules/evaluations";
import type { Concept } from "@/modules/types";

interface PotentialQuickConfirmModalProps {
  open: boolean;
  concepts: readonly Concept[];
  isPioneerEligible: boolean;
  triggerSource: "swipe_up" | "keyboard" | "button";
  onClose: () => void;
  onConfirmPotential: (input: {
    rationale?: string;
    isExplicitPioneerProposal: boolean;
  }) => void;
  onOpenFullBuzz: () => void;
}

/**
 * Milestone 1.1 (E04) — Lightweight Confirmation for Swipe-Up "Potential"
 *
 * Strictly preserves cognitive primacy: swiping up NEVER auto-submits an
 * evaluation. It pre-selects "Potentially Novel & Meaningful" and gives the
 * participant an explicit confirmation step with optional concise justification
 * or seamless transition into the full Buzz evaluation drawer.
 */
export const PotentialQuickConfirmModal: React.FC<
  PotentialQuickConfirmModalProps
> = ({
  open,
  concepts,
  isPioneerEligible,
  triggerSource,
  onClose,
  onConfirmPotential,
  onOpenFullBuzz,
}) => {
  const [rationale, setRationale] = useState("");
  const [markAsPioneer, setMarkAsPioneer] = useState(false);
  const originRef = useRef<HTMLElement | null>(null);
  const handingOffFocusRef = useRef(false);

  useEffect(() => {
    if (open) {
      setRationale("");
      setMarkAsPioneer(false);
    }
  }, [open]);

  const remainingChars = DEFAULT_RATIONALE_MAX_CHARS - rationale.length;
  const exceedsLimit = remainingChars < 0;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <DialogContent
        aria-labelledby="potential-confirm-title"
        data-testid="potential-confirm-modal"
        data-no-swipe="true"
        showCloseButton={false}
        className="top-auto bottom-3 left-1/2 w-[calc(100%-1.5rem)] max-w-md translate-x-[-50%] translate-y-0 gap-0 overflow-y-auto max-h-[calc(100dvh-1.5rem)] rounded-2xl border border-amber-400/35 bg-slate-950/95 p-0 shadow-[0_24px_70px_rgba(2,6,23,0.85)] sm:top-1/2 sm:bottom-auto sm:max-w-md sm:translate-y-[-50%]"
        onOpenAutoFocus={() => {
          // Capture before Radix moves focus. A swipe has no focusable trigger,
          // so its keyboard return point is the equivalent Potential button.
          const active = document.activeElement;
          originRef.current = active instanceof HTMLElement && active !== document.body
            ? active
            : document.querySelector<HTMLElement>('[data-testid="quick-potential-btn"]');
          handingOffFocusRef.current = false;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Full Buzz deliberately transfers focus into its drawer instead.
          if (!handingOffFocusRef.current && originRef.current?.isConnected) {
            originRef.current.focus({ preventScroll: true });
          }
        }}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-800/80 bg-amber-400/[0.06]">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <DialogTitle
                id="potential-confirm-title"
                className="text-sm font-semibold text-slate-100"
              >
                Mark as Potential?
              </DialogTitle>
              <DialogDescription className="text-[11px] text-amber-200/80">
                {triggerSource === "swipe_up"
                  ? "Swipe-up captured — confirm to record independent judgment"
                  : "Confirm Potentially Novel & Meaningful judgment"}
              </DialogDescription>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel Potential confirmation"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (exceedsLimit) return;
            onConfirmPotential({
              rationale: rationale.trim() || undefined,
              isExplicitPioneerProposal: isPioneerEligible && markAsPioneer,
            });
          }}
          className="p-5 space-y-4"
        >
          {/* Concept pair reminder */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-200">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
              Configuration under consideration
            </div>
            <div className="font-medium text-slate-100">
              {concepts.map((c) => c.name).join("  ×  ")}
            </div>
          </div>

          {/* Optional concise justification */}
          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">
                Optional concise spark / justification
              </span>
              <span
                className={`text-[11px] font-mono ${
                  exceedsLimit ? "text-rose-400" : "text-slate-500"
                }`}
              >
                {remainingChars} left
              </span>
            </div>
            <textarea
              rows={3}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="What mechanism, analogy, or testable bridge feels promising here? (optional)"
              className="w-full rounded-xl border border-slate-700/90 bg-slate-900/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/50 resize-none"
            />
          </label>

          {/* Optional explicit local pioneer opt-in */}
          {isPioneerEligible && (
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/50 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={markAsPioneer}
                onChange={(e) => setMarkAsPioneer(e.target.checked)}
                className="mt-0.5 rounded border-slate-600 bg-slate-950 text-amber-400 focus:ring-amber-400"
              />
              <span className="text-[11px] text-slate-300 leading-relaxed">
                <strong className="text-amber-200 font-medium">
                  Record as explicit pioneer proposal
                </strong>{" "}
                — preserves a timestamped record that you independently
                identified potential here first within your universe.
              </span>
            </label>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                handingOffFocusRef.current = true;
                onOpenFullBuzz();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-slate-100 hover:bg-slate-800/80 cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Full Buzz Drawer
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl border border-slate-800 text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={exceedsLimit}
                data-testid="confirm-potential-submit"
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-xs font-semibold text-amber-100 disabled:opacity-40 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                Confirm Potential
              </button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
