import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Lock,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Unlock,
  X,
} from "lucide-react";
import { SEED_DISCIPLINES } from "@/modules/concept-banks";
import {
  filterConceptsForSide,
  formatSideTargetSummary,
  TARGET_LEVEL_OPTIONS,
  type BranchConceptResolver,
  type CompassAction,
  type SideTargetConfig,
  type TargetLevelFilter,
} from "@/modules/exploration";
import type { BranchTargetOption } from "@/modules/seed-engine";
import type { Concept, DisciplineId } from "@/modules/types";

interface ExplorationCompassBarProps {
  allConcepts: readonly Concept[];
  currentConcepts: readonly Concept[];
  leftTarget: SideTargetConfig;
  rightTarget: SideTargetConfig;
  branchTargetOptions?: readonly BranchTargetOption[];
  branchConceptResolver?: BranchConceptResolver;
  onChangeLeftTarget: (next: SideTargetConfig) => void;
  onChangeRightTarget: (next: SideTargetConfig) => void;
  onToggleLeftLock: () => void;
  onToggleRightLock: () => void;
  onResetTargets: () => void;
  onCompassAction: (action: CompassAction) => void;
  accretionNotice?: string | null;
  onClearAccretionNotice?: () => void;
  compassNotice: string | null;
  onClearNotice: () => void;
  onOpenAccrete: () => void;
}

