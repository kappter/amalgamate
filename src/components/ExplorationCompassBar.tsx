import React, { useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, Compass, Lock, Orbit, RotateCcw, Shuffle, SlidersHorizontal, Unlock, X } from "lucide-react";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { SEED_DISCIPLINES } from "@/modules/concept-banks";
import { filterConceptsForSide, formatSideTargetSummary, TARGET_LEVEL_OPTIONS, type BranchConceptResolver, type CompassAction, type SideTargetConfig, type TargetLevelFilter } from "@/modules/exploration";
import { foundationalConceptId } from "@/modules/identity";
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
  allConcepts, currentConcepts, leftTarget, rightTarget, branchTargetOptions = [], branchConceptResolver,
  onChangeLeftTarget, onChangeRightTarget, onToggleLeftLock, onToggleRightLock, onResetTargets,
  onCompassAction, accretionNotice, onClearAccretionNotice, compassNotice, onClearNotice, onOpenAccrete,
}) => {
  const { activeConstituentIdentities, lockedConceptIds, channelPalette } = useAmalgamator();
  const [targetingExpanded, setTargetingExpanded] = useState(false);
  const targetingTriggerRef = useRef<HTMLButtonElement>(null);
  const leftPoolCount = useMemo(() => filterConceptsForSide(allConcepts, leftTarget, new Set(), branchConceptResolver).totalMatchingConstraints, [allConcepts, leftTarget, branchConceptResolver]);
  const rightPoolCount = useMemo(() => filterConceptsForSide(allConcepts, rightTarget, new Set(), branchConceptResolver).totalMatchingConstraints, [allConcepts, rightTarget, branchConceptResolver]);
  const groupedBranchesByBank = useMemo(() => {
    const groups = new Map<string, BranchTargetOption[]>();
    for (const option of branchTargetOptions) {
      const label = `${option.bankName} (${option.versionLabel})`;
      groups.set(label, [...(groups.get(label) ?? []), option]);
    }
    return Array.from(groups.entries());
  }, [branchTargetOptions]);

  const channelMembers = (channel: "A" | "B") => currentConcepts.filter((concept) => activeConstituentIdentities.get(concept.id)?.channel === channel);
  const membersA = channelMembers("A");
  const membersB = channelMembers("B");
  const foundationA = currentConcepts.find((concept) => concept.id === foundationalConceptId(activeConstituentIdentities, "A")) ?? membersA[0];
  const foundationB = currentConcepts.find((concept) => concept.id === foundationalConceptId(activeConstituentIdentities, "B")) ?? membersB[0];
  const foundationLabelA = (foundationA && activeConstituentIdentities.get(foundationA.id)?.label) || (foundationA ? "A1" : "A—");
  const foundationLabelB = (foundationB && activeConstituentIdentities.get(foundationB.id)?.label) || (foundationB ? "B1" : "B—");
  const leftLocked = foundationA && activeConstituentIdentities.has(foundationA.id) ? lockedConceptIds.has(foundationA.id) : leftTarget.locked;
  const rightLocked = foundationB && activeConstituentIdentities.has(foundationB.id) ? lockedConceptIds.has(foundationB.id) : rightTarget.locked;
  // A locked foundation must not disable replacement of another unlocked member.
  const channelALocked = membersA.length === 0 || membersA.every((concept) => lockedConceptIds.has(concept.id));
  const channelBLocked = membersB.length === 0 || membersB.every((concept) => lockedConceptIds.has(concept.id));
  const hasActiveConstraints = leftTarget.discipline !== "any" || leftTarget.level !== "any" || leftLocked || Boolean(leftTarget.branchTargetKey) || rightTarget.discipline !== "any" || rightTarget.level !== "any" || rightLocked || Boolean(rightTarget.branchTargetKey);
  const hasAccretedConcepts = currentConcepts.length > 2;
  const accentStyle = (channel: "A" | "B") => ({ "--channel-accent": channelPalette[channel] } as React.CSSProperties);
  const toggleTargets = () => setTargetingExpanded((value) => !value);

  const renderChannelTarget = (channel: "A" | "B") => {
    const isA = channel === "A";
    const target = isA ? leftTarget : rightTarget;
    const poolCount = isA ? leftPoolCount : rightPoolCount;
    const locked = isA ? leftLocked : rightLocked;
    const allLocked = isA ? channelALocked : channelBLocked;
    const concept = isA ? foundationA : foundationB;
    const identityLabel = isA ? foundationLabelA : foundationLabelB;
    const onChange = isA ? onChangeLeftTarget : onChangeRightTarget;
    const onToggleLock = isA ? onToggleLeftLock : onToggleRightLock;
    const action = isA ? "left" : "right";
    return (
      <div key={channel} data-channel={channel} style={accentStyle(channel)} className="channel-target-card rounded-xl border bg-slate-900/60 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="channel-source-label text-xs font-semibold"><Orbit aria-hidden="true" className="h-3.5 w-3.5" />Channel {channel} target</div>
            {concept && <p className="mt-1 text-xs text-slate-300 break-words">{identityLabel}: {concept.name}{locked ? " · Locked" : ""}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => onCompassAction(action)} disabled={allLocked} aria-label={`Replace an unlocked Channel ${channel} constituent`} className="channel-action rounded-lg border px-2 py-1 text-xs">Replace {channel}</button>
            <button type="button" onClick={onToggleLock} disabled={!concept} aria-pressed={locked} aria-label={concept ? `${locked ? "Unlock" : "Lock"} ${identityLabel}: ${concept.name}` : `No Channel ${channel} constituent to lock`} className="channel-action inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs">
              {locked ? <Lock aria-hidden="true" className="h-3 w-3" /> : <Unlock aria-hidden="true" className="h-3 w-3" />}{identityLabel} {locked ? "locked" : "lock"}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Discipline</span>
            <select aria-label={`Channel ${channel} concept discipline`} value={target.discipline} onChange={(event) => onChange({ ...target, discipline: event.target.value as DisciplineId | "any", branchTargetKey: null, branchLabel: null })} className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-100">
              <option value="any">Any Discipline</option>
              {SEED_DISCIPLINES.map((discipline) => <option key={discipline.id} value={discipline.id}>{discipline.label}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Level</span>
            <select aria-label={`Channel ${channel} concept level`} value={target.level} onChange={(event) => onChange({ ...target, level: event.target.value as TargetLevelFilter })} className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-100">
              {TARGET_LEVEL_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
        </div>
        {groupedBranchesByBank.length > 0 && (
          <label className="block space-y-1">
            <span className="channel-source-label text-xs font-medium"><Orbit aria-hidden="true" className="h-3.5 w-3.5" />Channel {channel} imported bank / branch</span>
            <select aria-label={`Channel ${channel} imported bank or branch`} data-testid={`${action}-branch-select`} value={target.branchTargetKey ?? ""} onChange={(event) => {
              const value = event.target.value || null;
              const match = branchTargetOptions.find((option) => option.targetKey === value);
              onChange({ ...target, discipline: value ? "any" : target.discipline, branchTargetKey: value, branchLabel: match ? `${match.bankName}: ${match.branchName}` : null });
            }} className="channel-source-select w-full rounded-lg border bg-slate-950/95 px-2 py-1.5 text-xs text-slate-100">
              <option value="">None (Use Discipline Filter)</option>
              {groupedBranchesByBank.map(([bankLabel, options]) => (
                <optgroup key={bankLabel} label={bankLabel}>
                  {options.map((option) => <option key={option.targetKey} value={option.targetKey}>{option.depth >= 0 ? `${"— ".repeat(Math.min(option.depth, 5))}${option.branchName} (${option.conceptCount})` : `${option.branchName} (${option.conceptCount})`}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <p className={`text-xs ${poolCount === 0 ? "text-rose-300" : "text-slate-400"}`}>{poolCount === 0 ? "Empty pool — no matching concepts (constraints preserved)" : `${poolCount} matching ${poolCount === 1 ? "concept" : "concepts"}`}</p>
        <p className="text-xs text-slate-400">Source changes affect future introductions, including accretion. Existing provenance and individual locks stay intact.</p>
      </div>
    );
  };

  const renderQuickLock = (channel: "A" | "B") => {
    const isA = channel === "A";
    const locked = isA ? leftLocked : rightLocked;
    const concept = isA ? foundationA : foundationB;
    const identityLabel = isA ? foundationLabelA : foundationLabelB;
    const shortcut = isA ? "Shift+L" : "Shift+R";
    return (
      <button type="button" onClick={isA ? onToggleLeftLock : onToggleRightLock} disabled={!concept} data-testid={`compass-lock-${isA ? "left" : "right"}`} data-channel={channel} style={accentStyle(channel)} aria-label={concept ? `${locked ? "Unlock" : "Lock"} ${identityLabel}: ${concept.name}` : `No Channel ${channel} constituent to lock`} title={concept ? `${locked ? "Unlock" : "Lock"} ${identityLabel}, the earliest surviving Channel ${channel} constituent (shortcut: ${shortcut})` : `No Channel ${channel} constituent is present; source settings remain configurable`} aria-pressed={locked} className="channel-action shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors">
        {locked ? <Lock aria-hidden="true" className="h-3 w-3" /> : <Unlock aria-hidden="true" className="h-3 w-3" />}<span>{identityLabel}<span className="sm:hidden"> lock</span></span>
      </button>
    );
  };

  const renderQuickSummary = (channel: "A" | "B") => (
    <button type="button" onClick={toggleTargets} aria-expanded={targetingExpanded} aria-controls="compass-targeting-panel" aria-label={`Configure Channel ${channel} source, discipline and level`} title={`Configure Channel ${channel} source, discipline and hierarchical level`} style={accentStyle(channel)} className="compass-side-summary channel-action min-w-0 flex-1 sm:flex-initial text-left px-2.5 py-1.5 rounded-lg border">
      <span className="flex items-center gap-1.5 text-[11px] text-slate-100"><span className="font-semibold">{channel}</span><span className="truncate">{formatSideTargetSummary(channel === "A" ? leftTarget : rightTarget)}</span><span className="font-mono text-slate-300">{channel === "A" ? leftPoolCount : rightPoolCount}</span></span>
    </button>
  );

  return (
    <section aria-label="Exploration Compass and channel targeting" data-testid="exploration-compass" onKeyDown={(event) => {
      if (event.key === "Escape" && targetingExpanded) {
        event.stopPropagation();
        setTargetingExpanded(false);
        targetingTriggerRef.current?.focus();
      }
    }} className="w-full max-w-4xl mx-auto px-3 sm:px-5 pt-2 pb-1">
      <div className="compass-panel rounded-2xl border border-slate-800/80 bg-slate-950/70 backdrop-blur-md px-3 py-2.5 shadow-[0_8px_30px_rgba(2,6,23,0.45)]">
        <div data-testid="compass-core" className="compass-core flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="compass-side compass-side-left w-full sm:w-auto sm:flex-1 flex items-center justify-between sm:justify-start gap-2 min-w-0">{renderQuickLock("A")}{renderQuickSummary("A")}</div>
          <div role="group" aria-label="Exploration Compass actions" className="compass-direction-group flex items-center gap-2 shrink-0">
            <div className="compass-directions grid grid-cols-3 grid-rows-3 gap-0.5 items-center justify-items-center p-1 rounded-2xl border border-slate-700/70 bg-slate-900/90 shadow-inner">
              <div />
              <button type="button" onClick={() => onCompassAction("broaden")} title="Broaden hierarchical scope (toward foundational) — shortcut: Alt+Up" aria-label="Broaden hierarchical scope, respecting individual locks" data-testid="compass-up" className="w-11 h-11 rounded-md flex items-center justify-center text-slate-100 hover:bg-slate-800"><ArrowUp aria-hidden="true" className="h-3.5 w-3.5" /><span className="sm:hidden">Broaden</span></button>
              <div />
              <button type="button" onClick={() => onCompassAction("left")} disabled={channelALocked} title={!membersA.length ? "No Channel A constituent to replace" : channelALocked ? "Every Channel A constituent is locked" : "Replace an unlocked Channel A constituent — shortcut: Alt+Left"} aria-label="Replace an unlocked Channel A constituent" data-testid="compass-left" data-channel="A" style={accentStyle("A")} className="channel-action w-11 h-11 rounded-md flex items-center justify-center gap-1 border text-xs"><Orbit aria-hidden="true" className="h-3.5 w-3.5" /><span>A</span></button>
              <button type="button" onClick={() => onCompassAction("explore")} title="Explore next encounter, respecting source filters and individual locks (shortcut: N)" aria-label="Explore next encounter, respecting individual locks" data-testid="compass-explore" className="px-2.5 h-11 rounded-lg bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/45 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1"><Compass aria-hidden="true" className="h-3.5 w-3.5" /><span>Explore</span></button>
              <button type="button" onClick={() => onCompassAction("right")} disabled={channelBLocked} title={!membersB.length ? "No Channel B constituent to replace" : channelBLocked ? "Every Channel B constituent is locked" : "Replace an unlocked Channel B constituent — shortcut: Alt+Right"} aria-label="Replace an unlocked Channel B constituent" data-testid="compass-right" data-channel="B" style={accentStyle("B")} className="channel-action w-11 h-11 rounded-md flex items-center justify-center gap-1 border text-xs"><Orbit aria-hidden="true" className="h-3.5 w-3.5" /><span>B</span></button>
              <div />
              <button type="button" onClick={() => onCompassAction("deepen")} title="Deepen hierarchical scope (toward advanced/graduate) — shortcut: Alt+Down" aria-label="Deepen hierarchical scope, respecting individual locks" data-testid="compass-down" className="w-11 h-11 rounded-md flex items-center justify-center text-slate-100 hover:bg-slate-800"><ArrowDown aria-hidden="true" className="h-3.5 w-3.5" /><span className="sm:hidden">Deepen</span></button>
              <div />
            </div>
            <div className="compass-extras flex flex-col gap-1">
              <button type="button" onClick={() => onCompassAction("drift")} title="Drift across the full concept bank: ignore source filters, preserve individual locks" aria-label="Drift — ignore source filters and respect individual locks" data-testid="compass-drift" className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 text-[11px] font-medium text-slate-100"><Shuffle aria-hidden="true" className="h-3.5 w-3.5" /><span>Drift</span></button>
              <button type="button" onClick={toggleTargets} aria-expanded={targetingExpanded} aria-controls="compass-targeting-panel" aria-label="Target — configure independent Channel A and Channel B sources" ref={targetingTriggerRef} data-testid="toggle-targeting" className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${targetingExpanded || hasActiveConstraints ? "border-amber-400/40 bg-amber-400/10 text-amber-200" : "border-slate-700 bg-slate-900/50 text-slate-100"}`}><SlidersHorizontal aria-hidden="true" className="h-3 w-3" /><span>Target</span></button>
            </div>
          </div>
          <div className="compass-side compass-side-right w-full sm:w-auto sm:flex-1 flex items-center justify-between sm:justify-end gap-2 min-w-0">{renderQuickSummary("B")}{renderQuickLock("B")}</div>
        </div>
        {targetingExpanded && (
          <div id="compass-targeting-panel" data-testid="targeting-panel" data-no-swipe="true" className="mt-3 pt-3 border-t border-slate-800/80 space-y-3">
            <div className="target-context grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
              <p className="break-words">Channel A: {formatSideTargetSummary(leftTarget)} · {leftPoolCount} matching concepts</p>
              <p className="break-words">Channel B: {formatSideTargetSummary(rightTarget)} · {rightPoolCount} matching concepts</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{renderChannelTarget("A")}{renderChannelTarget("B")}</div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <p>{hasAccretedConcepts ? `This constellation has ${currentConcepts.length} concepts. Every action preserves individual locks and constituent count. A/B replace one unlocked channel member; Explore, Drift, Broaden and Deepen may replace multiple unlocked members.` : "Broaden and Deepen step through populated levels within active source filters. Every exploration action respects individual locks."}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={onOpenAccrete} className="px-2.5 py-1 rounded-lg border border-violet-400/30 bg-violet-500/10 text-violet-100">+ Introduce concept</button>
                {hasActiveConstraints && <button type="button" onClick={onResetTargets} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-slate-100"><RotateCcw aria-hidden="true" className="h-3 w-3" />Reset Filters</button>}
              </div>
            </div>
          </div>
        )}
        {accretionNotice && <div role="status" aria-live="polite" data-testid="accretion-status" className="mt-2 flex items-start justify-between gap-2 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-100 [overflow-wrap:anywhere]"><span>{accretionNotice}</span>{onClearAccretionNotice && <button type="button" onClick={onClearAccretionNotice} aria-label="Dismiss add-entity status" className="shrink-0 inline-flex items-center justify-center"><X aria-hidden="true" className="h-3.5 w-3.5" /></button>}</div>}
        {compassNotice && <div role="status" data-testid="compass-notice" className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-xs text-amber-100"><div className="flex items-center gap-2 min-w-0"><AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /><span>{compassNotice}</span></div><button type="button" onClick={onClearNotice} aria-label="Dismiss compass notice" className="inline-flex items-center justify-center text-amber-100 shrink-0"><X aria-hidden="true" className="h-3.5 w-3.5" /></button></div>}
      </div>
    </section>
  );
};
