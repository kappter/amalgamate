import {
  DIFFICULTY_LABELS,
  getDisciplineMeta,
} from "../concept-banks";
import type { Concept, DifficultyTier, DisciplineId } from "../types";

export type RandomFn = () => number;

/**
 * Actual concept-bank hierarchical scope ladder, ordered from broadest / most
 * foundational to deepest / most specialized.
 *
 * Per Milestone 1.1 (E01): strictly derived from the real concept-bank
 * `difficulty` tiers—never invents unsupported parent-child taxonomies.
 */
export const HIERARCHY_LEVEL_ORDER: readonly DifficultyTier[] = [
  "foundational",
  "intermediate",
  "advanced",
  "graduate",
  "specialized",
] as const;

export type TargetLevelFilter = "any" | DifficultyTier | "fringe";

export interface TargetLevelOption {
  id: TargetLevelFilter;
  label: string;
  shortLabel: string;
  description: string;
}

export const TARGET_LEVEL_OPTIONS: readonly TargetLevelOption[] = [
  {
    id: "any",
    label: "Any Level",
    shortLabel: "Any",
    description: "Draw from all available hierarchical levels in the bank.",
  },
  {
    id: "foundational",
    label: "Foundational",
    shortLabel: "Foundational",
    description: "Core entry-level principles and broadly accessible ideas.",
  },
  {
    id: "intermediate",
    label: "Intermediate",
    shortLabel: "Intermediate",
    description: "Structured disciplinary frameworks and connecting mechanisms.",
  },
  {
    id: "advanced",
    label: "Advanced",
    shortLabel: "Advanced",
    description: "Higher-order abstractions and specialized analytical models.",
  },
  {
    id: "graduate",
    label: "Graduate",
    shortLabel: "Graduate",
    description: "Research-level formalisms and deep theoretical concepts.",
  },
  {
    id: "specialized",
    label: "Specialized",
    shortLabel: "Specialized",
    description: "Domain-specific technical instruments and niche phenomena.",
  },
  {
    id: "fringe",
    label: "Fringe / Boundary",
    shortLabel: "Fringe",
    description:
      "Concepts marked with epistemic uncertainty at disciplinary frontiers.",
  },
] as const;

export interface SideTargetConfig {
  discipline: DisciplineId | "any";
  level: TargetLevelFilter;
  locked: boolean;
  /** Optional M1.3 Seed Engine branch target key ("<bankImportId>::<branchNodeKey>") */
  branchTargetKey?: string | null;
  /** Optional human-readable label for the selected branch */
  branchLabel?: string | null;
}

export const DEFAULT_SIDE_TARGET: SideTargetConfig = {
  discipline: "any",
  level: "any",
  locked: false,
  branchTargetKey: null,
  branchLabel: null,
};

/**
 * Resolves an imported hierarchical branch target key to the exact set of
 * distinct canonical concept IDs belonging to that branch.
 */
export type BranchConceptResolver = (
  branchTargetKey: string
) => ReadonlySet<string> | null;

export type CompassAction =
  | "explore"
  | "drift"
  | "left"
  | "right"
  | "broaden"
  | "deepen";

export interface FilteredPoolResult {
  pool: Concept[];
  totalMatchingConstraints: number;
  emptyReason: string | null;
}

export type CompassExecutionResult =
  | {
      ok: true;
      action: CompassAction;
      concepts: Concept[];
      nextLeftTarget: SideTargetConfig;
      nextRightTarget: SideTargetConfig;
      description: string;
      boundaryNote?: string;
    }
  | {
      ok: false;
      action: CompassAction;
      code:
        | "empty_pool"
        | "locked"
        | "both_locked"
        | "boundary_top"
        | "boundary_bottom"
        | "duplicate_exhausted";
      message: string;
    };

function pickRandom<T>(items: readonly T[], rng: RandomFn): T {
  const idx = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[idx];
}

export function getLevelLabel(level: TargetLevelFilter): string {
  if (level === "any") return "Any Level";
  if (level === "fringe") return "Fringe";
  return DIFFICULTY_LABELS[level] ?? level;
}

export function formatSideTargetSummary(target: SideTargetConfig): string {
  const levelPart = target.level === "any" ? "" : getLevelLabel(target.level);
  if (target.branchTargetKey) {
    const branchPart = target.branchLabel || "Imported Branch";
    return levelPart ? `${levelPart} ${branchPart}` : branchPart;
  }
  const discPart =
    target.discipline === "any"
      ? "Any Discipline"
      : getDisciplineMeta(target.discipline).shortLabel;
  if (!levelPart) return discPart;
  return `${levelPart} ${discPart}`;
}

