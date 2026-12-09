import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Anchor,
  CheckCircle2,
  Eye,
  CircleHelp,
  LayoutGrid,
  Orbit,
  Pause,
  Play,
  Plus,
  Tag,
} from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useMotion } from "@/contexts/MotionContext";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { ConstituentIdentityChip, ConstituentLockButton, useConstituentPresentations } from "@/components/ConstituentIdentityControls";
import {
  DIFFICULTY_LABELS,
  getDisciplineMeta,
} from "@/modules/concept-banks";
import { computeLivingOrbFrames } from "@/modules/dance/livingCanvas";
import { getRoleMeta } from "@/modules/lineage";
import type { Concept, Constituent } from "@/modules/types";
import { cn } from "@/lib/utils";

interface OrbitalStageProps {
  constituents: readonly Constituent[];
  catalog: Map<string, Concept>;
  selectedConceptId: string | null;
  investigatedIds: readonly string[];
  onSelectConcept: (conceptId: string) => void;
  onOpenAccretion?: () => void;
  onChooseAccretion?: () => void;
  versionLabel: string;
  modeLabel: string;
  focusDisciplineLabel?: string;
  accretionReason?: string;
  addedConceptId?: string;
  readOnlyDemo?: boolean;
  /** Enables spacious Milestone 0.1 / Milestone 1 ("The Dance") contemplation presentation */
  immersive?: boolean;
  /** Optional compact Activity Strip rendered along the bottom of the stage (D05 / Workstream F) */
  activityStrip?: React.ReactNode;
  layoutControls?: React.ReactNode;
  returnControl?: React.ReactNode;
  /**
   * Workstream B05: Proposed or accepted concept name — the SOLE additional
   * conceptual content permitted within the live contemplation canvas.
   * Never displays percentages, rankings, comments, or admin controls.
   */
  canvasConceptName?: {
    name: string;
    status: "proposed" | "born";
  } | null;
}

// Deterministic subtle background starfield coordinates
const STARFIELD = [
  { x: 8, y: 14, r: 0.9, o: 0.45 },
  { x: 16, y: 78, r: 1.1, o: 0.35 },
  { x: 23, y: 26, r: 0.8, o: 0.5 },
  { x: 34, y: 86, r: 1.0, o: 0.4 },
  { x: 42, y: 12, r: 0.85, o: 0.35 },
  { x: 58, y: 89, r: 1.1, o: 0.45 },
  { x: 67, y: 16, r: 0.9, o: 0.42 },
  { x: 82, y: 24, r: 1.2, o: 0.5 },
  { x: 91, y: 68, r: 0.9, o: 0.38 },
  { x: 11, y: 48, r: 0.8, o: 0.35 },
  { x: 88, y: 42, r: 0.85, o: 0.42 },
  { x: 49, y: 74, r: 0.75, o: 0.3 },
  { x: 76, y: 83, r: 0.95, o: 0.38 },
  { x: 29, y: 11, r: 0.8, o: 0.35 },
];

