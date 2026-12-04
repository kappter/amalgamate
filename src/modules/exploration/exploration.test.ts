import { describe, expect, it } from "vitest";
import { SEED_CONCEPTS } from "../concept-banks";
import {
  DEFAULT_SIDE_TARGET,
  executeCompassAction,
  filterConceptsForSide,
  type SideTargetConfig,
} from "./index";

describe("Workstreams B & C: Exploration Compass (E01) & Independent Targeting (E02)", () => {
  it("supports Foundational Physics x Advanced Music with zero constraint relaxation", () => {
    const leftTarget: SideTargetConfig = {
      discipline: "physics-astronomy",
      level: "foundational",
      locked: false,
    };
    const rightTarget: SideTargetConfig = {
      discipline: "music",
      level: "advanced",
      locked: false,
    };

    const res = executeCompassAction("explore", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [SEED_CONCEPTS[0], SEED_CONCEPTS[1]],
      leftTarget,
      rightTarget,
      rng: () => 0.25,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.concepts).toHaveLength(2);
    expect(res.concepts[0].discipline).toBe("physics-astronomy");
    expect(res.concepts[0].difficulty).toBe("foundational");
    expect(res.concepts[1].discipline).toBe("music");
    expect(res.concepts[1].difficulty).toBe("advanced");
    expect(res.concepts[0].id).not.toBe(res.concepts[1].id);
  });

  it("supports same-discipline Biology x Biology while strictly preventing duplicate constituent IDs", () => {
    const bioTarget: SideTargetConfig = {
      discipline: "biology",
      level: "any",
      locked: false,
    };

    for (let i = 0; i < 20; i++) {
      const res = executeCompassAction("explore", {
        allConcepts: SEED_CONCEPTS,
        currentConcepts: [SEED_CONCEPTS[0], SEED_CONCEPTS[1]],
        leftTarget: bioTarget,
        rightTarget: bioTarget,
        rng: () => (i * 0.047) % 1,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.concepts[0].discipline).toBe("biology");
      expect(res.concepts[1].discipline).toBe("biology");
      expect(res.concepts[0].id).not.toBe(res.concepts[1].id);
    }
  });

  it("supports Advanced Mathematics x Any Discipline", () => {
    const res = executeCompassAction("explore", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [SEED_CONCEPTS[0], SEED_CONCEPTS[1]],
      leftTarget: { discipline: "mathematics", level: "advanced", locked: false },
      rightTarget: DEFAULT_SIDE_TARGET,
      rng: () => 0.5,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.concepts[0].discipline).toBe("mathematics");
    expect(res.concepts[0].difficulty).toBe("advanced");
    expect(res.concepts[0].id).not.toBe(res.concepts[1].id);
  });

  it("supports a locked concept x randomly selected foundational concepts", () => {
    const lockedConcept = SEED_CONCEPTS.find(
      (c) => c.discipline === "music" && c.difficulty === "advanced"
    )!;
    const otherConcept = SEED_CONCEPTS.find((c) => c.id !== lockedConcept.id)!;

    const res = executeCompassAction("explore", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [lockedConcept, otherConcept],
      leftTarget: { discipline: "any", level: "any", locked: true },
      rightTarget: { discipline: "any", level: "foundational", locked: false },
      rng: () => 0.3,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.concepts[0].id).toBe(lockedConcept.id);
    expect(res.concepts[1].difficulty).toBe("foundational");
    expect(res.concepts[1].id).not.toBe(lockedConcept.id);
  });

  it("never silently relaxes constraints when a discipline+level selection pool is empty", () => {
    // Music has no graduate concepts in seed-bank-v1.json
    const emptyPool = filterConceptsForSide(SEED_CONCEPTS, {
      discipline: "music",
      level: "graduate",
    });
    expect(emptyPool.pool).toHaveLength(0);
    expect(emptyPool.emptyReason).toContain("No concepts");

    const res = executeCompassAction("explore", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [SEED_CONCEPTS[0], SEED_CONCEPTS[1]],
      leftTarget: { discipline: "music", level: "graduate", locked: false },
      rightTarget: DEFAULT_SIDE_TARGET,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("empty_pool");
  });

  it("replaces Left or Right independently while preserving the opposite side and any accreted concepts", () => {
    const [c0, c1, c2] = SEED_CONCEPTS.slice(0, 3);
    const resLeft = executeCompassAction("left", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [c0, c1, c2],
      leftTarget: { discipline: "biology", level: "foundational", locked: false },
      rightTarget: DEFAULT_SIDE_TARGET,
      rng: () => 0.1,
    });

    expect(resLeft.ok).toBe(true);
    if (!resLeft.ok) return;
    expect(resLeft.concepts).toHaveLength(3);
    expect(resLeft.concepts[0].discipline).toBe("biology");
    expect(resLeft.concepts[1].id).toBe(c1.id);
    expect(resLeft.concepts[2].id).toBe(c2.id);
    expect(new Set(resLeft.concepts.map((c) => c.id)).size).toBe(3);

    // Locked side refuses replacement gracefully
    const lockedRes = executeCompassAction("right", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [c0, c1],
      leftTarget: DEFAULT_SIDE_TARGET,
      rightTarget: { discipline: "any", level: "any", locked: true },
    });
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) {
      expect(lockedRes.code).toBe("locked");
    }
  });

  it("traverses actual populated hierarchy levels with Up (broaden) and Down (deepen) and reports boundaries honestly", () => {
    const bioFoundational = SEED_CONCEPTS.find(
      (c) => c.discipline === "biology" && c.difficulty === "foundational"
    )!;
    const bioIntermediate = SEED_CONCEPTS.find(
      (c) => c.discipline === "biology" && c.difficulty === "intermediate"
    )!;

    // Broaden from foundational Biology -> hits top boundary honestly without dropping discipline!
    const atTop = executeCompassAction("broaden", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [bioFoundational, bioIntermediate],
      leftTarget: { discipline: "biology", level: "foundational", locked: false },
      rightTarget: { discipline: "biology", level: "foundational", locked: false },
    });
    expect(atTop.ok).toBe(false);
    if (!atTop.ok) {
      expect(atTop.code).toBe("boundary_top");
    }

    // Deepen from foundational Biology -> intermediate Biology
    const deepened = executeCompassAction("deepen", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [bioFoundational, bioIntermediate],
      leftTarget: { discipline: "biology", level: "foundational", locked: false },
      rightTarget: { discipline: "biology", level: "foundational", locked: false },
      rng: () => 0.2,
    });
    expect(deepened.ok).toBe(true);
    if (!deepened.ok) return;
    expect(deepened.nextLeftTarget.level).toBe("intermediate");
    expect(deepened.nextRightTarget.level).toBe("intermediate");
    expect(deepened.concepts[0].difficulty).toBe("intermediate");
    expect(deepened.concepts[1].difficulty).toBe("intermediate");
    expect(deepened.concepts[0].discipline).toBe("biology");
    expect(deepened.concepts[1].discipline).toBe("biology");
  });

  it("supports Fringe uncertainty filter and unrestricted Drift mode", () => {
    const fringeCheck = filterConceptsForSide(SEED_CONCEPTS, {
      discipline: "any",
      level: "fringe",
    });
    expect(fringeCheck.pool.length).toBeGreaterThanOrEqual(1);
    expect(fringeCheck.pool.every((c) => c.uncertainty === "fringe")).toBe(true);

    const drifted = executeCompassAction("drift", {
      allConcepts: SEED_CONCEPTS,
      currentConcepts: [SEED_CONCEPTS[0], SEED_CONCEPTS[1]],
      leftTarget: { discipline: "music", level: "graduate", locked: true },
      rightTarget: { discipline: "music", level: "graduate", locked: true },
      rng: () => 0.42,
    });
    expect(drifted.ok).toBe(true);
    if (!drifted.ok) return;
    expect(drifted.concepts).toHaveLength(2);
    expect(drifted.concepts[0].id).not.toBe(drifted.concepts[1].id);
  });
});
