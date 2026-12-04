import { describe, expect, it } from "vitest";
import {
  classifyHorizontalSwipe,
  classifyStageSwipe,
  getContemplationPrompt,
  reduceDrawerState,
} from "./drawers";

describe("Peripheral drawer state machine (D03, D04)", () => {
  it("opens, toggles, and closes left and right drawers deterministically", () => {
    expect(reduceDrawerState("none", { type: "open_left" })).toBe("left");
    expect(reduceDrawerState("left", { type: "toggle_left" })).toBe("none");
    expect(reduceDrawerState("left", { type: "toggle_right" })).toBe("right");
    expect(reduceDrawerState("right", { type: "toggle_right" })).toBe("none");
    expect(reduceDrawerState("right", { type: "close" })).toBe("none");
  });

  it("maps horizontal swipes to open from closed state and dismiss from open state", () => {
    // From closed canvas: swipe right pulls Left drawer in; swipe left pulls Right drawer in
    expect(reduceDrawerState("none", { type: "swipe_right" })).toBe("left");
    expect(reduceDrawerState("none", { type: "swipe_left" })).toBe("right");

    // From open drawer: opposite swipe dismisses back to contemplation canvas
    expect(reduceDrawerState("left", { type: "swipe_left" })).toBe("none");
    expect(reduceDrawerState("right", { type: "swipe_right" })).toBe("none");

    // Swiping further in the same direction keeps the open drawer stable
    expect(reduceDrawerState("left", { type: "swipe_right" })).toBe("left");
    expect(reduceDrawerState("right", { type: "swipe_left" })).toBe("right");
  });
});

describe("Scroll-safe horizontal swipe classifier (D04)", () => {
  it("recognizes crisp horizontal left and right swipes in the interior of the viewport", () => {
    expect(
      classifyHorizontalSwipe({
        startX: 180,
        startY: 320,
        endX: 290,
        endY: 332,
        elapsedMs: 220,
        viewportWidth: 390,
      })
    ).toBe("right");

    expect(
      classifyHorizontalSwipe({
        startX: 260,
        startY: 320,
        endX: 140,
        endY: 312,
        elapsedMs: 250,
        viewportWidth: 390,
      })
    ).toBe("left");
  });

  it("rejects vertical scrolling, short movements, slow drags, browser edge gutters, and form controls", () => {
    // Vertical scroll should never trigger drawer swipe
    expect(
      classifyHorizontalSwipe({
        startX: 200,
        startY: 400,
        endX: 245,
        endY: 220,
        elapsedMs: 240,
        viewportWidth: 390,
      })
    ).toBeNull();

    // Short jitter below minDistancePx
    expect(
      classifyHorizontalSwipe({
        startX: 200,
        startY: 300,
        endX: 230,
        endY: 302,
        elapsedMs: 180,
        viewportWidth: 390,
      })
    ).toBeNull();

    // Extreme browser edge swipe gutter (avoids iOS/Android back gesture conflict)
    expect(
      classifyHorizontalSwipe({
        startX: 8,
        startY: 300,
        endX: 150,
        endY: 300,
        elapsedMs: 200,
        viewportWidth: 390,
      })
    ).toBeNull();

    // Slow drag over maxDurationMs
    expect(
      classifyHorizontalSwipe({
        startX: 120,
        startY: 300,
        endX: 240,
        endY: 300,
        elapsedMs: 1200,
        viewportWidth: 390,
      })
    ).toBeNull();

    // Started inside textarea/slider/select
    expect(
      classifyHorizontalSwipe({
        startX: 120,
        startY: 300,
        endX: 240,
        endY: 300,
        elapsedMs: 180,
        viewportWidth: 390,
        startedInInteractiveControl: true,
      })
    ).toBeNull();
  });
});

describe("Milestone 1.1 Stage 4-way swipe classifier (E04)", () => {
  it("recognizes intentional swipe-up (Potential) and swipe-down (Next Encounter) while retaining horizontal drawer gestures", () => {
    expect(
      classifyStageSwipe({
        startX: 200,
        startY: 420,
        endX: 210,
        endY: 300,
        elapsedMs: 220,
        viewportWidth: 390,
        viewportHeight: 844,
      })
    ).toBe("up");

    expect(
      classifyStageSwipe({
        startX: 200,
        startY: 260,
        endX: 195,
        endY: 380,
        elapsedMs: 240,
        viewportWidth: 390,
        viewportHeight: 844,
      })
    ).toBe("down");

    expect(
      classifyStageSwipe({
        startX: 260,
        startY: 360,
        endX: 140,
        endY: 350,
        elapsedMs: 200,
        viewportWidth: 390,
        viewportHeight: 844,
      })
    ).toBe("left");
  });

  it("rejects vertical gestures during actual page scroll, text selection, open drawers, or OS/browser edge gutters", () => {
    expect(
      classifyStageSwipe({
        startX: 200,
        startY: 420,
        endX: 202,
        endY: 300,
        elapsedMs: 200,
        viewportWidth: 390,
        viewportHeight: 844,
        scrollYAtStart: 0,
        scrollYAtEnd: 60,
      })
    ).toBeNull();

    expect(
      classifyStageSwipe({
        startX: 200,
        startY: 420,
        endX: 202,
        endY: 300,
        elapsedMs: 200,
        viewportWidth: 390,
        viewportHeight: 844,
        drawerOpen: true,
      })
    ).toBeNull();

    expect(
      classifyStageSwipe({
        startX: 200,
        startY: 420,
        endX: 202,
        endY: 300,
        elapsedMs: 200,
        viewportWidth: 390,
        viewportHeight: 844,
        hasTextSelection: true,
      })
    ).toBeNull();

    expect(
      classifyStageSwipe({
        startX: 200,
        startY: 30,
        endX: 200,
        endY: 180,
        elapsedMs: 200,
        viewportWidth: 390,
        viewportHeight: 844,
      })
    ).toBeNull();

    expect(
      classifyStageSwipe({
        startX: 200,
        startY: 825,
        endX: 200,
        endY: 680,
        elapsedMs: 200,
        viewportWidth: 390,
        viewportHeight: 844,
      })
    ).toBeNull();
  });
});

describe("Contextual nonblocking contemplation prompts (D06)", () => {
  it("prioritizes inspecting unfamiliar concepts, then independent branch evaluation, pioneer opportunity, and active revisit", () => {
    expect(
      getContemplationPrompt({
        uninspectedCount: 2,
        constituentCount: 2,
        isBranchedVersion: false,
        evaluationEventCount: 0,
        isUnexaminedLocal: true,
      }).id
    ).toBe("uninspected");

    expect(
      getContemplationPrompt({
        uninspectedCount: 0,
        constituentCount: 3,
        isBranchedVersion: true,
        evaluationEventCount: 0,
        isUnexaminedLocal: true,
      }).id
    ).toBe("branched_constellation");

    expect(
      getContemplationPrompt({
        uninspectedCount: 0,
        constituentCount: 2,
        isBranchedVersion: false,
        evaluationEventCount: 0,
        isUnexaminedLocal: true,
      }).id
    ).toBe("pioneer_opportunity");

    expect(
      getContemplationPrompt({
        uninspectedCount: 0,
        constituentCount: 2,
        isBranchedVersion: false,
        evaluationEventCount: 2,
        isUnexaminedLocal: false,
      }).id
    ).toBe("active_revisit");
  });
});