export function matchesSideTarget(
  concept: Concept,
  target: Pick<SideTargetConfig, "discipline" | "level" | "branchTargetKey">,
  branchConceptResolver?: BranchConceptResolver
): boolean {
  if (target.branchTargetKey && branchConceptResolver) {
    const branchIds = branchConceptResolver(target.branchTargetKey);
    if (!branchIds || !branchIds.has(concept.id)) {
      return false;
    }
  } else if (
    target.discipline !== "any" &&
    concept.discipline !== target.discipline
  ) {
    return false;
  }
  if (target.level === "any") return true;
  if (target.level === "fringe") {
    return concept.uncertainty === "fringe";
  }
  return concept.difficulty === target.level;
}

/**
 * Filters concepts strictly according to a side's branch/discipline and level constraints.
 * NEVER silently relaxes constraints when a pool is empty (E02 invariant).
 */
export function filterConceptsForSide(
  allConcepts: readonly Concept[],
  target: Pick<
    SideTargetConfig,
    "discipline" | "level" | "branchTargetKey" | "branchLabel"
  >,
  excludeIds: ReadonlySet<string> = new Set(),
  branchConceptResolver?: BranchConceptResolver
): FilteredPoolResult {
  const matchingConstraints = allConcepts.filter((c) =>
    matchesSideTarget(c, target, branchConceptResolver)
  );
  const pool = matchingConstraints.filter((c) => !excludeIds.has(c.id));

  if (matchingConstraints.length === 0) {
    return {
      pool: [],
      totalMatchingConstraints: 0,
      emptyReason: `No concepts in the current bank match ${formatSideTargetSummary({
        ...target,
        locked: false,
      })}. Adjust the discipline or level filter to explore.`,
    };
  }

  if (pool.length === 0) {
    return {
      pool: [],
      totalMatchingConstraints: matchingConstraints.length,
      emptyReason: `All concepts matching ${formatSideTargetSummary({
        ...target,
        locked: false,
      })} are already active in this configuration (duplicates are prevented).`,
    };
  }

  return {
    pool,
    totalMatchingConstraints: matchingConstraints.length,
    emptyReason: null,
  };
}

/**
 * Returns the ordered difficulty tiers actually populated in the bank for a
 * given discipline constraint (no invented levels).
 */
export function getPopulatedHierarchyLevels(
  allConcepts: readonly Concept[],
  discipline: DisciplineId | "any",
  branchTargetKey?: string | null,
  branchConceptResolver?: BranchConceptResolver
): DifficultyTier[] {
  let scoped: readonly Concept[] = allConcepts;
  if (branchTargetKey && branchConceptResolver) {
    const branchIds = branchConceptResolver(branchTargetKey);
    scoped = branchIds ? allConcepts.filter((c) => branchIds.has(c.id)) : [];
  } else if (discipline !== "any") {
    scoped = allConcepts.filter((c) => c.discipline === discipline);
  }
  const present = new Set(scoped.map((c) => c.difficulty));
  return HIERARCHY_LEVEL_ORDER.filter((tier) => present.has(tier));
}

export interface HierarchyStepResult {
  nextLevel: DifficultyTier | null;
  atBoundary: boolean;
  boundaryLevel: DifficultyTier | null;
}

/**
 * Computes the next broader ("broaden" / Up) or deeper ("deepen" / Down)
 * populated difficulty level within the active discipline constraint.
 */