export const ExplorationCompassBar: React.FC<ExplorationCompassBarProps> = ({
  allConcepts,
  currentConcepts,
  leftTarget,
  rightTarget,
  branchTargetOptions = [],
  branchConceptResolver,
  onChangeLeftTarget,
  onChangeRightTarget,
  onToggleLeftLock,
  onToggleRightLock,
  onResetTargets,
  onCompassAction,
  accretionNotice,
  onClearAccretionNotice,
  compassNotice,
  onClearNotice,
  onOpenAccrete,
}) => {
  const [targetingExpanded, setTargetingExpanded] = useState(false);
  const targetingTriggerRef = useRef<HTMLButtonElement>(null);

  const leftPoolCount = useMemo(
    () =>
      filterConceptsForSide(
        allConcepts,
        leftTarget,
        new Set(),
        branchConceptResolver
      ).totalMatchingConstraints,
    [allConcepts, leftTarget, branchConceptResolver]
  );
  const rightPoolCount = useMemo(
    () =>
      filterConceptsForSide(
        allConcepts,
        rightTarget,
        new Set(),
        branchConceptResolver
      ).totalMatchingConstraints,
    [allConcepts, rightTarget, branchConceptResolver]
  );

  const groupedBranchesByBank = useMemo(() => {
    const groups = new Map<string, BranchTargetOption[]>();
    for (const opt of branchTargetOptions) {
      const label = `${opt.bankName} (${opt.versionLabel})`;
      const list = groups.get(label) ?? [];
      list.push(opt);
      groups.set(label, list);
    }
    return Array.from(groups.entries());
  }, [branchTargetOptions]);

  const hasActiveConstraints =
    leftTarget.discipline !== "any" ||
    leftTarget.level !== "any" ||
    leftTarget.locked ||
    Boolean(leftTarget.branchTargetKey) ||
    rightTarget.discipline !== "any" ||
    rightTarget.level !== "any" ||
    rightTarget.locked ||
    Boolean(rightTarget.branchTargetKey);

  const leftConcept = currentConcepts[0];
  const rightConcept = currentConcepts[1];
  const hasAccretedConcepts = currentConcepts.length > 2;

  return (
    <section
      aria-label="Exploration Compass and Conceptual Targeting"
      data-testid="exploration-compass"
      onKeyDown={(event) => {
        if (event.key === "Escape" && targetingExpanded) {
          event.stopPropagation();
          setTargetingExpanded(false);
          targetingTriggerRef.current?.focus();
        }
      }}
      className="w-full max-w-4xl mx-auto px-3 sm:px-5 pt-2 pb-1"
    >
      {/* Compact Primary Bar: Left Summary | 5-Way Explore Compass | Drift & Targeting Toggle */}
      <div className="compass-panel rounded-2xl border border-slate-800/80 bg-slate-950/70 backdrop-blur-md px-3 py-2.5 shadow-[0_8px_30px_rgba(2,6,23,0.45)]">
        <div data-testid="compass-core" className="compass-core flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Left-Side Target Quick Pill */}
          <div className="compass-side compass-side-left w-full sm:w-auto sm:flex-1 flex items-center justify-between sm:justify-start gap-2 min-w-0">
            <button
              type="button"
              onClick={onToggleLeftLock}
              data-testid="compass-lock-left"
              aria-label={leftTarget.locked ? "Unlock left concept" : "Lock left concept"}
              title={
                leftTarget.locked
                  ? "Unlock left concept (shortcut: Shift+L)"
                  : "Lock left concept so Explore keeps it anchored (shortcut: Shift+L)"
              }
              aria-pressed={leftTarget.locked}
              className={`shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                leftTarget.locked
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                  : "border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-700"
              }`}
            >
              {leftTarget.locked ? (
                <Lock className="w-3 h-3" />
              ) : (
                <Unlock className="w-3 h-3" />
              )}
              <span>Left<span className="sm:hidden"> lock</span></span>
            </button>
            <button
              type="button"
              onClick={() => setTargetingExpanded((v) => !v)}
              className="compass-side-summary min-w-0 flex-1 sm:flex-initial text-left px-2.5 py-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 hover:border-slate-700 transition-colors cursor-pointer"
              title="Configure Left concept discipline and hierarchical level"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300 truncate">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  L
                </span>
                <span className="truncate font-medium">
                  {formatSideTargetSummary(leftTarget)}
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                    leftPoolCount === 0
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {leftPoolCount}
                </span>
              </div>
            </button>
          </div>

          {/* Center Five-Direction Exploration Compass (E01) */}
          <div
            role="group"
            aria-label="Five-direction Exploration Compass"
            className="compass-direction-group flex items-center gap-2 shrink-0"
          >
            <div className="compass-directions grid grid-cols-3 grid-rows-3 gap-0.5 items-center justify-items-center p-1 rounded-2xl border border-slate-700/70 bg-slate-900/90 shadow-inner">
              {/* Row 1: Up (Broaden) */}
              <div />
              <button
                type="button"
                onClick={() => onCompassAction("broaden")}
                title="Broaden hierarchical scope (toward foundational) — shortcut: Alt+Up"
                aria-label="Broaden hierarchical scope"
                data-testid="compass-up"
                className="w-8 h-6 rounded-md flex items-center justify-center text-slate-300 hover:text-amber-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" /><span className="sm:hidden">Broaden</span>
              </button>
              <div />

              {/* Row 2: Left | Center Explore | Right */}
              <button
                type="button"
                onClick={() => onCompassAction("left")}
                disabled={leftTarget.locked}
                title={
                  leftTarget.locked
                    ? "Left concept is locked"
                    : "Replace left concept — shortcut: Alt+Left"
                }
                aria-label="Replace left concept"
                data-testid="compass-left"
                className="w-8 h-7 rounded-md flex items-center justify-center text-slate-300 hover:text-sky-200 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /><span className="sm:hidden">Left</span>
              </button>

              <button
                type="button"
                onClick={() => onCompassAction("explore")}
                title="Explore: generate next encounter respecting active constraints & locks (shortcut: N)"
                aria-label="Explore next encounter"
                data-testid="compass-explore"
                className="px-2.5 h-7 rounded-lg bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/45 text-amber-200 text-[11px] font-semibold tracking-wide inline-flex items-center gap-1 transition-all cursor-pointer shadow-[0_0_16px_rgba(229,181,103,0.18)]"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Explore</span>
              </button>

              <button
                type="button"
                onClick={() => onCompassAction("right")}
                disabled={rightTarget.locked}
                title={
                  rightTarget.locked
                    ? "Right concept is locked"
                    : "Replace right concept — shortcut: Alt+Right"
                }
                aria-label="Replace right concept"
                data-testid="compass-right"
                className="w-8 h-7 rounded-md flex items-center justify-center text-slate-300 hover:text-sky-200 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" /><span className="sm:hidden">Right</span>
              </button>

              {/* Row 3: Down (Deepen) */}
              <div />
              <button
                type="button"
                onClick={() => onCompassAction("deepen")}
                title="Deepen hierarchical scope (toward advanced/graduate) — shortcut: Alt+Down"
                aria-label="Deepen hierarchical scope"
                data-testid="compass-down"
                className="w-8 h-6 rounded-md flex items-center justify-center text-slate-300 hover:text-amber-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" /><span className="sm:hidden">Deepen</span>
              </button>
              <div />
            </div>

            {/* Drift (unrestricted randomness) + Targeting Toggle */}
            <div className="compass-extras flex flex-col gap-1">
              <button
                type="button"
                onClick={() => onCompassAction("drift")}
                title="Drift: unrestricted random encounter across the full concept bank (ignores side constraints & locks)"
                aria-label="Drift — unrestricted random encounter"
                data-testid="compass-drift"
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 hover:bg-slate-800 hover:border-slate-600 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5 text-sky-300" />
                <span>Drift</span>
              </button>

              <button
                type="button"
                onClick={() => setTargetingExpanded((v) => !v)}
                aria-expanded={targetingExpanded}
                aria-controls="compass-targeting-panel"
                aria-label="Target — configure independent concept constraints"
                ref={targetingTriggerRef}
                data-testid="toggle-targeting"
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  targetingExpanded || hasActiveConstraints
                    ? "border-amber-400/40 bg-amber-400/10 text-amber-200"
                    : "border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200"
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Target</span>
              </button>
            </div>
          </div>

          {/* Right-Side Target Quick Pill */}
          <div className="compass-side compass-side-right w-full sm:w-auto sm:flex-1 flex items-center justify-between sm:justify-end gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setTargetingExpanded((v) => !v)}
              className="compass-side-summary min-w-0 flex-1 sm:flex-initial text-left px-2.5 py-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 hover:border-slate-700 transition-colors cursor-pointer"
              title="Configure Right concept discipline and hierarchical level"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300 truncate">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  R
                </span>
                <span className="truncate font-medium">
                  {formatSideTargetSummary(rightTarget)}
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                    rightPoolCount === 0
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {rightPoolCount}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onToggleRightLock}
              data-testid="compass-lock-right"
              aria-label={rightTarget.locked ? "Unlock right concept" : "Lock right concept"}
              title={
                rightTarget.locked
                  ? "Unlock right concept (shortcut: Shift+R)"
                  : "Lock right concept so Explore keeps it anchored (shortcut: Shift+R)"
              }
              aria-pressed={rightTarget.locked}
              className={`shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                rightTarget.locked
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                  : "border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-700"
              }`}
            >
              {rightTarget.locked ? (
                <Lock className="w-3 h-3" />
              ) : (
                <Unlock className="w-3 h-3" />
              )}
              <span>Right<span className="sm:hidden"> lock</span></span>
            </button>
          </div>
        </div>

        {/* Expanded Independent Side Targeting Panel (E02) */}
        {targetingExpanded && (
          <div
            id="compass-targeting-panel"
            data-testid="targeting-panel"
            data-no-swipe="true"
            className="mt-3 pt-3 border-t border-slate-800/80 space-y-3"
          >
            <div className="target-context grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
              <p className="break-words">Left: {formatSideTargetSummary(leftTarget)} · {leftPoolCount} matching concepts</p>
              <p className="break-words">Right: {formatSideTargetSummary(rightTarget)} · {rightPoolCount} matching concepts</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Left Side Controls */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                      Left Concept Target
                    </div>
                    {leftConcept && (
                      <div className="text-[11px] text-slate-500 break-words">
                        Active: {leftConcept.name}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCompassAction("left")}
                      disabled={leftTarget.locked}
                      className="px-2 py-1 rounded-md border border-slate-700 text-[11px] text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      Replace Left
                    </button>
                    <button
                      type="button"
                      onClick={onToggleLeftLock}
                      className={`px-2 py-1 rounded-md border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                        leftTarget.locked
                          ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                          : "border-slate-700 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      {leftTarget.locked ? (
                        <Lock className="w-3 h-3" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                      {leftTarget.locked ? "Locked" : "Lock"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">
                      Discipline
                    </span>
                    <select
                      aria-label="Left concept discipline"
                      value={leftTarget.discipline}
                      onChange={(e) =>
                        onChangeLeftTarget({
                          ...leftTarget,
                          discipline: e.target.value as DisciplineId | "any",
                          branchTargetKey: null,
                          branchLabel: null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400/50"
                    >
                      <option value="any">Any Discipline</option>
                      {SEED_DISCIPLINES.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">
                      Level
                    </span>
                    <select
                      aria-label="Left concept level"
                      value={leftTarget.level}
                      onChange={(e) =>
                        onChangeLeftTarget({
                          ...leftTarget,
                          level: e.target.value as TargetLevelFilter,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400/50"
                    >
                      {TARGET_LEVEL_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {groupedBranchesByBank.length > 0 && (
                  <label className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-amber-300/80">
                      Imported Bank / Branch (Seed Engine)
                    </span>
                    <select
                      aria-label="Left orb imported branch"
                      data-testid="left-branch-select"
                      value={leftTarget.branchTargetKey ?? ""}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        const match = branchTargetOptions.find(
                          (o) => o.targetKey === val
                        );
                        onChangeLeftTarget({
                          ...leftTarget,
                          discipline: val ? "any" : leftTarget.discipline,
                          branchTargetKey: val,
                          branchLabel: match
                            ? `${match.bankName}: ${match.branchName}`
                            : null,
                        });
                      }}
                      className="w-full rounded-lg border border-amber-400/30 bg-slate-950/95 px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400/60"
                    >
                      <option value="">None (Use Discipline Filter)</option>
                      {groupedBranchesByBank.map(([bankLabel, opts]) => (
                        <optgroup key={bankLabel} label={bankLabel}>
                          {opts.map((opt) => (
                            <option key={opt.targetKey} value={opt.targetKey}>
                              {opt.depth >= 0
                                ? `${"— ".repeat(Math.min(opt.depth, 5))}${opt.branchName} (${opt.conceptCount})`
                                : `${opt.branchName} (${opt.conceptCount})`}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                )}

                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      leftPoolCount === 0 ? "text-rose-300" : "text-slate-400"
                    }
                  >
                    {leftPoolCount === 0
                      ? "Empty pool — no matching concepts (constraints preserved)"
                      : `${leftPoolCount} matching ${leftPoolCount === 1 ? "concept" : "concepts"}`}
                  </span>
                </div>
              </div>

              {/* Right Side Controls */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                      Right Concept Target
                    </div>
                    {rightConcept && (
                      <div className="text-[11px] text-slate-500 break-words">
                        Active: {rightConcept.name}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCompassAction("right")}
                      disabled={rightTarget.locked}
                      className="px-2 py-1 rounded-md border border-slate-700 text-[11px] text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      Replace Right
                    </button>
                    <button
                      type="button"
                      onClick={onToggleRightLock}
                      className={`px-2 py-1 rounded-md border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                        rightTarget.locked
                          ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                          : "border-slate-700 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      {rightTarget.locked ? (
                        <Lock className="w-3 h-3" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                      {rightTarget.locked ? "Locked" : "Lock"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">
                      Discipline
                    </span>
                    <select
                      aria-label="Right concept discipline"
                      value={rightTarget.discipline}
                      onChange={(e) =>
                        onChangeRightTarget({
                          ...rightTarget,
                          discipline: e.target.value as DisciplineId | "any",
                          branchTargetKey: null,
                          branchLabel: null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400/50"
                    >
                      <option value="any">Any Discipline</option>
                      {SEED_DISCIPLINES.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">
                      Level
                    </span>
                    <select
                      aria-label="Right concept level"
                      value={rightTarget.level}
                      onChange={(e) =>
                        onChangeRightTarget({
                          ...rightTarget,
                          level: e.target.value as TargetLevelFilter,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400/50"
                    >
                      {TARGET_LEVEL_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {groupedBranchesByBank.length > 0 && (
                  <label className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-amber-300/80">
                      Imported Bank / Branch (Seed Engine)
                    </span>
                    <select
                      aria-label="Right orb imported branch"
                      data-testid="right-branch-select"
                      value={rightTarget.branchTargetKey ?? ""}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        const match = branchTargetOptions.find(
                          (o) => o.targetKey === val
                        );
                        onChangeRightTarget({
                          ...rightTarget,
                          discipline: val ? "any" : rightTarget.discipline,
                          branchTargetKey: val,
                          branchLabel: match
                            ? `${match.bankName}: ${match.branchName}`
                            : null,
                        });
                      }}
                      className="w-full rounded-lg border border-amber-400/30 bg-slate-950/95 px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400/60"
                    >
                      <option value="">None (Use Discipline Filter)</option>
                      {groupedBranchesByBank.map(([bankLabel, opts]) => (
                        <optgroup key={bankLabel} label={bankLabel}>
                          {opts.map((opt) => (
                            <option key={opt.targetKey} value={opt.targetKey}>
                              {opt.depth >= 0
                                ? `${"— ".repeat(Math.min(opt.depth, 5))}${opt.branchName} (${opt.conceptCount})`
                                : `${opt.branchName} (${opt.conceptCount})`}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                )}

                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      rightPoolCount === 0 ? "text-rose-300" : "text-slate-400"
                    }
                  >
                    {rightPoolCount === 0
                      ? "Empty pool — no matching concepts (constraints preserved)"
                      : `${rightPoolCount} matching ${rightPoolCount === 1 ? "concept" : "concepts"}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer helpers: Accretion behavior + Quick Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>
                {hasAccretedConcepts
                  ? `Constellation has ${currentConcepts.length} concepts: Left/Right/Up/Down preserve accreted constituents (slots 3+), while Center Explore or Drift begins a fresh pair.`
                  : "Up/Down step along populated concept-bank levels (Foundational → Intermediate → Advanced → Graduate → Specialized) within active discipline filters."}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenAccrete}
                  className="px-2.5 py-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                >
                  + Accrete 3rd Concept
                </button>
                {hasActiveConstraints && (
                  <button
                    type="button"
                    onClick={onResetTargets}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Filters
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* In-flow feedback never covers the canvas or the stable core rows. */}
        {accretionNotice && (
          <div role="status" aria-live="polite" data-testid="accretion-status" className="mt-2 flex items-start justify-between gap-2 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-100 [overflow-wrap:anywhere]">
            <span>{accretionNotice}</span>
            {onClearAccretionNotice && <button type="button" onClick={onClearAccretionNotice} aria-label="Dismiss add-entity status" className="shrink-0 inline-flex items-center justify-center"><X className="h-3.5 w-3.5" /></button>}
          </div>
        )}
        {/* Boundary / Empty-Pool / Lock Notice */}
        {compassNotice && (
          <div
            role="status"
            data-testid="compass-notice"
            className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-xs text-amber-100"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{compassNotice}</span>
            </div>
            <button
              type="button"
              onClick={onClearNotice}
              aria-label="Dismiss compass notice"
              className="p-0.5 text-amber-200/70 hover:text-amber-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
