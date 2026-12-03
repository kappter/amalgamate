import React, { useMemo, useState } from "react";
import {
  Anchor,
  CheckCircle2,
  Eye,
  LayoutGrid,
  Orbit,
  Plus,
  Tag,
} from "lucide-react";
import {
  DIFFICULTY_LABELS,
  getDisciplineMeta,
} from "@/modules/concept-banks";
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
  versionLabel: string;
  modeLabel: string;
  focusDisciplineLabel?: string;
  accretionReason?: string;
  addedConceptId?: string;
  readOnlyDemo?: boolean;
  /** Enables spacious Milestone 0.1 ("The Dance") contemplation presentation */
  immersive?: boolean;
  /** Optional compact Activity Strip rendered along the bottom of the stage (D05) */
  activityStrip?: React.ReactNode;
}

interface PositionedBody {
  constituent: Constituent;
  concept: Concept;
  /** Percentage coordinates within the 100x100 celestial stage */
  xPct: number;
  yPct: number;
  isAdded: boolean;
}

/**
 * Computes calm, non-overlapping orbital coordinates for k >= 2 conceptual bodies.
 * Scales smoothly from 2 orbs up to 6+ constituents while keeping room for organic drift.
 */
function computeBodyPositions(
  items: Array<{ constituent: Constituent; concept: Concept; isAdded: boolean }>,
  immersive: boolean
): PositionedBody[] {
  const count = items.length;
  if (count === 0) return [];

  if (count === 2) {
    return [
      { ...items[0], xPct: immersive ? 31 : 28, yPct: 50 },
      { ...items[1], xPct: immersive ? 69 : 72, yPct: 50 },
    ];
  }

  if (count === 3) {
    return [
      { ...items[0], xPct: 26, yPct: 62 },
      { ...items[1], xPct: 74, yPct: 62 },
      { ...items[2], xPct: 50, yPct: 25 },
    ];
  }

  if (count === 4) {
    return [
      { ...items[0], xPct: 26, yPct: 30 },
      { ...items[1], xPct: 74, yPct: 30 },
      { ...items[2], xPct: 74, yPct: 71 },
      { ...items[3], xPct: 26, yPct: 71 },
    ];
  }

  // 5+ bodies arranged evenly along an elliptical celestial ring
  return items.map((item, index) => {
    const angle = -Math.PI / 2 + (index / count) * Math.PI * 2;
    const rx = count >= 6 ? 35 : 32;
    const ry = count >= 6 ? 33 : 30;
    return {
      ...item,
      xPct: 50 + Math.cos(angle) * rx,
      yPct: 51 + Math.sin(angle) * ry,
    };
  });
}

// Deterministic background starfield coordinates (subtle, non-distracting)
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

const DANCE_CLASSES = [
  "animate-dance-a",
  "animate-dance-b",
  "animate-dance-c",
] as const;