export function stepHierarchyLevel(
  allConcepts: readonly Concept[],
  discipline: DisciplineId | "any",
  currentTargetLevel: TargetLevelFilter,
  currentConcept: Concept | undefined,
  direction: "broaden" | "deepen",
  branchTargetKey?: string | null,
  branchConceptResolver?: BranchConceptResolver
): HierarchyStepResult {
  const populated = getPopulatedHierarchyLevels(
    allConcepts,
    discipline,
    branchTargetKey,
    branchConceptResolver
  );
  if (populated.length === 0) {
    return { nextLevel: null, atBoundary: true, boundaryLevel: null };
  }

  // Anchor from the explicit target tier when set, otherwise from the currently displayed concept's actual tier
  const anchorTier: DifficultyTier =
    currentTargetLevel !== "any" && currentTargetLevel !== "fringe"
      ? currentTargetLevel
      : (currentConcept?.difficulty ?? populated[0]);

  const anchorRank = HIERARCHY_LEVEL_ORDER.indexOf(anchorTier);

  if (direction === "broaden") {
    // Find highest populated tier strictly broader (lower index) than anchorRank
    const broader = populated.filter(
      (tier) => HIERARCHY_LEVEL_ORDER.indexOf(tier) < anchorRank
    );
    if (broader.length === 0) {
      return {
        nextLevel: null,
        atBoundary: true,
        boundaryLevel: populated[0],
      };
    }
    return {
      nextLevel: broader[broader.length - 1],
      atBoundary: false,
      boundaryLevel: null,
    };
  }

  // direction === "deepen"
  const deeper = populated.filter(
    (tier) => HIERARCHY_LEVEL_ORDER.indexOf(tier) > anchorRank
  );
  if (deeper.length === 0) {
    return {
      nextLevel: null,
      atBoundary: true,
      boundaryLevel: populated[populated.length - 1],
    };
  }
  return {
    nextLevel: deeper[0],
    atBoundary: false,
    boundaryLevel: null,
  };
}

function canonicalKeyOf(concepts: readonly Concept[]): string {
  return [...concepts]
    .map((c) => c.id)
    .sort()
    .join("|");
}

function pickDistinctPairFromTargets(
  allConcepts: readonly Concept[],
  leftTarget: SideTargetConfig,
  rightTarget: SideTargetConfig,
  options: {
    previousCanonicalKey?: string | null;
    rng: RandomFn;
    branchConceptResolver?: BranchConceptResolver;
  }
):
  | { ok: true; pair: [Concept, Concept] }
  | { ok: false; code: "empty_pool" | "duplicate_exhausted"; message: string } {
  const leftCheck = filterConceptsForSide(
    allConcepts,
    leftTarget,
    new Set(),
    options.branchConceptResolver
  );
  if (leftCheck.pool.length === 0) {
    return {
      ok: false,
      code: "empty_pool",
      message: `Left side: ${leftCheck.emptyReason}`,
    };
  }

  const rightCheck = filterConceptsForSide(
    allConcepts,
    rightTarget,
    new Set(),
    options.branchConceptResolver
  );
  if (rightCheck.pool.length === 0) {
    return {
      ok: false,
      code: "empty_pool",
      message: `Right side: ${rightCheck.emptyReason}`,
    };
  }

  // Verify at least one distinct pair exists across the two pools
  const validPairs: Array<[Concept, Concept]> = [];
  for (const l of leftCheck.pool) {
    for (const r of rightCheck.pool) {
      if (l.id !== r.id) {
        validPairs.push([l, r]);
      }
    }
  }

  if (validPairs.length === 0) {
    return {
      ok: false,
      code: "duplicate_exhausted",
      message:
        "Both sides match only the exact same single concept. Broaden one side's filter to avoid duplicate concepts.",
    };
  }

  // Prefer a pair whose canonical key differs from the current pair when alternatives exist
  const freshPairs = options.previousCanonicalKey
    ? validPairs.filter(
        ([l, r]) => canonicalKeyOf([l, r]) !== options.previousCanonicalKey
      )
    : validPairs;

  const chosen = pickRandom(
    freshPairs.length > 0 ? freshPairs : validPairs,
    options.rng
  );
  return { ok: true, pair: chosen };
}

/**
 * Executes any of the five Exploration Compass actions plus Drift:
 * - `explore` (Center): generate a new encounter respecting active targets & locks.
 * - `drift`: unrestricted randomness across the entire concept bank.
 * - `left`: replace slot 0 (Left concept) using Left's targeting; preserves Right & accreted concepts.
 * - `right`: replace slot 1 (Right concept) using Right's targeting; preserves Left & accreted concepts.
 * - `broaden` (Up): step unlocked side(s) toward broader hierarchical scope within active discipline constraints.
 * - `deepen` (Down): step unlocked side(s) toward deeper hierarchical scope within active discipline constraints.
 */