export function OrbitalStage({
  constituents,
  catalog,
  selectedConceptId,
  investigatedIds,
  onSelectConcept,
  onOpenAccretion,
  onChooseAccretion,
  versionLabel,
  modeLabel,
  focusDisciplineLabel,
  accretionReason,
  addedConceptId,
  readOnlyDemo = false,
  immersive = false,
  activityStrip,
  layoutControls,
  returnControl,
  canvasConceptName = null,
}: OrbitalStageProps) {
  const { reducedMotion, toggleReducedMotion } = useMotion();
  const { activeConstituentIdentities, lockedConceptIds, toggleConstituentLock, channelPalette, setChannelColor, resetChannelPalette, identityStorageWarning } = useAmalgamator();
  const [viewMode, setViewMode] = useState<"orbital" | "structured">("orbital");
  const [showDisciplineLabels, setShowDisciplineLabels] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [compactViewport, setCompactViewport] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  // Track compact mobile viewport for clean non-clipping orbital margins
  useEffect(() => {
    const onResize = () => setCompactViewport(window.innerWidth < 640);
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Living Canvas choreography loop (~30fps throttled state updates for buttery
  // smooth organic morphing & orbital travel with minimal CPU overhead)
  useEffect(() => {
    if (viewMode !== "orbital" || reducedMotion) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameRef.current = null;
      return;
    }

    let accumulator = 0;
    const step = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dtMs = Math.min(100, now - lastFrameRef.current);
      lastFrameRef.current = now;
      accumulator += dtMs;

      // Update at ~30fps (33ms) — ultra smooth for slow contemplative drift
      if (accumulator >= 33) {
        const deltaSec = accumulator / 1000;
        accumulator = 0;
        setElapsedSec((prev) => prev + deltaSec);
      }

      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameRef.current = null;
    };
  }, [viewMode, reducedMotion]);

  const investigatedSet = useMemo(
    () => new Set(investigatedIds),
    [investigatedIds]
  );

  const resolvedItems = useMemo(() => {
    return constituents
      .map((constituent) => {
        const concept = catalog.get(constituent.conceptId);
        if (!concept) return null;
        return {
          constituent,
          concept,
          isAdded: Boolean(
            addedConceptId && constituent.conceptId === addedConceptId
          ),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [constituents, catalog, addedConceptId]);

  const conceptIds = useMemo(
    () => resolvedItems.map((item) => item.concept.id),
    [resolvedItems]
  );

  const presentations = useConstituentPresentations(conceptIds, activeConstituentIdentities, channelPalette, readOnlyDemo);

  const frames = useMemo(
    () =>
      computeLivingOrbFrames(conceptIds, elapsedSec, {
        immersive,
        reducedMotion,
        compactViewport,
      }),
    [conceptIds, elapsedSec, immersive, reducedMotion, compactViewport]
  );

  const bodies = useMemo(
    () =>
      resolvedItems.map((item, idx) => ({
        ...item,
        frame: frames[idx],
      })),
    [resolvedItems, frames]
  );

  // Dynamic proximity filaments follow the live drifting orbs
  const connectionPairs = useMemo(() => {
    const pairs: Array<{
      ax: number;
      ay: number;
      bx: number;
      by: number;
      proximityOpacity: number;
      involvesAdded: boolean;
    }> = [];
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i].frame;
        const b = bodies[j].frame;
        if (!a || !b) continue;
        const dist = Math.hypot(b.xPct - a.xPct, b.yPct - a.yPct);
        // Subtle ambient brightness shift purely from spatial proximity in the Dance
        const closeness = Math.max(0, Math.min(1, 1 - (dist - 24) / 48));
        pairs.push({
          ax: a.xPct,
          ay: a.yPct,
          bx: b.xPct,
          by: b.yPct,
          proximityOpacity: 0.16 + closeness * 0.28,
          involvesAdded: bodies[i].isAdded || bodies[j].isAdded,
        });
      }
    }
    return pairs;
  }, [bodies]);

  const uninspectedCount = bodies.filter(
    (b) => !investigatedSet.has(b.concept.id)
  ).length;

  const isCrowded = bodies.length >= 4;

  // Responsive organic orb footprint (never rectangular; scales gracefully on phone/tablet/desktop)
  const orbDimensionClass = immersive
    ? isCrowded
      ? "h-[132px] w-[142px] sm:h-[164px] sm:w-[178px] lg:h-[184px] lg:w-[200px]"
      : bodies.length === 3
        ? "h-[146px] w-[158px] sm:h-[192px] sm:w-[210px] lg:h-[218px] lg:w-[238px]"
        : "h-[166px] w-[178px] sm:h-[218px] sm:w-[236px] lg:h-[252px] lg:w-[274px] xl:h-[268px] xl:w-[292px]"
    : isCrowded
      ? "h-[126px] w-[138px] sm:h-[150px] sm:w-[164px]"
      : "h-[148px] w-[160px] sm:h-[178px] sm:w-[194px]";

  const telemetry = (
<div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-meta rounded-md border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-xs font-medium text-amber-200">
            {versionLabel}
          </span>
          <span className="rounded-md border border-slate-400/20 bg-slate-900/70 px-2 py-0.5 text-xs font-medium text-slate-300">
            {modeLabel}
            {focusDisciplineLabel ? ` · ${focusDisciplineLabel}` : ""}
          </span>
          <span className="font-mono-meta text-xs text-slate-400">
            {bodies.length} {bodies.length === 1 ? "concept" : "concepts"}
          </span>
        </div>
  );
  const labelControls = (
<button
            type="button"
            onClick={() => setShowDisciplineLabels((prev) => !prev)}
            aria-pressed={showDisciplineLabels}
            aria-label={showDisciplineLabels ? "Hide discipline labels" : "Show discipline labels"}
            title={
              showDisciplineLabels
                ? "Hide discipline labels on the canvas for pure concept contemplation"
                : "Show discipline labels on the canvas"
            }
            className={cn(
              "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
              showDisciplineLabels
                ? "border-slate-400/20 bg-slate-900/75 text-slate-300 hover:text-slate-100"
                : "border-amber-300/35 bg-amber-300/10 text-amber-200"
            )}
          >
            <Tag className="h-3 w-3" />
            <span className="hidden sm:inline">
              {showDisciplineLabels ? "Labels: On" : "Labels: Pure"}
            </span>
          </button>
  );
  const presentationControls = (
<div
            role="group"
            aria-label="Encounter presentation mode"
            className="inline-flex rounded-lg border border-slate-400/20 bg-slate-950/70 p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode("orbital")}
              aria-pressed={viewMode === "orbital"}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "orbital"
                  ? "bg-slate-800 text-amber-100"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <Orbit className="h-3.5 w-3.5" />
              <span>Orbital</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("structured")}
              aria-pressed={viewMode === "structured"}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "structured"
                  ? "bg-slate-800 text-amber-100"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Stacked</span>
            </button>
          </div>
  );

  return (
    <section
      aria-label="Conceptual Encounter Stage"
      data-testid="encounter-stage"
      className={cn(
        "celestial-panel relative flex flex-col overflow-hidden rounded-2xl",
        immersive && "border-slate-400/18"
      )}
    >
      {/* Stable phone row; telemetry and longer settings are progressively disclosed. */}
      <div data-testid="stage-toolbar" data-no-swipe="true" className="stage-toolbar flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/12 px-4 py-2 sm:px-5">
        <div className="hidden sm:block">{telemetry}</div>
        <div className="stage-actions flex flex-wrap items-center gap-2">
          {layoutControls}
          {/* Explicit Stage Motion Control (Workstream A) */}
          {viewMode === "orbital" && (
            <button
              type="button"
              onClick={toggleReducedMotion}
              aria-pressed={!reducedMotion}
              aria-label={reducedMotion ? "Resume living orbital Dance motion" : "Pause living orbital Dance motion"}
              data-testid="stage-motion"
              title={
                reducedMotion
                  ? "Resume living orbital Dance motion"
                  : "Pause living orbital Dance motion"
              }
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                reducedMotion
                  ? "border-amber-300/40 bg-amber-300/12 text-amber-200"
                  : "border-slate-400/20 bg-slate-900/75 text-slate-300 hover:text-slate-100"
              )}
            >
              {reducedMotion ? (
                <Play className="h-3 w-3" />
              ) : (
                <Pause className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">
                {reducedMotion ? "Static" : "Living"}
              </span>
            </button>
          )}
          {!compactViewport && <>{labelControls}{presentationControls}</>}
          {onOpenAccretion && !readOnlyDemo && (
            <button
              type="button"
              onClick={onOpenAccretion}
              aria-label="Add entity from Channel A bank"
              title="Add one random eligible entity from the Channel A bank or branch; preserve every constituent"
              data-testid="add-from-left-bank"
              className="flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-100 transition-colors hover:border-violet-300/65 hover:bg-violet-500/25"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Introduce concept</span>
            </button>
          )}
          <Dialog>
            <DialogTrigger asChild>
              <button type="button" data-testid="stage-help-toggle" aria-label="Stage help and presentation settings" title="Stage help and presentation settings" className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-400/20 bg-slate-900/75 px-2.5 py-1 text-xs text-slate-300">
                <CircleHelp className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Help</span>
              </button>
            </DialogTrigger>
            <DialogContent data-testid="stage-help-dialog" data-no-swipe="true" className="stage-help-dialog max-h-[85dvh] overflow-y-auto overscroll-contain bg-[#0d1527] text-slate-100">
              <DialogHeader className="pr-8 text-left">
                <DialogTitle>Encounter stage</DialogTitle>
                <DialogDescription>Investigate independently. Proximity invites interrogation, not forced connections.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm text-slate-300">
                {compactViewport && telemetry}
                <p>Tap any orb to investigate its definition. Use the edge handles or swipe horizontally for Investigation and Evaluation. Swipe up, or select Potential, to open a confirmation.</p>
                <p>The identity of a term travels with it. Channel A and Channel B describe exploration identity, never an orb’s screen position. Identifiers such as A1 and B1 stay with their constituents as they move.</p>
                <p>The Compass broadens or deepens scope, replaces an unlocked Channel A or B constituent, or explores another encounter. Individual locks preserve specific constituents, including accreted concepts. Drift ignores source filters but respects every individual lock.</p>
                <p>Keyboard shortcuts: Alt+Left replaces Channel A; Alt+Right replaces Channel B. Shift+L toggles A1; Shift+R toggles B1. After replacement, these lock shortcuts target the earliest surviving member of their channel, identified on the button. Alt+Up broadens, Alt+Down deepens, and N explores.</p>
                <p>{uninspectedCount > 0 ? `${uninspectedCount} ${uninspectedCount === 1 ? "concept has" : "concepts have"} not yet been inspected. Review each definition before evaluating.` : "All concepts in this configuration have been inspected. What becomes possible—or stays separate—in proximity?"}</p>
                {compactViewport && <div className="flex flex-wrap items-center gap-2" aria-label="Canvas settings">{labelControls}{presentationControls}</div>}
                {accretionReason && <p><strong className="text-violet-200">Accretion rationale: </strong>{accretionReason}</p>}
                {onChooseAccretion && !readOnlyDemo && (
                  <div className="space-y-2">
                    <p>The + adds one random eligible entity from your Channel A bank or branch, retaining every current constituent regardless of lock status. No rationale is required.</p>
                    <DialogClose asChild>
                      <button type="button" data-testid="choose-from-left-bank" onClick={onChooseAccretion} className="inline-flex items-center gap-2 rounded-lg border border-violet-400/40 bg-violet-500/15 px-3 py-2 text-violet-100">Choose an entity…</button>
                    </DialogClose>
                  </div>
                )}
                {!readOnlyDemo && (
                  <fieldset className="space-y-3 rounded-xl border border-slate-400/20 bg-slate-950/50 p-3">
                    <legend className="px-1 font-medium text-slate-100">Channel colors · Skyline Genesis</legend>
                    <p className="text-xs leading-relaxed">Skyline Genesis commemorates Skyline High School, the project’s educational birthplace. Its defaults are proposed Skyline-inspired colors, not verified official school colors.</p>
                    <div className="grid grid-cols-2 gap-3">
                      {(["A", "B"] as const).map((channel) => (
                        <label key={channel} className="channel-color-control flex min-w-0 flex-col gap-1.5">
                          <span className="font-medium text-slate-100">Channel {channel}</span>
                          <input type="color" aria-label={`Channel ${channel} color`} data-testid={`channel-color-${channel}`} value={channelPalette[channel]} onChange={(event) => setChannelColor(channel, event.target.value)} />
                          <span className="font-mono-meta text-xs text-slate-300">{channelPalette[channel]}</span>
                        </label>
                      ))}
                    </div>
                    <button type="button" data-testid="reset-channel-palette" onClick={resetChannelPalette} className="rounded-lg border border-slate-400/25 bg-slate-900 px-3 py-2 text-xs text-slate-100">Reset Skyline Genesis colors</button>
                    <p className="text-xs">Colors are saved locally for this participant. Palette changes do not change concepts, source provenance or encounter history.</p>
                    {identityStorageWarning && <p role="status" className="text-xs text-amber-100">{identityStorageWarning}</p>}
                  </fieldset>
                )}
                <section data-testid="identity-ledger" aria-label="Constituent identity ledger" className="space-y-3">
                  <h3 className="font-medium text-slate-100">Constituent identities</h3>
                  <p className="text-xs">This stationary list offers the same inspection and individual locks when moving bodies overlap. Source provenance records the original introduction, separately from current channel filters.</p>
                  <ul className="space-y-2">
                    {bodies.map(({ concept }) => {
                      const identity = presentations.get(concept.id)!;
                      const locked = !readOnlyDemo && lockedConceptIds.has(concept.id);
                      return (
                        <li key={concept.id} data-concept-id={concept.id} data-identity-label={identity.label} data-channel={identity.channel ?? "neutral"} className="identity-ledger-row flex items-start gap-2 rounded-xl border border-slate-400/20 bg-slate-950/60 p-2" style={{ "--channel-accent": identity.accent } as React.CSSProperties}>
                          <div className="min-w-0 flex-1">
                            <ConstituentIdentityChip identity={identity} locked={locked} />
                            <DialogClose asChild>
                              <button type="button" onClick={() => onSelectConcept(concept.id)} aria-label={`Inspect ${identity.label}: ${concept.name}`} className="identity-ledger-inspect mt-1 block w-full break-words rounded-lg text-left font-medium text-slate-50 underline decoration-slate-500 underline-offset-4">{concept.name}</button>
                            </DialogClose>
                            <p className="text-xs text-slate-300">{identity.channel ? `Channel ${identity.channel}` : "Illustration identifier"} · {locked ? "Locked" : "Unlocked"}</p>
                            <p className="mt-1 break-words text-xs text-slate-400">{identity.provenance}</p>
                            <p className="mt-1 text-xs text-slate-400">Discipline: {getDisciplineMeta(concept.discipline).label}</p>
                          </div>
                          {!readOnlyDemo && <ConstituentLockButton conceptId={concept.id} name={concept.name} identity={identity} locked={locked} onToggle={toggleConstituentLock} testId={`ledger-constituent-lock-${concept.id}`} />}
                        </li>
                      );
                    })}
                  </ul>
                </section>
                {returnControl}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Accretion Context Banner */}
      {accretionReason && (
        <div className="hidden sm:block border-b border-violet-400/15 bg-violet-500/8 px-4 py-2 text-xs text-violet-100 sm:px-5">
          <span className="font-semibold text-violet-200">
            Accretion rationale:{" "}
          </span>
          <span className="text-slate-200">{accretionReason}</span>
        </div>
      )}

      {/* VIEW 1: The Living Canvas — Organic, Luminous, Orbiting Conceptual Orbs */}
      {viewMode === "orbital" ? (
        <div
          data-living-canvas="true"
          data-motion-state={reducedMotion ? "static" : "living"}
          className={cn(
            "relative w-full flex-1 overflow-hidden bg-[radial-gradient(circle_at_50%_48%,rgba(28,44,82,0.58)_0%,rgba(8,12,24,0.97)_74%)]",
            immersive
              ? "min-h-[430px] sm:min-h-[540px] lg:min-h-[600px] xl:min-h-[640px]"
              : "min-h-[380px] sm:min-h-[440px]"
          )}
        >
          {/* Starfield, Quiet Astrolabe Rings, and Live Proximity Filaments */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {STARFIELD.map((star, idx) => (
              <circle
                key={idx}
                cx={star.x}
                cy={star.y}
                r={star.r * 0.22}
                fill="#e2e8f0"
                opacity={star.o}
                className={idx % 3 === 0 ? "animate-starlight-pulse" : undefined}
              />
            ))}

            <g className="animate-orbit-ring" opacity="0.14">
              <ellipse
                cx="50"
                cy="50"
                rx="38"
                ry="34"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="0.16"
                strokeDasharray="1.2 2.2"
              />
            </g>
            <g className="animate-orbit-ring-reverse" opacity="0.12">
              <ellipse
                cx="50"
                cy="50"
                rx="23"
                ry="20"
                fill="none"
                stroke="#e5b567"
                strokeWidth="0.14"
                strokeDasharray="0.7 1.8"
              />
            </g>

            {/* Live proximity filaments following orbiting bodies */}
            {connectionPairs.map((pair, idx) => {
              const mx = (pair.ax + pair.bx) / 2;
              const my = (pair.ay + pair.by) / 2;
              const cx = mx + (50 - mx) * 0.22;
              const cy = my + (50 - my) * 0.22;
              return (
                <path
                  key={idx}
                  d={`M ${pair.ax.toFixed(2)} ${pair.ay.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${pair.bx.toFixed(2)} ${pair.by.toFixed(2)}`}
                  fill="none"
                  stroke={pair.involvesAdded ? "#a78bfa" : "#e5b567"}
                  strokeWidth={pair.involvesAdded ? "0.32" : "0.22"}
                  strokeOpacity={pair.proximityOpacity.toFixed(2)}
                  strokeDasharray={pair.involvesAdded ? "none" : "1.1 1.4"}
                />
              );
            })}
          </svg>

          {/* Subtle barycenter point — the contemplative space between ideas */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          >
            <div className="animate-dance-halo h-3.5 w-3.5 rounded-full border border-amber-300/30 bg-amber-300/12 shadow-[0_0_28px_rgba(229,181,103,0.45)]" />
          </div>

          {/* Workstream B05: Proposed or Accepted Name Crest — sole additional conceptual content on the live canvas */}
          {canvasConceptName && (
            <div
              data-canvas-proposed-name="true"
              className="pointer-events-none absolute top-3.5 right-4 left-4 z-20 flex justify-center"
            >
              <div
                className={cn(
                  "max-w-md rounded-full border px-4 py-1 text-center backdrop-blur-md",
                  canvasConceptName.status === "born"
                    ? "border-emerald-300/45 bg-emerald-950/55 text-emerald-100 shadow-[0_0_24px_-6px_rgba(52,211,153,0.5)]"
                    : "border-amber-300/35 bg-slate-950/60 text-amber-100 shadow-[0_0_24px_-6px_rgba(229,181,103,0.4)]"
                )}
              >
                <span className="font-display text-sm font-medium tracking-wide sm:text-base">
                  {canvasConceptName.name}
                </span>
              </div>
            </div>
          )}

          {/* Organic, Luminous, Morphing Conceptual Orbs */}
          {bodies.map(({ constituent, concept, isAdded, frame }) => {
            if (!frame) return null;
            const discipline = getDisciplineMeta(concept.discipline);
            const roleMeta = getRoleMeta(constituent.role);
            const isSelected = selectedConceptId === concept.id;
            const isInvestigated = investigatedSet.has(concept.id);
            const identity = presentations.get(concept.id)!;
            const locked = !readOnlyDemo && lockedConceptIds.has(concept.id);
            const safeGradId = `orb-grad-${concept.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

            return (
              <div
                key={concept.id}
                data-concept-orb={concept.id}
                data-identity-label={identity.label}
                data-channel={identity.channel ?? "neutral"}
                data-locked={locked}
                data-selected={isSelected}
                style={{
                  left: `${frame.xPct.toFixed(3)}%`,
                  top: `${frame.yPct.toFixed(3)}%`,
                  transform: `translate(-50%, -50%) scale(${frame.scale.toFixed(4)})`,
                  "--channel-accent": identity.accent,
                } as React.CSSProperties}
                className="constituent-orb-wrapper absolute will-change-transform"
              >
                <button
                  type="button"
                  onClick={() => onSelectConcept(concept.id)}
                  aria-pressed={isSelected}
                  aria-label={`${identity.label}: ${concept.name}${identity.channel ? `, Channel ${identity.channel}` : ", illustration identifier"}, ${discipline.label}${roleMeta ? `, role: ${roleMeta.label}` : ""}${locked ? ", locked" : ", unlocked"}${isInvestigated ? ", investigated" : ", select to inspect definition"}`}
                  className={cn(
                    "constituent-inspect group relative flex flex-col items-center justify-center border-0 bg-transparent p-4 text-center sm:p-6",
                    orbDimensionClass
                  )}
                >
                  {/* Multi-layer Organic Luminous SVG Membrane (NEVER rectangular, NEVER perfect circle) */}
                  <svg
                    viewBox="0 0 200 200"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                  >
                    <defs>
                      <radialGradient
                        id={safeGradId}
                        cx="42%"
                        cy="36%"
                        r="68%"
                      >
                        <stop
                          offset="0%"
                          stopColor={identity.accent}
                          stopOpacity={isSelected ? "0.34" : "0.24"}
                        />
                        <stop
                          offset="56%"
                          stopColor="#0d172c"
                          stopOpacity="0.90"
                        />
                        <stop
                          offset="100%"
                          stopColor="#070d1b"
                          stopOpacity="0.96"
                        />
                      </radialGradient>
                    </defs>

                    {/* Soft Ambient Plasma Aura */}
                    <path
                      d={frame.outerPath}
                      fill={identity.accent}
                      fillOpacity={isSelected ? 0.16 : 0.09}
                      style={{ filter: "blur(16px)" }}
                    />

                    {/* Primary Morphing Organic Membrane */}
                    <path
                      d={frame.outerPath}
                      fill={`url(#${safeGradId})`}
                      stroke={identity.accent}
                      strokeOpacity={isSelected ? 0.85 : 0.48}
                      strokeWidth={isSelected ? 2.1 : 1.35}
                      className="transition-colors duration-300"
                    />

                    {isSelected && <path d={frame.outerPath} fill="none" stroke="#f8fafc" strokeWidth="1.4" strokeDasharray="5 4" />}

                    {/* Secondary Inner Organic Counter-Flow Layer */}
                    <path
                      d={frame.innerPath}
                      fill={identity.accent}
                      fillOpacity={isSelected ? 0.11 : 0.07}
                      stroke={identity.accent}
                      strokeOpacity="0.22"
                      strokeWidth="0.9"
                    />
                  </svg>

                  {/* Upright, High-Contrast Concept Label & Readable Discipline Subtitle */}
                  <div className="relative z-10 flex max-w-[82%] flex-col items-center justify-center">
                    <div className="relative mb-1.5 flex items-center justify-center">
                      <ConstituentIdentityChip identity={identity} locked={locked} />
                      {isInvestigated && (
                        <CheckCircle2
                          className="absolute -top-1.5 -right-3.5 h-3.5 w-3.5 text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <span
                      className={cn(
                        "font-display max-w-full break-words font-medium text-slate-50 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]",
                        immersive
                          ? isCrowded
                            ? "text-sm leading-snug sm:text-base lg:text-lg"
                            : "text-base leading-snug sm:text-xl lg:text-2xl"
                          : "text-sm leading-tight sm:text-base"
                      )}
                    >
                      {concept.name}
                    </span>

                    {showDisciplineLabels && (
                      <span
                        className="mt-1 rounded-full bg-slate-950/65 px-2 py-0.5 text-[11px] font-medium backdrop-blur-xs sm:text-xs"
                        style={{ color: discipline.accentHex }}
                      >
                        {discipline.shortLabel}
                      </span>
                    )}

                    {(constituent.anchored || roleMeta || isAdded) && (
                      <div className="mt-1.5 flex flex-wrap justify-center gap-1">
                        {constituent.anchored && (
                          <span className="constituent-focus-chip inline-flex items-center gap-1 rounded-full border bg-slate-950/80 px-2 py-0.5 text-[10px] font-medium text-slate-100">
                            <Anchor className="h-2.5 w-2.5" />
                            Focused
                          </span>
                        )}
                        {roleMeta && (
                          <span className="rounded-full border border-violet-400/35 bg-violet-500/18 px-2 py-0.5 text-[10px] font-medium text-violet-200">
                            {roleMeta.label}
                          </span>
                        )}
                        {isAdded && !roleMeta && (
                          <span className="rounded-full border border-violet-400/35 bg-violet-500/18 px-2 py-0.5 text-[10px] font-medium text-violet-200">
                            Accreted
                          </span>
                        )}
                      </div>
                    )}

                    {!immersive && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-slate-400 group-hover:text-amber-200">
                        <Eye className="h-2.5 w-2.5" />
                        {isSelected ? "Inspecting" : "Inspect"}
                      </span>
                    )}
                  </div>
                </button>
                {!readOnlyDemo && (
                  <ConstituentLockButton
                    conceptId={concept.id}
                    name={concept.name}
                    identity={identity}
                    locked={locked}
                    onToggle={toggleConstituentLock}
                    testId={`constituent-lock-${concept.id}`}
                    className="constituent-moving-lock"
                    style={{ transform: `scale(${45 / (44 * Number(frame.scale.toFixed(4)))})` }}
                  />
                )}
              </div>
            );
          })}

          {/* Whisper-quiet swipe/inspect hint in immersive mode */}
          {immersive && (
            <div className="pointer-events-none absolute right-4 bottom-3 left-4 hidden sm:flex items-center justify-center">
              <p className="rounded-full border border-slate-400/12 bg-slate-950/65 px-3 py-1 text-center text-[11px] text-slate-400 backdrop-blur-sm">
                Tap any orb to investigate · Use edge handles or swipe for
                Investigation &amp; Evaluation
              </p>
            </div>
          )}
        </div>
      ) : (
        /* VIEW 2: Stacked / Structured Accessible Text Cards Alternative */
        <div
          className={cn(
            "grid flex-1 gap-3 p-4 sm:grid-cols-2 sm:p-5",
            immersive && "min-h-[380px] content-start"
          )}
        >
          {bodies.map(({ constituent, concept, isAdded }) => {
            const discipline = getDisciplineMeta(concept.discipline);
            const roleMeta = getRoleMeta(constituent.role);
            const isSelected = selectedConceptId === concept.id;
            const isInvestigated = investigatedSet.has(concept.id);
            const identity = presentations.get(concept.id)!;
            const locked = !readOnlyDemo && lockedConceptIds.has(concept.id);

            return (
              <div key={concept.id} data-identity-label={identity.label} data-channel={identity.channel ?? "neutral"} data-selected={isSelected} className="constituent-structured-card relative" style={{ "--channel-accent": identity.accent } as React.CSSProperties}>
              <button
                type="button"
                onClick={() => onSelectConcept(concept.id)}
                aria-pressed={isSelected}
                aria-label={`Inspect ${identity.label}: ${concept.name}${locked ? ", locked" : ", unlocked"}`}
                className={cn(
                  "constituent-inspect flex h-full w-full flex-col items-start rounded-xl border p-4 text-left transition-colors",
                  isSelected
                    ? "bg-slate-900/90"
                    : "border-slate-400/18 bg-slate-950/60 hover:border-slate-300/35 hover:bg-slate-900/75"
                )}
              >
                <ConstituentIdentityChip identity={identity} locked={locked} className="mb-2" />
                <div className="flex w-full items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: identity.accent }}
                      />
                      <span className="font-display break-words text-lg font-medium text-slate-50">
                        {concept.name}
                      </span>
                    </div>
                    {showDisciplineLabels && (
                      <p
                        className="mt-0.5 text-xs font-medium"
                        style={{ color: discipline.accentHex }}
                      >
                        {discipline.label} · {concept.subtopic}
                      </p>
                    )}
                  </div>
                  <span className="font-mono-meta shrink-0 rounded border border-slate-400/20 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {DIFFICULTY_LABELS[concept.difficulty]}
                  </span>
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                  {concept.definition}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {constituent.anchored && (
                    <span className="constituent-focus-chip inline-flex items-center gap-1 rounded-full border bg-slate-950/80 px-2 py-0.5 text-[11px] text-slate-100">
                      <Anchor className="h-3 w-3" />
                      Focused anchor
                    </span>
                  )}
                  {roleMeta && (
                    <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[11px] text-violet-200">
                      Role: {roleMeta.label}
                    </span>
                  )}
                  {isAdded && (
                    <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[11px] text-violet-200">
                      Introduced in this branch
                    </span>
                  )}
                  {isInvestigated && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      Investigated
                    </span>
                  )}
                </div>
              </button>
              {!readOnlyDemo && <ConstituentLockButton conceptId={concept.id} name={concept.name} identity={identity} locked={locked} onToggle={toggleConstituentLock} testId={`structured-constituent-lock-${concept.id}`} className="absolute top-2 right-2" />}
              </div>
            );
          })}
        </div>
      )}

      {/* Activity Strip (D05 / Workstream F) or calm fallback bar */}
      {activityStrip ? (
        activityStrip
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/12 bg-slate-950/55 px-4 py-2.5 text-xs text-slate-400 sm:px-5">
          <p>
            {readOnlyDemo ? (
              <span>
                Select any organic body above to inspect its role and definition
                in this illustration.
              </span>
            ) : uninspectedCount > 0 ? (
              <>
                <span className="font-medium text-amber-200">
                  {uninspectedCount}{" "}
                  {uninspectedCount === 1 ? "concept" : "concepts"} not yet
                  inspected.
                </span>{" "}
                Select each conceptual orb to review its definition before
                evaluating.
              </>
            ) : (
              <span>
                All concepts in this configuration have been inspected. What
                becomes possible—or stays separate—in proximity?
              </span>
            )}
          </p>
          <span className="font-mono-meta text-[11px] text-slate-500">
            Proximity invites interrogation, not forced connections
          </span>
        </div>
      )}
    </section>
  );
}
