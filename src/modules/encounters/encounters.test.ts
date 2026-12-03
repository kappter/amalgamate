import { describe, expect, it } from "vitest";
import {
  createUserProposedConcept,
  searchConcepts,
  SEED_BANK_INFO,
  SEED_CONCEPTS,
  SEED_DISCIPLINES,
} from "../concept-banks";
import {
  generateFocusEncounter,
  generateRandomEncounter,
} from "./index";

describe("Foundational concept bank", () => {
  it("contains 100 unique seed concepts distributed across all 10 required disciplines", () => {
    expect(SEED_BANK_INFO.bankVersion).toBe("1.0.0");
    expect(SEED_DISCIPLINES).toHaveLength(10);
    expect(SEED_CONCEPTS).toHaveLength(100);

    const ids = new Set(SEED_CONCEPTS.map((c) => c.id));
    expect(ids.size).toBe(100);

    for (const discipline of SEED_DISCIPLINES) {
      const count = SEED_CONCEPTS.filter(
        (c) => c.discipline === discipline.id
      ).length;
      expect(count).toBe(10);
    }

    for (const concept of SEED_CONCEPTS) {
      expect(concept.name.trim().length).toBeGreaterThan(0);
      expect(concept.definition.trim().length).toBeGreaterThan(15);
      expect(concept.source).toBe("seed");
      expect(concept.bankId).toBe(SEED_BANK_INFO.bankId);
    }
  });

  it("supports filtering and user-proposed concept creation", () => {
    const custom = createUserProposedConcept({
      name: "Thermal Updraft",
      definition: "Rising warm air currents driven by surface solar heating.",
      discipline: "physics-astronomy",
    });
    expect(custom.id).toMatch(/^concept_user_thermal_updraft_/);
    expect(custom.source).toBe("user_proposed");

    const results = searchConcepts("updraft", { customConcepts: [custom] });
    expect(results.map((c) => c.id)).toContain(custom.id);
  });
});

describe("Encounter generation", () => {
  it("Random Mode always pairs two distinct concepts across repeated draws", () => {
    let seed = 0.13;
    const deterministicRng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    for (let i = 0; i < 40; i++) {
      const encounter = generateRandomEncounter(SEED_CONCEPTS, {
        rng: deterministicRng,
      });
      expect(encounter.mode).toBe("random");
      expect(encounter.concepts[0].id).not.toBe(encounter.concepts[1].id);
    }
  });

  it("Random Mode avoids repeating the immediate previous canonical pair when possible", () => {
    const smallPool = SEED_CONCEPTS.slice(0, 4);
    const prevKey = [smallPool[0].id, smallPool[1].id].sort().join("|");

    let callCount = 0;
    const sequence = [0, 0, 0.75, 0.99];
    const rng = () => sequence[callCount++ % sequence.length];

    const encounter = generateRandomEncounter(smallPool, {
      rng,
      previousCanonicalKey: prevKey,
    });
    const nextKey = [encounter.concepts[0].id, encounter.concepts[1].id]
      .sort()
      .join("|");
    expect(nextKey).not.toBe(prevKey);
  });

  it("Focus Mode anchors one concept strictly in the chosen discipline and pairs a distinct partner", () => {
    const encounter = generateFocusEncounter(SEED_CONCEPTS, "music", {
      preferCrossDisciplinary: true,
    });

    expect(encounter.mode).toBe("focus");
    expect(encounter.focusDiscipline).toBe("music");
    expect(encounter.concepts[0].discipline).toBe("music");
    expect(encounter.anchoredConceptId).toBe(encounter.concepts[0].id);
    expect(encounter.concepts[1].id).not.toBe(encounter.concepts[0].id);
    expect(encounter.concepts[1].discipline).not.toBe("music");
  });

  it("throws clearly when fewer than two concepts are provided", () => {
    expect(() => generateRandomEncounter([SEED_CONCEPTS[0]])).toThrow();
    expect(() =>
      generateFocusEncounter([SEED_CONCEPTS[0]], "physics-astronomy")
    ).toThrow();
  });
});