export function executeCompassAction(
  action: CompassAction,
  params: {
    allConcepts: readonly Concept[];
    currentConcepts: readonly Concept[];
    leftTarget: SideTargetConfig;
    rightTarget: SideTargetConfig;
    previousCanonicalKey?: string | null;
    rng?: RandomFn;
    branchConceptResolver?: BranchConceptResolver;
  }
): CompassExecutionResult {
  const rng = params.rng ?? Math.random;
  const {
    allConcepts,
    currentConcepts,
    leftTarget,
    rightTarget,
    branchConceptResolver,
  } = params;
  const currentLeft = currentConcepts[0];
  const currentRight = currentConcepts[1];
  const extraAccreted = currentConcepts.slice(2);

  if (allConcepts.length < 2) {
    return {
      ok: false,
      action,
      code: "empty_pool",
      message: "At least two distinct concepts are required to explore.",
    };
  }

  // 1. DRIFT — Unrestricted randomness across the full bank
  if (action === "drift") {
    const anyTarget: SideTargetConfig = {
      discipline: "any",
      level: "any",
      locked: false,
    };
    const picked = pickDistinctPairFromTargets(allConcepts, anyTarget, anyTarget, {
      previousCanonicalKey: params.previousCanonicalKey,
      rng,
    });
    if (!picked.ok) {
      return { ok: false, action, code: picked.code, message: picked.message };
    }
    return {
      ok: true,
      action,
      concepts: picked.pair,
      nextLeftTarget: leftTarget,
      nextRightTarget: rightTarget,
      description: "Drifted freely across the entire conceptual universe.",
    };
  }

  // 2. LEFT — Replace Left concept independently (preserves Right & accreted constituents)
  if (action === "left") {
    if (leftTarget.locked) {
      return {
        ok: false,
        action,
        code: "locked",
        message: "Left concept is locked. Unlock it to replace the left side.",
      };
    }
    if (!currentRight) {
      return executeCompassAction("explore", params);
    }

    const retainIds = new Set<string>([
      currentRight.id,
      ...extraAccreted.map((c) => c.id),
    ]);
    // First try excluding currentLeft as well so we actually get a fresh concept
    const preferFreshExclude = new Set(retainIds);
    if (currentLeft) preferFreshExclude.add(currentLeft.id);

    const freshResult = filterConceptsForSide(
      allConcepts,
      leftTarget,
      preferFreshExclude,
      branchConceptResolver
    );
    if (freshResult.pool.length > 0) {
      const replacement = pickRandom(freshResult.pool, rng);
      return {
        ok: true,
        action,
        concepts: [replacement, currentRight, ...extraAccreted],
        nextLeftTarget: leftTarget,
        nextRightTarget: rightTarget,
        description: `Replaced left concept with ${replacement.name}.`,
      };
    }

    // Check if there are zero concepts even without excluding currentLeft
    const strictCheck = filterConceptsForSide(
      allConcepts,
      leftTarget,
      retainIds,
      branchConceptResolver
    );
    if (strictCheck.pool.length === 0) {
      return {
        ok: false,
        action,
        code:
          strictCheck.totalMatchingConstraints === 0
            ? "empty_pool"
            : "duplicate_exhausted",
        message: `Left side: ${strictCheck.emptyReason}`,
      };
    }

    return {
      ok: false,
      action,
      code: "duplicate_exhausted",
      message: `No other distinct concept matches ${formatSideTargetSummary(leftTarget)} on the left side.`,
    };
  }

  // 3. RIGHT — Replace Right concept independently (preserves Left & accreted constituents)
  if (action === "right") {
    if (rightTarget.locked) {
      return {
        ok: false,
        action,
        code: "locked",
        message: "Right concept is locked. Unlock it to replace the right side.",
      };
    }
    if (!currentLeft) {
      return executeCompassAction("explore", params);
    }

    const retainIds = new Set<string>([
      currentLeft.id,
      ...extraAccreted.map((c) => c.id),
    ]);
    const preferFreshExclude = new Set(retainIds);
    if (currentRight) preferFreshExclude.add(currentRight.id);

    const freshResult = filterConceptsForSide(
      allConcepts,
      rightTarget,
      preferFreshExclude,
      branchConceptResolver
    );
    if (freshResult.pool.length > 0) {
      const replacement = pickRandom(freshResult.pool, rng);
      return {
        ok: true,
        action,
        concepts: [currentLeft, replacement, ...extraAccreted],
        nextLeftTarget: leftTarget,
        nextRightTarget: rightTarget,
        description: `Replaced right concept with ${replacement.name}.`,
      };
    }

    const strictCheck = filterConceptsForSide(
      allConcepts,
      rightTarget,
      retainIds,
      branchConceptResolver
    );
    if (strictCheck.pool.length === 0) {
      return {
        ok: false,
        action,
        code:
          strictCheck.totalMatchingConstraints === 0
            ? "empty_pool"
            : "duplicate_exhausted",
        message: `Right side: ${strictCheck.emptyReason}`,
      };
    }

    return {
      ok: false,
      action,
      code: "duplicate_exhausted",
      message: `No other distinct concept matches ${formatSideTargetSummary(rightTarget)} on the right side.`,
    };
  }

  // 4. EXPLORE (Center) — Generate fresh encounter respecting active constraints & locks
  if (action === "explore") {
    if (leftTarget.locked && rightTarget.locked) {
      return {
        ok: false,
        action,
        code: "both_locked",
        message:
          "Both concepts are locked. Unlock at least one side to explore, or choose Drift for unrestricted randomness.",
      };
    }

    if (leftTarget.locked && currentLeft) {
      const exclude = new Set([currentLeft.id]);
      const preferFresh = new Set(exclude);
      if (currentRight) preferFresh.add(currentRight.id);

      const fresh = filterConceptsForSide(
        allConcepts,
        rightTarget,
        preferFresh,
        branchConceptResolver
      );
      const fallback =
        fresh.pool.length > 0
          ? fresh
          : filterConceptsForSide(
              allConcepts,
              rightTarget,
              exclude,
              branchConceptResolver
            );

      if (fallback.pool.length === 0) {
        return {
          ok: false,
          action,
          code:
            fallback.totalMatchingConstraints === 0
              ? "empty_pool"
              : "duplicate_exhausted",
          message: `Right side: ${fallback.emptyReason}`,
        };
      }
      const nextRight = pickRandom(fallback.pool, rng);
      return {
        ok: true,
        action,
        concepts: [currentLeft, nextRight],
        nextLeftTarget: leftTarget,
        nextRightTarget: rightTarget,
        description: `Kept ${currentLeft.name} locked and paired with ${nextRight.name}.`,
      };
    }

    if (rightTarget.locked && currentRight) {
      const exclude = new Set([currentRight.id]);
      const preferFresh = new Set(exclude);
      if (currentLeft) preferFresh.add(currentLeft.id);

      const fresh = filterConceptsForSide(
        allConcepts,
        leftTarget,
        preferFresh,
        branchConceptResolver
      );
      const fallback =
        fresh.pool.length > 0
          ? fresh
          : filterConceptsForSide(
              allConcepts,
              leftTarget,
              exclude,
              branchConceptResolver
            );

      if (fallback.pool.length === 0) {
        return {
          ok: false,
          action,
          code:
            fallback.totalMatchingConstraints === 0
              ? "empty_pool"
              : "duplicate_exhausted",
          message: `Left side: ${fallback.emptyReason}`,
        };
      }
      const nextLeft = pickRandom(fallback.pool, rng);
      return {
        ok: true,
        action,
        concepts: [nextLeft, currentRight],
        nextLeftTarget: leftTarget,
        nextRightTarget: rightTarget,
        description: `Kept ${currentRight.name} locked and paired with ${nextLeft.name}.`,
      };
    }

    const picked = pickDistinctPairFromTargets(
      allConcepts,
      leftTarget,
      rightTarget,
      {
        previousCanonicalKey: params.previousCanonicalKey,
        rng,
        branchConceptResolver,
      }
    );
    if (!picked.ok) {
      return { ok: false, action, code: picked.code, message: picked.message };
    }

    return {
      ok: true,
      action,
      concepts: picked.pair,
      nextLeftTarget: leftTarget,
      nextRightTarget: rightTarget,
      description: `Explored ${formatSideTargetSummary(leftTarget)} × ${formatSideTargetSummary(rightTarget)}.`,
    };
  }

  // 5. BROADEN (Up) & DEEPEN (Down) — Traverse actual populated concept-bank hierarchy tiers
  const direction = action === "broaden" ? "broaden" : "deepen";
  if (leftTarget.locked && rightTarget.locked) {
    return {
      ok: false,
      action,
      code: "both_locked",
      message: `Both concepts are locked. Unlock at least one side to ${direction} conceptual scope.`,
    };
  }

  const leftStep = leftTarget.locked
    ? { nextLevel: null, atBoundary: true, boundaryLevel: null }
    : stepHierarchyLevel(
        allConcepts,
        leftTarget.discipline,
        leftTarget.level,
        currentLeft,
        direction,
        leftTarget.branchTargetKey,
        branchConceptResolver
      );

  const rightStep = rightTarget.locked
    ? { nextLevel: null, atBoundary: true, boundaryLevel: null }
    : stepHierarchyLevel(
        allConcepts,
        rightTarget.discipline,
        rightTarget.level,
        currentRight,
        direction,
        rightTarget.branchTargetKey,
        branchConceptResolver
      );

  const leftCanMove = !leftTarget.locked && leftStep.nextLevel !== null;
  const rightCanMove = !rightTarget.locked && rightStep.nextLevel !== null;

  if (!leftCanMove && !rightCanMove) {
    const boundaryLabel =
      direction === "broaden" ? "broadest" : "deepest";
    return {
      ok: false,
      action,
      code: direction === "broaden" ? "boundary_top" : "boundary_bottom",
      message: `Already at the ${boundaryLabel} available conceptual level for your active discipline filter(s).`,
    };
  }

  const nextLeftTarget: SideTargetConfig = leftCanMove
    ? { ...leftTarget, level: leftStep.nextLevel! }
    : leftTarget;
  const nextRightTarget: SideTargetConfig = rightCanMove
    ? { ...rightTarget, level: rightStep.nextLevel! }
    : rightTarget;

  // Build updated concepts preserving locked sides and any accreted concepts
  let resolvedLeft = currentLeft;
  let resolvedRight = currentRight;
  const retainedExtraIds = new Set(extraAccreted.map((c) => c.id));

  if (leftCanMove && rightCanMove) {
    const picked = pickDistinctPairFromTargets(
      allConcepts.filter((c) => !retainedExtraIds.has(c.id)),
      nextLeftTarget,
      nextRightTarget,
      {
        previousCanonicalKey: params.previousCanonicalKey,
        rng,
        branchConceptResolver,
      }
    );
    if (!picked.ok) {
      return { ok: false, action, code: picked.code, message: picked.message };
    }
    resolvedLeft = picked.pair[0];
    resolvedRight = picked.pair[1];
  } else if (leftCanMove && currentRight) {
    const exclude = new Set([currentRight.id, ...Array.from(retainedExtraIds)]);
    const check = filterConceptsForSide(
      allConcepts,
      nextLeftTarget,
      exclude,
      branchConceptResolver
    );
    if (check.pool.length === 0) {
      return {
        ok: false,
        action,
        code:
          check.totalMatchingConstraints === 0
            ? "empty_pool"
            : "duplicate_exhausted",
        message: `Left side: ${check.emptyReason}`,
      };
    }
    resolvedLeft = pickRandom(check.pool, rng);
  } else if (rightCanMove && currentLeft) {
    const exclude = new Set([currentLeft.id, ...Array.from(retainedExtraIds)]);
    const check = filterConceptsForSide(
      allConcepts,
      nextRightTarget,
      exclude,
      branchConceptResolver
    );
    if (check.pool.length === 0) {
      return {
        ok: false,
        action,
        code:
          check.totalMatchingConstraints === 0
            ? "empty_pool"
            : "duplicate_exhausted",
        message: `Right side: ${check.emptyReason}`,
      };
    }
    resolvedRight = pickRandom(check.pool, rng);
  }

  if (!resolvedLeft || !resolvedRight) {
    return {
      ok: false,
      action,
      code: "empty_pool",
      message: "Unable to resolve two distinct concepts at the requested level.",
    };
  }

  let boundaryNote: string | undefined;
  if (!leftTarget.locked && !leftCanMove && leftStep.boundaryLevel) {
    boundaryNote = `Left side is already at its ${direction === "broaden" ? "broadest" : "deepest"} level (${getLevelLabel(leftStep.boundaryLevel)}).`;
  } else if (!rightTarget.locked && !rightCanMove && rightStep.boundaryLevel) {
    boundaryNote = `Right side is already at its ${direction === "broaden" ? "broadest" : "deepest"} level (${getLevelLabel(rightStep.boundaryLevel)}).`;
  }

  const movedSummary = [
    leftCanMove ? `Left → ${getLevelLabel(nextLeftTarget.level)}` : null,
    rightCanMove ? `Right → ${getLevelLabel(nextRightTarget.level)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    ok: true,
    action,
    concepts: [resolvedLeft, resolvedRight, ...extraAccreted],
    nextLeftTarget,
    nextRightTarget,
    description: `${direction === "broaden" ? "Broadened" : "Deepened"} scope (${movedSummary}).`,
    boundaryNote,
  };
}
