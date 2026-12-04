/**
 * Milestone 0.1 ("The Dance") — Peripheral Drawer State Machine,
 * Gesture Classifier, and Contextual Contemplation Prompts.
 *
 * Kept framework-agnostic so drawer state transitions, gesture thresholds,
 * keyboard alternatives, and nonblocking prompts can be thoroughly unit-tested.
 */

export type DrawerSide = "none" | "left" | "right";

export type DrawerAction =
  | { type: "open_left" }
  | { type: "open_right" }
  | { type: "toggle_left" }
  | { type: "toggle_right" }
  | { type: "close" }
  | { type: "swipe_left" }
  | { type: "swipe_right" };

/**
 * Pure drawer state reducer (D03, D04).
 *
 * Proposed mapping from docs/THE_DANCE.md (configurable pending review):
 * - Left drawer: Concept investigation, conception notes & lineage tree
 * - Right drawer: Independent evaluation ("The Buzz"), concise rationale & contributions
 *
 * Swipe transitions:
 * - Closed + swipe_right -> open Left drawer (pull from left into center)
 * - Closed + swipe_left  -> open Right drawer (pull from right into center)
 * - Left open + swipe_left -> dismiss to Closed
 * - Right open + swipe_right -> dismiss to Closed
 */
export function reduceDrawerState(
  current: DrawerSide,
  action: DrawerAction
): DrawerSide {
  switch (action.type) {
    case "open_left":
      return "left";
    case "open_right":
      return "right";
    case "toggle_left":
      return current === "left" ? "none" : "left";
    case "toggle_right":
      return current === "right" ? "none" : "right";
    case "close":
      return "none";
    case "swipe_right":
      if (current === "right") return "none";
      if (current === "none") return "left";
      return "left";
    case "swipe_left":
      if (current === "left") return "none";
      if (current === "none") return "right";
      return "right";
  }
}

export interface SwipeGestureInput {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elapsedMs: number;
  viewportWidth: number;
  /** True when the gesture originated inside an input, textarea, select, or slider */
  startedInInteractiveControl?: boolean;
  /** Minimum horizontal travel in px (default 56) */
  minDistancePx?: number;
  /** Minimum ratio of |dx| / |dy| to avoid hijacking vertical scroll (default 1.5) */
  horizontalDominanceRatio?: number;
  /** Edge guard width in px to avoid clashing with browser back/forward swipes (default 20) */
  browserEdgeGuardPx?: number;
  /** Maximum swipe duration in ms (default 900) */
  maxDurationMs?: number;
}

export type SwipeDirection = "left" | "right" | null;

/**
 * Classifies touch/pointer travel into an intentional horizontal drawer swipe
 * while rejecting vertical scrolling, slow drags, form-control drags, and
 * extreme browser-edge navigation swipes (D04).
 */
export function classifyHorizontalSwipe(
  input: SwipeGestureInput
): SwipeDirection {
  const {
    startX,
    startY,
    endX,
    endY,
    elapsedMs,
    viewportWidth,
    startedInInteractiveControl = false,
    minDistancePx = 56,
    horizontalDominanceRatio = 1.5,
    browserEdgeGuardPx = 20,
    maxDurationMs = 900,
  } = input;

  if (startedInInteractiveControl) return null;
  if (elapsedMs < 0 || elapsedMs > maxDurationMs) return null;

  // Respect mobile browser back/forward swipe gutters at extreme screen edges
  if (
    viewportWidth > browserEdgeGuardPx * 3 &&
    (startX < browserEdgeGuardPx || startX > viewportWidth - browserEdgeGuardPx)
  ) {
    return null;
  }

  const dx = endX - startX;
  const dy = endY - startY;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (absX < minDistancePx) return null;
  if (absY > 0 && absX / absY < horizontalDominanceRatio) return null;

  return dx > 0 ? "right" : "left";
}

/**
 * Classifies touch gestures on the contemplation stage into horizontal drawer
 * swipes (left/right) or vertical exploration gestures (up = select Potential
 * with confirmation, down = Next Encounter) while strictly guarding against
 * normal page scrolling, text selection, form controls, open drawers, and
 * mobile OS/browser edge gestures (M1.1 E04).
 */
