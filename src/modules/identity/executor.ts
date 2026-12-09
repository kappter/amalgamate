import { DEFAULT_SIDE_TARGET, filterConceptsForSide, stepHierarchyLevel, type BranchConceptResolver, type CompassAction, type CompassExecutionResult, type SideTargetConfig } from "../exploration";
import type { Concept } from "../types";
import type { ConstituentIdentity, ExplorationChannel, IdentityAssignment } from "./model";

export type IdentityCompassExecutionResult = Exclude<CompassExecutionResult, { ok: true }> | (Extract<CompassExecutionResult, { ok: true }> & {
  /** Introduction channel/label for NEW concepts; retained concepts carry their existing identity. */
  identityAssignments: Map<string, IdentityAssignment>;
});

/**
 * M1.4 executor, deliberately separate from the legacy two-slot public contract.
 * All actions preserve cardinality and each individual lock. Explore/Drift/hierarchy
 * replace eligible unlocked memberships across channels. Drift ignores source,
 * discipline and tier constraints, preserving its legacy unrestricted draw semantics.
 */
export function executeIdentityCompassAction(action: CompassAction, params: {
  allConcepts: readonly Concept[];
  currentConcepts: readonly Concept[];
  identities: ReadonlyMap<string, ConstituentIdentity>;
  lockedConceptIds: ReadonlySet<string>;
  leftTarget: SideTargetConfig;
  rightTarget: SideTargetConfig;
  rng?: () => number;
  branchConceptResolver?: BranchConceptResolver;
}): IdentityCompassExecutionResult {
  const fail = (code: Extract<CompassExecutionResult, { ok: false }>["code"], message: string): IdentityCompassExecutionResult => ({ ok: false, action, code, message });
  const unique = [...new Map(params.allConcepts.map((c) => [c.id, c])).values()];
  if (unique.length < 2 || params.currentConcepts.length < 2) return fail("empty_pool", "At least two distinct concepts are required to explore.");
  if (new Set(params.currentConcepts.map((c) => c.id)).size !== params.currentConcepts.length) return fail("duplicate_exhausted", "This configuration contains duplicate concepts and cannot be explored safely.");
  const rng = params.rng ?? Math.random;
  const channelTargets = { A: params.leftTarget, B: params.rightTarget };
  const slots = params.currentConcepts.map((concept, index) => {
    const identity = params.identities.get(concept.id);
    return { concept, index, channel: identity?.channel ?? (index === 1 ? "B" : "A") as ExplorationChannel, ordinal: identity?.ordinal ?? (index < 2 ? 1 : index) };
  });
  let eligible = slots.filter((s) => !params.lockedConceptIds.has(s.concept.id));
  if (action === "left" || action === "right") {
    const channel = action === "left" ? "A" : "B";
    if (!slots.some((slot) => slot.channel === channel)) return fail("locked", `No Channel ${channel} constituent is present to replace. Source settings remain available for future encounters.`);
    eligible = eligible.filter((s) => s.channel === channel).sort((a, b) => a.ordinal - b.ordinal || a.concept.id.localeCompare(b.concept.id)).slice(0, 1);
    if (!eligible.length) return fail("locked", `Channel ${channel} has no unlocked constituent. Unlock a constituent in this channel to replace it.`);
  } else if (!eligible.length) return fail("both_locked", "All constituents are locked. Unlock at least one constituent to explore; Drift also respects individual locks.");
  const nextTargets = { A: { ...params.leftTarget }, B: { ...params.rightTarget } };
  const allActiveIds = new Set(params.currentConcepts.map((c) => c.id));
  const candidates = new Map<number, Concept[]>();
  const targetForSlot = new Map<number, SideTargetConfig>();
  const notes: string[] = [];
  let hasMatchingSource = false;
  let hierarchyMoves = 0;
  for (const slot of eligible) {
    const target = channelTargets[slot.channel];
    let drawTarget = action === "drift" ? { ...DEFAULT_SIDE_TARGET } : target;
    // A branch without a resolver must fail closed (legacy helper allows a fallback).
    if (action !== "drift" && target.branchTargetKey && !params.branchConceptResolver) {
      candidates.set(slot.index, []);
      notes.push(`${slot.channel}${slot.ordinal}: selected source is unavailable.`);
      continue;
    }
    if (action === "broaden" || action === "deepen") {
      const step = stepHierarchyLevel(unique, target.discipline, target.level, slot.concept, action, target.branchTargetKey, params.branchConceptResolver);
      if (!step.nextLevel) {
        candidates.set(slot.index, []);
        notes.push(`${slot.channel}${slot.ordinal}: already at the ${action === "broaden" ? "broadest" : "deepest"} available level.`);
        continue;
      }
      hierarchyMoves++;
      drawTarget = { ...target, level: step.nextLevel };
    }
    targetForSlot.set(slot.index, drawTarget);
    const filtered = filterConceptsForSide(unique, drawTarget, allActiveIds, params.branchConceptResolver);
    hasMatchingSource ||= filtered.totalMatchingConstraints > 0;
    // Shuffle once, not retry randomly; matching below avoids greedy false exhaustion.
    const pool = [...filtered.pool];
    for (let i = pool.length - 1; i > 0; i--) {
      const random = rng();
      const j = Math.max(0, Math.min(i, Math.floor((Number.isFinite(random) ? random : 0) * (i + 1))));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    candidates.set(slot.index, pool);
  }
  if ((action === "broaden" || action === "deepen") && !hierarchyMoves) return fail(action === "broaden" ? "boundary_top" : "boundary_bottom", notes.join(" ") || "No unlocked constituent can move at the available hierarchy boundary.");
  // Maximum bipartite matching: each fresh canonical concept is used at most once.
  const owner = new Map<string, number>();
  const replacement = new Map<number, Concept>();
  const match = (slotIndex: number, seen: Set<string>): boolean => {
    for (const candidate of candidates.get(slotIndex) ?? []) {
      if (seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      const existing = owner.get(candidate.id);
      if (existing === undefined || match(existing, seen)) {
        owner.set(candidate.id, slotIndex);
        replacement.set(slotIndex, candidate);
        return true;
      }
    }
    return false;
  };
  for (const slot of [...eligible].sort((a, b) => (candidates.get(a.index)?.length ?? 0) - (candidates.get(b.index)?.length ?? 0) || a.ordinal - b.ordinal)) match(slot.index, new Set());
  if (!replacement.size) return fail(hasMatchingSource ? "duplicate_exhausted" : "empty_pool", "No fresh distinct concept is available in the selected channel source(s). Existing constituents and locks were preserved; adjust the source or level to continue.");
  const identityAssignments = new Map<string, IdentityAssignment>();
  const high = { A: 0, B: 0 };
  for (const identity of params.identities.values()) high[identity.channel] = Math.max(high[identity.channel], identity.ordinal);
  // Assign in membership order, independent of render array ordering.
  for (const slot of [...slots].sort((a, b) => a.channel.localeCompare(b.channel) || a.ordinal - b.ordinal)) {
    const newConcept = replacement.get(slot.index);
    if (newConcept) identityAssignments.set(newConcept.id, { channel: slot.channel, ordinal: ++high[slot.channel] });
  }
  const concepts = slots.map((slot) => {
    const newConcept = replacement.get(slot.index);
    if (!newConcept) return slot.concept;
    return newConcept;
  });
  if (action === "broaden" || action === "deepen") {
    // A channel has one current level control. Prefer the foundational move; otherwise
    // use its first moved extra, while each snapshot still records its own source.
    for (const channel of ["A", "B"] as const) {
      const moved = eligible.filter((s) => s.channel === channel && replacement.has(s.index)).sort((a, b) => a.ordinal - b.ordinal)[0];
      if (moved) nextTargets[channel] = { ...nextTargets[channel], level: targetForSlot.get(moved.index)!.level };
    }
  }
  const notMoved = eligible.filter((s) => !replacement.has(s.index));
  const exhausted = notMoved.filter((s) => !notes.some((note) => note.startsWith(`${s.channel}${s.ordinal}:`)));
  if (exhausted.length) notes.push(`${exhausted.map((s) => `${s.channel}${s.ordinal}`).join(", ")}: no fresh distinct concept available; retained unchanged.`);
  return {
    ok: true, action, concepts, identityAssignments,
    nextLeftTarget: nextTargets.A, nextRightTarget: nextTargets.B,
    description: `Replaced ${replacement.size} unlocked constituent${replacement.size === 1 ? "" : "s"}${action === "drift" ? " across the full conceptual bank" : ""}. Individual locks and constituent count were preserved.`,
    boundaryNote: notes.length ? notes.join(" ") : undefined,
  };
}
