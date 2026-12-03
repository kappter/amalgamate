import React, { useMemo, useState } from "react";
import {
  Anchor,
  CheckCircle2,
  Eye,
  LayoutGrid,
  Orbit,
  Plus,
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
 * Computes calm, collision-free orbital coordinates for k >= 2 conceptual bodies.
 */
function computeBodyPositions(
  items: Array<{ constituent: Constituent; concept: Concept; isAdded: boolean }>
): PositionedBody[] {
  const count = items.length;
  if (count === 0) return [];

  if (count === 2) {
    return [
      { ...items[0], xPct: 28, yPct: 50 },
      { ...items[1], xPct: 72, yPct: 50 },
    ];
  }

  if (count === 3) {
    return [
      { ...items[0], xPct: 26, yPct: 59 },
      { ...items[1], xPct: 74, yPct: 59 },
      { ...items[2], xPct: 50, yPct: 25 },
    ];
  }

  if (count === 4) {
    return [
      { ...items[0], xPct: 26, yPct: 32 },
      { ...items[1], xPct: 74, yPct: 32 },
      { ...items[2], xPct: 74, yPct: 70 },
      { ...items[3], xPct: 26, yPct: 70 },
    ];
  }

  // 5+ bodies arranged evenly along an elliptical celestial ring
  return items.map((item, index) => {
    const angle = -Math.PI / 2 + (index / count) * Math.PI * 2;
    const rx = 31;
    const ry = 29;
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
}: OrbitalStageProps) {
  const [viewMode, setViewMode] = useState<"orbital" | "structured">("orbital");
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
    return computeBodyPositions(resolved);
  }, [constituents, catalog, addedConceptId]);

  // Build pairwise gravitational resonance arcs between bodies
  const connectionPairs = useMemo(() => {
    const pairs: Array<{ a: PositionedBody; b: PositionedBody; involvesAdded: boolean }> = [];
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

  return (
    <section
      aria-label="Conceptual Encounter Stage"
      className="celestial-panel relative overflow-hidden rounded-2xl"
    >
      {/* Stage Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-400/12 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-meta rounded-md border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-xs font-medium text-amber-200">
            {versionLabel}
          </span>
          <span className="rounded-md border border-slate-400/20 bg-slate-900/70 px-2 py-0.5 text-xs font-medium text-slate-300">
            {modeLabel}
            {focusDisciplineLabel ? ` · ${focusDisciplineLabel}` : ""}
          </span>
          <span className="font-mono-meta text-xs text-slate-400">
            {bodies.length} {bodies.length === 1 ? "body" : "bodies"} in
            proximity
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Accessible Orbital vs Structured Text View Toggle */}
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
              <span>Text Cards</span>
            </button>
          </div>

          {onOpenAccretion && !readOnlyDemo && (
            <button
              type="button"
              onClick={onOpenAccretion}
              className="flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:border-violet-300/65 hover:bg-violet-500/25"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Introduce a concept</span>
            </button>
          )}
        </div>
      </div>

      {/* Accretion Context Banner when viewing a branched version */}
      {accretionReason && (
        <div className="border-b border-violet-400/15 bg-violet-500/8 px-4 py-2.5 text-xs text-violet-100 sm:px-5">
          <span className="font-semibold text-violet-200">
            Accretion rationale:{" "}
          </span>
          <span className="text-slate-200">{accretionReason}</span>
        </div>
      )}

      {/* VIEW 1: Celestial Orbital Stage */}
      {viewMode === "orbital" ? (
        <div className="relative min-h-[360px] w-full overflow-hidden bg-[radial-gradient(circle_at_50%_48%,rgba(30,41,72,0.52)_0%,rgba(7,11,20,0.95)_76%)] sm:min-h-[410px]">
          {/* Decorative Astronomical Grid & Gravitational Arcs */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {/* Subtle starfield */}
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

            {/* Concentric astrolabe orbital rings */}
            <g className="animate-orbit-ring" opacity="0.22">
              <ellipse
                cx="50"
                cy="50"
                rx="38"
                ry="34"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="0.18"
                strokeDasharray="1.2 1.8"
              />
            </g>
            <g className="animate-orbit-ring-reverse" opacity="0.18">
              <ellipse
                cx="50"
                cy="50"
                rx="24"
                ry="21"
                fill="none"
                stroke="#e5b567"
                strokeWidth="0.16"
                strokeDasharray="0.7 1.4"
              />
            </g>

            {/* Crosshair meridian ticks */}
            <line
              x1="50"
              y1="6"
              x2="50"
              y2="94"
              stroke="#64748b"
              strokeWidth="0.09"
              strokeOpacity="0.22"
            />
            <line
              x1="6"
              y1="50"
              x2="94"
              y2="50"
              stroke="#64748b"
              strokeWidth="0.09"
              strokeOpacity="0.22"
            />

            {/* Gravitational proximity curves between conceptual bodies */}
            {connectionPairs.map(({ a, b, involvesAdded }, idx) => {
              const mx = (a.xPct + b.xPct) / 2;
              const my = (a.yPct + b.yPct) / 2;
              // Gentle curve bowed slightly toward center (50, 50)
              const cx = mx + (50 - mx) * 0.22;
              const cy = my + (50 - my) * 0.22;
              return (
                <path
                  key={idx}
                  d={`M ${a.xPct} ${a.yPct} Q ${cx} ${cy} ${b.xPct} ${b.yPct}`}
                  fill="none"
                  stroke={involvesAdded ? "#a78bfa" : "#e5b567"}
                  strokeWidth={involvesAdded ? "0.35" : "0.26"}
                  strokeOpacity={involvesAdded ? "0.52" : "0.38"}
                  strokeDasharray={involvesAdded ? "none" : "1.1 1.1"}
                />
              );
            })}
          </svg>

          {/* Subtle center inquiry emblem */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          >
            <div className="h-3 w-3 rounded-full border border-amber-300/35 bg-amber-300/15 shadow-[0_0_24px_rgba(229,181,103,0.45)]" />
          </div>

          {/* Interactive Conceptual Bodies */}
          {bodies.map(({ constituent, concept, xPct, yPct, isAdded }, idx) => {
            const discipline = getDisciplineMeta(concept.discipline);
            const roleMeta = getRoleMeta(constituent.role);
            const isSelected = selectedConceptId === concept.id;
            const isInvestigated = investigatedSet.has(concept.id);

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
                    "animate-orbit-drift",
                    idx % 2 === 1 && "[animation-delay:-3.2s]",
                    idx % 3 === 2 && "[animation-delay:-1.7s]"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConcept(concept.id)}
                    aria-pressed={isSelected}
                    aria-label={`${concept.name}, ${discipline.label}${roleMeta ? `, role: ${roleMeta.label}` : ""}${isInvestigated ? ", investigated" : ", click to inspect definition"}`}
                    className={cn(
                      "group relative flex w-[142px] flex-col items-center rounded-2xl border px-3 py-3 text-center transition-all sm:w-[176px] sm:px-4 sm:py-3.5",
                      isSelected
                        ? "border-amber-300/75 bg-slate-900/95 ring-2 ring-amber-300/35"
                        : "border-slate-300/18 bg-slate-950/82 hover:border-slate-200/40 hover:bg-slate-900/92"
                    )}
                    style={{
                      boxShadow: isSelected
                        ? `0 0 38px -6px ${discipline.glowRgba}, 0 0 0 1px rgba(229,181,103,0.35)`
                        : `0 0 28px -10px ${discipline.glowRgba}`,
                    }}
                  >
                    {/* Luminous Star Core */}
                    <div className="relative mb-2 flex items-center justify-center">
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{
                          backgroundColor: discipline.accentHex,
                          boxShadow: `0 0 16px 3px ${discipline.glowRgba}`,
                        }}
                      />
                      {isInvestigated && (
                        <CheckCircle2
                          className="absolute -top-1.5 -right-3.5 h-3.5 w-3.5 text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    {/* Concept Title */}
                    <span className="font-display text-base leading-tight font-medium text-slate-50 sm:text-lg">
                      {concept.name}
                    </span>

                    {/* Discipline Tag */}
                    <span
                      className="mt-1 text-[11px] font-medium"
                      style={{ color: discipline.accentHex }}
                    >
                      {discipline.shortLabel}
                    </span>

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

                    <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-slate-400 group-hover:text-amber-200">
                      <Eye className="h-2.5 w-2.5" />
                      {isSelected ? "Inspecting" : "Inspect"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* VIEW 2: Structured Accessible Text Cards Alternative */
        <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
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
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: discipline.accentHex }}
                      />
                      <span className="font-display text-lg font-medium text-slate-50">
                        {concept.name}
                      </span>
                    </div>
                    <p
                      className="mt-0.5 text-xs font-medium"
                      style={{ color: discipline.accentHex }}
                    >
                      {discipline.label} · {concept.subtopic}
                    </p>
                  </div>
                  <span className="font-mono-meta rounded border border-slate-400/20 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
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

      {/* Stage Bottom Prompt Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/12 bg-slate-950/55 px-4 py-2.5 text-xs text-slate-400 sm:px-5">
        <p>
          {readOnlyDemo ? (
            <span>
              Select any celestial body above to inspect its role and definition
              in this illustration.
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
              All bodies in this configuration have been inspected. What becomes
              possible—or stays separate—in proximity?
            </span>
          )}
        </p>
        <span className="font-mono-meta text-[11px] text-slate-500">
          Proximity invites interrogation, not forced connections
        </span>
      </div>
    </section>
  );
}