export function classifyStageSwipe(
  input: StageSwipeGestureInput
): StageSwipeDirection {
  const {
    startX,
    startY,
    endX,
    endY,
    elapsedMs,
    viewportWidth,
    viewportHeight,
    startedInInteractiveControl = false,
    drawerOpen = false,
    hasTextSelection = false,
    scrollYAtStart = 0,
    scrollYAtEnd = 0,
    minVerticalDistancePx = 68,
    verticalDominanceRatio = 1.65,
    topEdgeGuardPx = 72,
    bottomEdgeGuardPx = 44,
    maxDurationMs = 750,
  } = input;

  if (startedInInteractiveControl || hasTextSelection) return null;

  // Horizontal drawer gestures remain supported (including dismissing an open drawer)
  const horizontal = classifyHorizontalSwipe(input);
  if (horizontal) return horizontal;

  // Vertical stage swipes are ONLY active on the unobstructed contemplation stage
  if (drawerOpen) return null;
  if (elapsedMs < 0 || elapsedMs > maxDurationMs) return null;

  // If the page actually scrolled during the touch, treat it as scrolling, never a swipe action
  if (Math.abs(scrollYAtEnd - scrollYAtStart) > 8) return null;

  // Guard top edge (pull-to-refresh / browser chrome) and bottom edge (OS home gesture bar)
  if (
    viewportHeight > (topEdgeGuardPx + bottomEdgeGuardPx) * 2 &&
    (startY < topEdgeGuardPx || startY > viewportHeight - bottomEdgeGuardPx)
  ) {
    return null;
  }

  const dx = endX - startX;
  const dy = endY - startY;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (absY < minVerticalDistancePx) return null;
  if (absX > 0 && absY / absX < verticalDominanceRatio) return null;

  // Swipe up (dy < 0) -> Potential confirmation; Swipe down (dy > 0) -> Next Encounter
  return dy < 0 ? "up" : "down";
}

export interface ContemplationPrompt {
  id:
    | "uninspected"
    | "branched_constellation"
    | "pioneer_opportunity"
    | "active_revisit"
    | "open_contemplation";
  headline: string;
  body: string;
}

/**
 * Selects a contextual, nonblocking contemplation prompt (D06).
 * Encourages careful independent judgment without forced delays or pressure to
 * invent a connection.
 */
export function getContemplationPrompt(context: {
  uninspectedCount: number;
  constituentCount: number;
  isBranchedVersion: boolean;
  evaluationEventCount: number;
  isUnexaminedLocal: boolean;
}): ContemplationPrompt {
  if (context.uninspectedCount > 0) {
    const noun = context.uninspectedCount === 1 ? "concept" : "concepts";
    return {
      id: "uninspected",
      headline: "Know the concepts before judging",
      body: `${context.uninspectedCount} ${noun} here ${context.uninspectedCount === 1 ? "has" : "have"} not yet been inspected. Open the Investigation drawer or tap an orb to verify definitions before recording your judgment.`,
    };
  }

  if (context.isBranchedVersion && context.evaluationEventCount === 0) {
    return {
      id: "branched_constellation",
      headline: "Evaluate this new configuration independently",
      body: `This ${context.constituentCount}-concept branch starts with a clean slate. Did the newly introduced constituent change what is possible between them?`,
    };
  }

  if (context.isUnexaminedLocal) {
    return {
      id: "pioneer_opportunity",
      headline: "First local consideration",
      body: "No evaluation has been recorded for this configuration in your local universe yet. Take a moment—an honest rejection or open question is just as valuable as a novel bridge.",
    };
  }

  if (context.evaluationEventCount > 0) {
    return {
      id: "active_revisit",
      headline: "Reconsidering an active encounter",
      body: `You have recorded ${context.evaluationEventCount} prior ${context.evaluationEventCount === 1 ? "evaluation" : "evaluations"} on this configuration. Submitting a revision appends a new timestamped position without erasing earlier thought.`,
    };
  }

  return {
    id: "open_contemplation",
    headline: "Room for independent thought",
    body: "Hold these ideas together quietly. Ask what conditions link them—or why they remain distinct.",
  };
}
export type StageSwipeDirection = "left" | "right" | "up" | "down" | null;

export interface StageSwipeGestureInput extends SwipeGestureInput {
  viewportHeight: number;
  /** True when a drawer or modal is currently open (vertical swipes must not hijack drawer scroll) */
  drawerOpen?: boolean;
  /** True when the user has an active non-empty text selection */
  hasTextSelection?: boolean;
  /** Current window scrollY at gesture start */
  scrollYAtStart?: number;
  /** Current window scrollY at gesture end */
  scrollYAtEnd?: number;
  /** Minimum vertical travel in px for intentional swipe-up / swipe-down (default 68) */
  minVerticalDistancePx?: number;
  /** Minimum ratio of |dy| / |dx| for vertical stage swipes (default 1.65) */
  verticalDominanceRatio?: number;
  /** Top edge guard in px to avoid clashing with browser pull-to-refresh (default 72) */
  topEdgeGuardPx?: number;
  /** Bottom edge guard in px to avoid clashing with mobile OS gesture bars (default 44) */
  bottomEdgeGuardPx?: number;
}
