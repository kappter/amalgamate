import React from "react";
import {
  BookOpen,
  Compass,
  History,
  Keyboard,
  Orbit,
  PauseCircle,
  Sailboat,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useMotion } from "@/contexts/MotionContext";
import { cn } from "@/lib/utils";

export type ObservatoryTab =
  | "encounter"
  | "history"
  | "passport"
  | "bank"
  | "demo";

interface ObservatoryHeaderProps {
  activeTab: ObservatoryTab;
  onSelectTab: (tab: ObservatoryTab) => void;
  onOpenShortcuts: () => void;
  historyCount: number;
  evaluationCount: number;
}

const NAV_ITEMS: Array<{
  id: ObservatoryTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "encounter", label: "Encounter", shortLabel: "Encounter", icon: Orbit },
  { id: "history", label: "History & Lineage", shortLabel: "History", icon: History },
  { id: "passport", label: "Passport", shortLabel: "Passport", icon: UserCheck },
  { id: "bank", label: "Concept Bank", shortLabel: "Bank", icon: BookOpen },
  { id: "demo", label: "Sailboat Demo", shortLabel: "Demo", icon: Sailboat },
];

export function ObservatoryHeader({
  activeTab,
  onSelectTab,
  onOpenShortcuts,
  historyCount,
  evaluationCount,
}: ObservatoryHeaderProps) {
  const { reducedMotion, toggleReducedMotion } = useMotion();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-400/15 bg-[#070b14]/88 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand Wordmark & Astrolabe Mark */}
        <button
          type="button"
          onClick={() => onSelectTab("encounter")}
          className="group flex items-center gap-3 text-left focus-visible:rounded-lg"
          aria-label="Amalgamator — Return to Encounter Observatory"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-300/35 bg-slate-900/90 shadow-[0_0_24px_-4px_rgba(229,181,103,0.45)]">
            <svg
              viewBox="0 0 36 36"
              className="h-7 w-7"
              aria-hidden="true"
            >
              <ellipse
                cx="18"
                cy="18"
                rx="13"
                ry="6"
                fill="none"
                stroke="#e5b567"
                strokeWidth="1.2"
                strokeOpacity="0.8"
                transform="rotate(-28 18 18)"
              />
              <ellipse
                cx="18"
                cy="18"
                rx="13"
                ry="6"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.1"
                strokeOpacity="0.65"
                transform="rotate(34 18 18)"
              />
              <circle cx="18" cy="18" r="2.8" fill="#e5b567" />
              <circle cx="9" cy="14" r="1.7" fill="#60a5fa" />
              <circle cx="27" cy="21" r="1.7" fill="#a78bfa" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-semibold tracking-tight text-slate-50 group-hover:text-amber-200 transition-colors">
                Amalgamator
              </span>
              <span className="font-mono-meta rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium tracking-wider text-amber-200 uppercase">
                M0
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Conditions of Discovery · Personal Observatory
            </p>
          </div>
        </button>

        {/* Primary Navigation */}
        <nav
          aria-label="Primary views"
          className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 md:order-2 md:w-auto md:pb-0"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badgeValue =
              item.id === "history" && historyCount > 0
                ? historyCount
                : item.id === "passport" && evaluationCount > 0
                  ? evaluationCount
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                  isActive
                    ? "border border-amber-300/35 bg-amber-300/12 text-amber-100 shadow-[inset_0_1px_0_rgba(229,181,103,0.18)]"
                    : "border border-transparent text-slate-300 hover:bg-slate-800/65 hover:text-slate-100"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-amber-300" : "text-slate-400"
                  )}
                />
                <span className="hidden lg:inline">{item.label}</span>
                <span className="lg:hidden">{item.shortLabel}</span>
                {badgeValue !== null && (
                  <span className="font-mono-meta ml-0.5 rounded-full bg-slate-800/90 px-1.5 py-0.2 text-[11px] text-slate-300">
                    {badgeValue}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Accessibility & Motion Utilities */}
        <div className="order-2 flex items-center gap-2 md:order-3">
          <button
            type="button"
            onClick={toggleReducedMotion}
            aria-pressed={reducedMotion}
            title={
              reducedMotion
                ? "Reduced motion enabled — click to restore subtle orbital animations"
                : "Subtle orbital animations active — click to reduce motion"
            }
            className={cn(
              "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
              reducedMotion
                ? "border-teal-400/35 bg-teal-400/10 text-teal-200"
                : "border-slate-400/20 bg-slate-900/70 text-slate-300 hover:border-slate-400/35 hover:text-slate-100"
            )}
          >
            {reducedMotion ? (
              <PauseCircle className="h-3.5 w-3.5 text-teal-300" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            )}
            <span className="hidden sm:inline">
              {reducedMotion ? "Motion: Reduced" : "Motion: Calm"}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-400/35 hover:text-slate-100"
          >
            <Keyboard className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-mono-meta hidden sm:inline">?</span>
          </button>
        </div>
      </div>

      {/* Subtle philosophical compass strip on narrow or first glance */}
      <div className="sr-only">
        <Compass /> Can we teach the conditions of discovery without prescribing
        what must be discovered?
      </div>
    </header>
  );
}