export function OrbitalStage({
  constituents,
  catalog,
  selectedConceptId,
  investigatedIds,
  onSelectConcept,
  onOpenAccretion,
  versionLabel,
  modeLabel,
  focusDisciplineLabel,
  accretionReason,
  addedConceptId,
  readOnlyDemo = false,
  immersive = false,
  activityStrip,
}: OrbitalStageProps) {
  const [viewMode, setViewMode] = useState<"orbital" | "structured">("orbital");
  const [showDisciplineLabels, setShowDisciplineLabels] = useState(true);

  const investigatedSet = useMemo(
    () => new Set(investigatedIds),
    [investigatedIds]
  );

  const bodies = useMemo(() => {
    const resolved = constituents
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
    return computeBodyPositions(resolved, immersive);
  }, [constituents, catalog, addedConceptId, immersive]);

  // Subtle ambient proximity curves — express contemplation, never empirical score
  const connectionPairs = useMemo(() => {
    const pairs: Array<{
      a: PositionedBody;
      b: PositionedBody;
      involvesAdded: boolean;
    }> = [];
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        pairs.push({
          a: bodies[i],
          b: bodies[j],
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

  return (
    <section
      aria-label="Conceptual Encounter Stage"
      className={cn(
        "celestial-panel relative flex flex-col overflow-hidden rounded-2xl",
        immersive && "border-slate-400/18"
      )}
    >
      {/* Stage Top Telemetry Bar — whisper-quiet in immersive Dance mode */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-400/12 px-4 py-2.5 sm:px-5">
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

        <div className="flex flex-wrap items-center gap-2">
          {/* Optional Discipline Labels Toggle (docs/THE_DANCE.md) */}
          <button
            type="button"
            onClick={() => setShowDisciplineLabels((prev) => !prev)}
            aria-pressed={showDisciplineLabels}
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

          {/* Accessible Orbital vs Stacked/Text Cards Toggle */}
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

          {onOpenAccretion && !readOnlyDemo && (
            <button
              type="button"
              onClick={onOpenAccretion}
              className="flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-100 transition-colors hover:border-violet-300/65 hover:bg-violet-500/25"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Introduce concept</span>
            </button>
          )}
        </div>
      </div>

      {/* Accretion Context Banner when viewing a branched version */}
      {accretionReason && (
        <div className="border-b border-violet-400/15 bg-violet-500/8 px-4 py-2 text-xs text-violet-100 sm:px-5">
          <span className="font-semibold text-violet-200">
            Accretion rationale:{" "}
          </span>
          <span className="text-slate-200">{accretionReason}</span>
        </div>
      )}

      {/* VIEW 1: Celestial Orbital Stage ("The Dance") */}
      {viewMode === "orbital" ? (
        <div
          className={cn(
            "relative w-full flex-1 overflow-hidden bg-[radial-gradient(circle_at_50%_48%,rgba(27,40,74,0.55)_0%,rgba(7,11,20,0.97)_74%)]",
            immersive
              ? "min-h-[420px] sm:min-h-[520px] lg:min-h-[580px] xl:min-h-[620px]"
              : "min-h-[360px] sm:min-h-[410px]"
          )}
        >
          {/* Decorative Astronomical Grid & Subtle Ambient Arcs */}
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

            {/* Quiet astrolabe rings */}
            <g className="animate-orbit-ring" opacity="0.18">
              <ellipse
                cx="50"
                cy="50"
                rx="38"
                ry="34"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="0.16"
                strokeDasharray="1.2 2.0"
              />
            </g>
            <g className="animate-orbit-ring-reverse" opacity="0.14">
              <ellipse
                cx="50"
                cy="50"
                rx="23"
                ry="20"
                fill="none"
                stroke="#e5b567"
                strokeWidth="0.14"
                strokeDasharray="0.7 1.6"
              />
            </g>

            {/* Subtle proximity arcs (express open inquiry, not empirical score) */}
            {connectionPairs.map(({ a, b, involvesAdded }, idx) => {
              const mx = (a.xPct + b.xPct) / 2;
              const my = (a.yPct + b.yPct) / 2;
              const cx = mx + (50 - mx) * 0.2;
              const cy = my + (50 - my) * 0.2;
              return (
                <path
                  key={idx}
                  d={`M ${a.xPct} ${a.yPct} Q ${cx} ${cy} ${b.xPct} ${b.yPct}`}
                  fill="none"
                  stroke={involvesAdded ? "#a78bfa" : "#e5b567"}
                  strokeWidth={involvesAdded ? "0.28" : "0.2"}
                  strokeOpacity={involvesAdded ? "0.4" : "0.24"}
                  strokeDasharray={involvesAdded ? "none" : "1.1 1.4"}
                />
              );
            })}
          </svg>

          {/* Subtle center inquiry point — the space between concepts */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          >
            <div className="animate-dance-halo h-4 w-4 rounded-full border border-amber-300/30 bg-amber-300/12 shadow-[0_0_28px_rgba(229,181,103,0.4)]" />
          </div>

          {/* Dancing Conceptual Orbs */}
          {bodies.map(({ constituent, concept, xPct, yPct, isAdded }, idx) => {
            const discipline = getDisciplineMeta(concept.discipline);
            const roleMeta = getRoleMeta(constituent.role);
            const isSelected = selectedConceptId === concept.id;
            const isInvestigated = investigatedSet.has(concept.id);
            const danceClass = immersive
              ? DANCE_CLASSES[idx % DANCE_CLASSES.length]
              : "animate-orbit-drift";

            return (
              <div
                key={concept.id}
                style={{
                  left: `${xPct}%`,
                  top: `${yPct}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <div
                  className={cn(
                    danceClass,
                    idx % 2 === 1 && "[animation-delay:-7s]",
                    idx % 3 === 2 && "[animation-delay:-13s]"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConcept(concept.id)}
                    aria-pressed={isSelected}
                    aria-label={`${concept.name}, ${discipline.label}${roleMeta ? `, role: ${roleMeta.label}` : ""}${isInvestigated ? ", investigated" : ", select to inspect definition"}`}
                    className={cn(
                      "group relative flex flex-col items-center justify-center text-center transition-all focus-visible:ring-2 focus-visible:ring-amber-300",
                      immersive
                        ? cn(
                            "animate-dance-membrane border px-4 py-4 sm:px-6 sm:py-6",
                            isCrowded
                              ? "min-h-[120px] w-[144px] sm:min-h-[144px] sm:w-[184px] lg:min-h-[156px] lg:w-[200px]"
                              : "min-h-[154px] w-[162px] sm:min-h-[196px] sm:w-[216px] lg:min-h-[224px] lg:w-[248px] xl:min-h-[240px] xl:w-[268px]"
                          )
                        : "w-[144px] rounded-2xl border px-3 py-3 sm:w-[176px] sm:px-4 sm:py-3.5",
                      isSelected
                        ? "border-amber-300/70 bg-slate-900/92 ring-2 ring-amber-300/30"
                        : "border-slate-300/20 bg-slate-950/76 hover:border-slate-200/45 hover:bg-slate-900/88"
                    )}
                    style={{
                      boxShadow: isSelected
                        ? `0 0 52px -8px ${discipline.glowRgba}, inset 0 0 32px -16px ${discipline.glowRgba}`
                        : `0 0 38px -12px ${discipline.glowRgba}, inset 0 0 24px -18px ${discipline.glowRgba}`,
                    }}
                  >
                    {/* Luminous Core Dot */}
                    <div className="relative mb-2 flex items-center justify-center">
                      <span
                        className={cn(
                          "rounded-full",
                          immersive ? "h-3 w-3 sm:h-3.5 sm:w-3.5" : "h-3.5 w-3.5"
                        )}
                        style={{
                          backgroundColor: discipline.accentHex,
                          boxShadow: `0 0 18px 4px ${discipline.glowRgba}`,
                        }}
                      />
                      {isInvestigated && (
                        <CheckCircle2
                          className="absolute -top-1.5 -right-3.5 h-3.5 w-3.5 text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    {/* Concept Title — always upright, high contrast, wraps long labels cleanly */}
                    <span
                      className={cn(
                        "font-display max-w-full break-words font-medium text-slate-50",
                        immersive
                          ? isCrowded
                            ? "text-base leading-snug sm:text-lg lg:text-xl"
                            : "text-lg leading-snug sm:text-2xl lg:text-[26px]"
                          : "text-base leading-tight sm:text-lg"
                      )}
                    >
                      {concept.name}
                    </span>

                    {/* Optional Discipline Tag */}
                    {showDisciplineLabels && (
                      <span
                        className={cn(
                          "mt-1 font-medium",
                          immersive ? "text-[11px] sm:text-xs" : "text-[11px]"
                        )}
                        style={{ color: discipline.accentHex }}
                      >
                        {discipline.shortLabel}
                      </span>
                    )}

                    {/* Optional Role / Anchored / Accreted Badges */}
                    {(constituent.anchored || roleMeta || isAdded) && (
                      <div className="mt-2 flex flex-wrap justify-center gap-1">
                        {constituent.anchored && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/12 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                            <Anchor className="h-2.5 w-2.5" />
                            Focused
                          </span>
                        )}
                        {roleMeta && (
                          <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-200">
                            {roleMeta.label}
                          </span>
                        )}
                        {isAdded && !roleMeta && (
                          <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-200">
                            Accreted
                          </span>
                        )}
                      </div>
                    )}

                    {!immersive && (
                      <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-slate-400 group-hover:text-amber-200">
                        <Eye className="h-2.5 w-2.5" />
                        {isSelected ? "Inspecting" : "Inspect"}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}

          {/* Whisper-quiet swipe/inspect hint in immersive mode */}
          {immersive && (
            <div className="pointer-events-none absolute right-4 bottom-3 left-4 flex items-center justify-center">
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

            return (
              <button
                key={concept.id}
                type="button"
                onClick={() => onSelectConcept(concept.id)}
                aria-pressed={isSelected}
                className={cn(
                  "flex flex-col items-start rounded-xl border p-4 text-left transition-colors",
                  isSelected
                    ? "border-amber-300/65 bg-slate-900/90"
                    : "border-slate-400/18 bg-slate-950/60 hover:border-slate-300/35 hover:bg-slate-900/75"
                )}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: discipline.accentHex }}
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
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/12 px-2 py-0.5 text-[11px] text-sky-200">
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
            );
          })}
        </div>
      )}

      {/* Activity Strip (D05) when provided, or fallback calm prompt bar for demo/split view */}
      {activityStrip ? (
        activityStrip
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/12 bg-slate-950/55 px-4 py-2.5 text-xs text-slate-400 sm:px-5">
          <p>
            {readOnlyDemo ? (
              <span>
                Select any celestial body above to inspect its role and
                definition in this illustration.
              </span>
            ) : uninspectedCount > 0 ? (
              <>
                <span className="font-medium text-amber-200">
                  {uninspectedCount}{" "}
                  {uninspectedCount === 1 ? "concept" : "concepts"} not yet
                  inspected.
                </span>{" "}
                Select each celestial body to review its definition before
                evaluating.
              </>
            ) : (
              <span>
                All bodies in this configuration have been inspected. What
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
