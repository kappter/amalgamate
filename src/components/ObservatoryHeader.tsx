import React from "react";
import {
  Bell,
  BookOpen,
  Compass,
  Globe2,
  History,
  Keyboard,
  Lock,
  Menu,
  Orbit,
  PauseCircle,
  Sailboat,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ResponsiveDisclosure } from "@/components/ResponsiveDisclosure";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import { useMotion } from "@/contexts/MotionContext";
import { ACOUSTIC_CUE_DESCRIPTORS } from "@/modules/audio/acousticSignatures";
import type { SharedActivityItem } from "@/modules/supabase/types";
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
  onOpenAuth: () => void;
  onOpenUniverses: () => void;
  onOpenActivityCenter: () => void;
  onInspectDiscoveryBlip?: (event: SharedActivityItem) => void;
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
  {
    id: "history",
    label: "History & Lineage",
    shortLabel: "History",
    icon: History,
  },
  { id: "passport", label: "Passport", shortLabel: "Passport", icon: UserCheck },
  { id: "bank", label: "Concept Bank", shortLabel: "Bank", icon: BookOpen },
  { id: "demo", label: "Sailboat Demo", shortLabel: "Demo", icon: Sailboat },
];

export function ObservatoryHeader({
  activeTab,
  onSelectTab,
  onOpenShortcuts,
  onOpenAuth,
  onOpenUniverses,
  onOpenActivityCenter,
  onInspectDiscoveryBlip,
  historyCount,
  evaluationCount,
}: ObservatoryHeaderProps) {
  const { reducedMotion, toggleReducedMotion } = useMotion();
  const {
    user,
    hasActiveSession,
    pendingEmailConfirmation,
    participationState,
    activeUniverse,
    unreadActivityCount,
    heartbeatStatus,
    audioEnabled,
    toggleAudioEnabled,
    latestDiscoveryBlip,
    dismissLatestDiscoveryBlip,
  } = useAuthUniverse();

  return (
    <header data-testid="observatory-header" className="observatory-header sticky top-0 z-40 border-b border-slate-400/15 bg-[#070b14]/88 backdrop-blur-md">
      <div className="header-shell mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:flex-nowrap">
        {/* Brand Wordmark & Astrolabe Mark */}
        <button
          type="button"
          onClick={() => onSelectTab("encounter")}
          className="header-brand group flex items-center gap-2.5 text-left focus-visible:rounded-lg"
          aria-label="Amalgamator — Return to Encounter Observatory"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-300/35 bg-slate-900/90 shadow-[0_0_24px_-4px_rgba(229,181,103,0.45)]">
            <svg viewBox="0 0 36 36" className="h-7 w-7" aria-hidden="true">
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
              <span className="font-display text-lg font-semibold tracking-tight text-slate-50 transition-colors group-hover:text-amber-200">
                Amalgamator
              </span>
              <span className="font-mono-meta rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium tracking-wider text-amber-200 uppercase">
                M1.3
              </span>
            </div>
            <p className="hidden whitespace-nowrap text-[11px] text-slate-400 sm:block">
              {activeUniverse
                ? `The Seed Engine · ${activeUniverse.name}`
                : "The Seed Engine · Living Observatory"}
            </p>
          </div>
        </button>

        <ResponsiveDisclosure
          className="header-disclosure"
          summaryClassName="mobile-nav-trigger"
          label="Navigation and observatory utilities"
          testId="mobile-navigation-toggle"
          dismissOnOutside
          summary={<Menu className="h-5 w-5" aria-hidden="true" />}
        >
        <div className="header-disclosed-content">
        {/* Primary Navigation */}
        <nav
          aria-label="Primary views"
          className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:pb-0"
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
                onClick={(event) => {
                  onSelectTab(item.id);
                  if (window.innerWidth < 640) {
                    const details = event.currentTarget.closest("details");
                    if (details) {
                      details.open = false;
                      details.querySelector("summary")?.focus();
                    }
                  }
                }}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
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
                <span className="hidden 2xl:inline">{item.label}</span>
                <span className="2xl:hidden">{item.shortLabel}</span>
                {badgeValue !== null && (
                  <span className="font-mono-meta ml-0.5 rounded-full bg-slate-800/90 px-1.5 py-0.2 text-[11px] text-slate-300">
                    {badgeValue}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Milestone 1 Ecosystem, Buzz & Accessibility Utilities */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 lg:order-3">
          {/* Active Universe Switcher */}
          <button
            type="button"
            onClick={onOpenUniverses}
            aria-label="Switch between Personal Local Universe and Shared Universes"
            title="Switch between Personal Local Universe and Shared Universes"
            className={cn(
              "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
              activeUniverse
                ? "border-sky-400/40 bg-sky-400/12 text-sky-100 hover:bg-sky-400/20"
                : "border-slate-400/20 bg-slate-900/70 text-slate-300 hover:border-slate-400/35 hover:text-slate-100"
            )}
          >
            {activeUniverse ? (
              <Globe2 className="h-3.5 w-3.5 text-sky-300" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-amber-300/90" />
            )}
            <span className="header-universe-name max-w-[115px] sm:inline">
              {activeUniverse ? activeUniverse.name : "Local"}
            </span>
          </button>

          {/* The Buzz Activity Center Bell */}
          {/* Optional Acoustic Signatures Toggle (Default OFF, B03) */}
          <button
            type="button"
            onClick={() => {
              toggleAudioEnabled().catch(() => {});
            }}
            aria-pressed={audioEnabled}
            aria-label={
              audioEnabled
                ? "Acoustic discovery tones enabled — click to mute"
                : "Acoustic discovery tones muted (default off) — click to enable"
            }
            title={
              audioEnabled
                ? "Discovery soundscape: ON (Recognition, Convergence, Birth tones)"
                : "Discovery soundscape: OFF (default) — click to enable synthesized tones"
            }
            className={cn(
              "flex items-center justify-center rounded-lg border p-1.5 text-xs transition-colors",
              audioEnabled
                ? "border-amber-300/45 bg-amber-300/14 text-amber-200"
                : "border-slate-400/20 bg-slate-900/70 text-slate-400 hover:border-slate-400/35 hover:text-slate-200"
            )}
          >
            {audioEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Upper-Right Discovery Blip & Activity Center Bell (B02 + B03) */}
          <button
            type="button"
            onClick={onOpenActivityCenter}
            aria-label="Open Activity Center"
            title={
              activeUniverse
                ? `The Buzz — Shared Activity Center (${heartbeatStatus === "live" ? "Realtime live" : "10s heartbeat"})`
                : "The Buzz — Activity Center & Soundscape"
            }
            className={cn(
              "relative flex items-center justify-center rounded-lg border p-1.5 text-xs transition-colors",
              latestDiscoveryBlip?.cue === "birth"
                ? "border-emerald-400/60 bg-emerald-500/18 text-emerald-100 shadow-[0_0_16px_-3px_rgba(52,211,153,0.65)]"
                : latestDiscoveryBlip?.cue === "convergence"
                  ? "border-sky-400/55 bg-sky-400/18 text-sky-100 shadow-[0_0_16px_-3px_rgba(56,189,248,0.55)]"
                  : unreadActivityCount > 0
                    ? "border-amber-300/45 bg-amber-300/14 text-amber-100"
                    : "border-slate-400/20 bg-slate-900/70 text-slate-300 hover:border-slate-400/35 hover:text-slate-100"
            )}
          >
            <Bell className="h-3.5 w-3.5" />
            {activeUniverse && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute bottom-0.5 left-0.5 h-1.5 w-1.5 rounded-full",
                  heartbeatStatus === "live" ? "bg-emerald-400" : "bg-sky-400"
                )}
              />
            )}
            {unreadActivityCount > 0 && (
              <span className="font-mono-meta absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950">
                {unreadActivityCount}
              </span>
            )}
          </button>

          {/* Identity / Sign In Control */}
          <button
            type="button"
            onClick={onOpenAuth}
            aria-label="Identity & Participation (Local, Guest, or Registered)"
            title="Identity & Participation (Local, Guest, or Registered)"
            className={cn(
              "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
              hasActiveSession && participationState === "registered"
                ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
                : hasActiveSession && participationState === "anonymous_authenticated"
                  ? "border-sky-400/35 bg-sky-400/10 text-sky-200"
                  : pendingEmailConfirmation
                    ? "border-amber-300/45 bg-amber-300/12 text-amber-100"
                    : "border-slate-400/20 bg-slate-900/70 text-slate-300 hover:border-slate-400/35 hover:text-slate-100"
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="header-account-name max-w-[90px] lg:inline">
              {hasActiveSession && user
                ? user.displayName
                : pendingEmailConfirmation
                  ? "Confirm Email"
                  : "Sign In"}
            </span>
          </button>

          {/* Motion Toggle */}
          <button
            type="button"
            onClick={toggleReducedMotion}
            aria-pressed={reducedMotion}
            aria-label={reducedMotion ? "Restore living orbital motion" : "Pause living orbital motion"}
            title={
              reducedMotion
                ? "Reduced motion enabled — click to restore living orbital motion"
                : "Living orbital motion active — click to pause motion"
            }
            className={cn(
              "flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors",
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
            <span className="hidden xl:inline">
              {reducedMotion ? "Static" : "Living"}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="flex items-center gap-1 rounded-lg border border-slate-400/20 bg-slate-900/70 px-2 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-400/35 hover:text-slate-100"
          >
            <Keyboard className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-mono-meta hidden sm:inline">?</span>
          </button>
        </div>
        </div>
        </ResponsiveDisclosure>
      </div>

      <div className="sr-only">
        <Compass /> Can we teach the conditions of discovery without prescribing
        what must be discovered?
      </div>

      {/* Workstream B03: Non-intrusive Upper-Right Discovery Blip Toast (Visual equivalent for all cues; never reveals peer verdicts) */}
      {latestDiscoveryBlip && activeUniverse && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto fixed top-16 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-amber-300/35 bg-[#0c1426]/95 p-3 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    latestDiscoveryBlip.cue === "birth"
                      ? "bg-emerald-400"
                      : latestDiscoveryBlip.cue === "convergence"
                        ? "bg-sky-400"
                        : "bg-amber-300"
                  )}
                />
                <span className="font-mono-meta text-[10px] font-semibold tracking-wider text-amber-200 uppercase">
                  {latestDiscoveryBlip.cue !== "silent"
                    ? ACOUSTIC_CUE_DESCRIPTORS[latestDiscoveryBlip.cue].visualBadgeText
                    : "Universe Activity"}
                </span>
              </div>
              <p className="text-xs leading-snug text-slate-100">
                {latestDiscoveryBlip.event.summary ||
                  "New discovery activity in your universe."}
              </p>
              {latestDiscoveryBlip.event.targetMasked && (
                <p className="text-[11px] leading-snug text-slate-400">
                  Universe-level signal — configuration identity stays concealed
                  until your independent evaluation.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={dismissLatestDiscoveryBlip}
              aria-label="Dismiss discovery notification"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2.5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismissLatestDiscoveryBlip}
              className="rounded-lg border border-slate-400/20 px-2.5 py-1 text-[11px] text-slate-300 hover:text-slate-100"
            >
              Later
            </button>
            {onInspectDiscoveryBlip &&
              (latestDiscoveryBlip.event.amalgamationId ||
                latestDiscoveryBlip.event.canonicalConceptKey) && (
                <button
                  type="button"
                  onClick={() => {
                    const ev = latestDiscoveryBlip.event;
                    dismissLatestDiscoveryBlip();
                    onInspectDiscoveryBlip(ev);
                  }}
                  className="rounded-lg border border-amber-300/45 bg-amber-300/18 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-300/25"
                >
                  Open amalgamation
                </button>
              )}
          </div>
        </div>
      )}
    </header>
  );
}
