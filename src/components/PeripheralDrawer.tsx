import React, { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface PeripheralDrawerProps {
  side: "left" | "right";
  open: boolean;
  title: string;
  subtitle?: string;
  handleLabel: string;
  handleBadge?: string | number | null;
  shortcutHint: string;
  onToggle: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Accessible slide-over peripheral drawer with a visible vertically centered
 * edge handle (D03, D04, docs/THE_DANCE.md).
 *
 * - Keeps child components mounted or lifted cleanly so form drafts survive
 *   drawer dismissal.
 * - Moves keyboard focus to the drawer header on open and restores focus to
 *   the edge handle when dismissed via Escape or Close.
 */
export function PeripheralDrawer({
  side,
  open,
  title,
  subtitle,
  handleLabel,
  handleBadge,
  shortcutHint,
  onToggle,
  onClose,
  children,
}: PeripheralDrawerProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const handleButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      // Shift focus gently to the drawer close button for keyboard & screen-reader users
      const timer = window.setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 40);
      wasOpenRef.current = true;
      return () => window.clearTimeout(timer);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      handleButtonRef.current?.focus();
    }
  }, [open]);

  const isLeft = side === "left";

  return (
    <>
      {/* Vertically centered peripheral edge handle */}
      <button
        ref={handleButtonRef}
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`peripheral-drawer-${side}`}
        aria-label={`${open ? "Close" : "Open"} ${title} (${shortcutHint})`}
        title={`${title} (${shortcutHint})`}
        className={cn(
          "fixed top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1.5 border border-slate-400/25 bg-[#0c1324]/92 px-1.5 py-3 text-slate-200 shadow-[0_8px_28px_-6px_rgba(0,0,0,0.8)] backdrop-blur-md transition-all hover:border-amber-300/55 hover:bg-slate-900 hover:text-amber-100 sm:px-2 sm:py-3.5",
          isLeft
            ? "left-0 rounded-r-2xl border-l-0"
            : "right-0 rounded-l-2xl border-r-0",
          open && "pointer-events-none opacity-0"
        )}
      >
        {isLeft ? (
          <ChevronRight className="h-4 w-4 text-amber-300" aria-hidden="true" />
        ) : (
          <ChevronLeft className="h-4 w-4 text-amber-300" aria-hidden="true" />
        )}
        <span className="[writing-mode:vertical-rl] text-[11px] font-semibold tracking-wider uppercase">
          {handleLabel}
        </span>
        {handleBadge !== null && handleBadge !== undefined && (
          <span className="font-mono-meta rounded-full border border-amber-300/35 bg-amber-300/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
            {handleBadge}
          </span>
        )}
      </button>

      {/* Subtle backdrop scrim when open */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px] transition-opacity duration-200",
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        )}
      />

      {/* Slide-over peripheral panel (kept mounted so draft input is never lost) */}
      <aside
        id={`peripheral-drawer-${side}`}
        role="region"
        aria-label={title}
        aria-hidden={!open}
        inert={!open ? true : undefined}
        className={cn(
          "fixed top-0 bottom-0 z-50 flex w-[min(92vw,440px)] flex-col border-slate-400/20 bg-[#090f1d]/97 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.92)] backdrop-blur-xl transition-transform duration-300 ease-out",
          isLeft ? "left-0 border-r" : "right-0 border-l",
          open
            ? "translate-x-0"
            : isLeft
              ? "-translate-x-full"
              : "translate-x-full"
        )}
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-400/15 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-medium text-slate-50">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <kbd className="font-mono-meta hidden rounded border border-slate-400/20 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline">
              Esc
            </kbd>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="rounded-lg border border-slate-400/20 bg-slate-900/80 p-1.5 text-slate-300 transition-colors hover:border-amber-300/45 hover:text-amber-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Drawer Body (overscroll-contain prevents fighting stage swipes) */}
        <div
          data-no-swipe="true"
          className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5"
        >
          {children}
        </div>
      </aside>
    </>
  );
}
