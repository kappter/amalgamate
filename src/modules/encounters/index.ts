import type { Concept, DisciplineId, EncounterMode } from "../types";

export type RandomFn = () => number;

export interface GeneratedEncounterPair {
  mode: Exclude<EncounterMode, "demo">;
  focusDiscipline?: DisciplineId;
  concepts: [Concept, Concept];
  /** Index 0 is anchored in Focus Mode */
  anchoredConceptId?: string;
}

function pickRandomItem<T>(items: readonly T[], rng: RandomFn): T {
  const index = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[index];
}

/**
 * Generates an encounter between two distinct concepts drawn randomly across
 * all available banks. Never pairs a concept with itself, and avoids immediately
 * repeating the previous pair key when alternatives exist.
 */
export function generateRandomEncounter(
  concepts: readonly Concept[],
  options: {
    rng?: RandomFn;
    previousCanonicalKey?: string | null;
  } = {}
): GeneratedEncounterPair {
  const rng = options.rng ?? Math.random;
  if (concepts.length < 2) {
    throw new Error("At least two distinct concepts are required to initiate an encounter.");
  }

  for (let attempt = 0; attempt < 12; attempt++) {
    const first = pickRandomItem(concepts, rng);
    const remaining = concepts.filter((c) => c.id !== first.id);
    const second = pickRandomItem(remaining, rng);

    const key = [first.id, second.id].sort().join("|");
    if (!options.previousCanonicalKey || key !== options.previousCanonicalKey || concepts.length === 2) {
      return {
        mode: "random",
        concepts: [first, second],
      };
    }
  }

  const first = pickRandomItem(concepts, rng);
  const remaining = concepts.filter((c) => c.id !== first.id);
  const second = pickRandomItem(remaining, rng);
  return {
    mode: "random",
    concepts: [first, second],
  };
}

/**
 * Focus Mode: anchor one concept strictly within the chosen discipline while
 * drawing the second concept from the broader conceptual universe (distinct
 * from the anchored concept).
 */
export function generateFocusEncounter(
  concepts: readonly Concept[],
  focusDiscipline: DisciplineId,
  options: {
    rng?: RandomFn;
    previousCanonicalKey?: string | null;
    /** Optional preference to draw the partner from outside the anchored discipline when possible */
    preferCrossDisciplinary?: boolean;
  } = {}
): GeneratedEncounterPair {
  const rng = options.rng ?? Math.random;
  const disciplinePool = concepts.filter((c) => c.discipline === focusDiscipline);
  if (disciplinePool.length === 0) {
    throw new Error(`No concepts available for discipline "${focusDiscipline}".`);
  }

  const allOthersExist = concepts.length >= 2;
  if (!allOthersExist) {
    throw new Error("At least two distinct concepts are required to initiate a Focus encounter.");
  }

  for (let attempt = 0; attempt < 12; attempt++) {
    const anchored = pickRandomItem(disciplinePool, rng);
    let universePool = concepts.filter((c) => c.id !== anchored.id);

    if (options.preferCrossDisciplinary) {
      const outsidePool = universePool.filter(
        (c) => c.discipline !== focusDiscipline
      );
      if (outsidePool.length > 0) {
        universePool = outsidePool;
      }
    }

    const partner = pickRandomItem(universePool, rng);
    const key = [anchored.id, partner.id].sort().join("|");
    if (!options.previousCanonicalKey || key !== options.previousCanonicalKey || universePool.length === 1) {
      return {
        mode: "focus",
        focusDiscipline,
        concepts: [anchored, partner],
        anchoredConceptId: anchored.id,
      };
    }
  }

  const anchored = pickRandomItem(disciplinePool, rng);
  const partner = pickRandomItem(
    concepts.filter((c) => c.id !== anchored.id),
    rng
  );
  return {
    mode: "focus",
    focusDiscipline,
    concepts: [anchored, partner],
    anchoredConceptId: anchored.id,
  };
}
