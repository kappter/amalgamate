import seedBankRaw from "@/data/seed-bank-v1.json";
import type {
  Concept,
  DifficultyTier,
  DisciplineId,
  DisciplineMeta,
  SeedBankFile,
} from "../types";

const seedBank = seedBankRaw as SeedBankFile;

export const SEED_BANK_INFO = {
  bankId: seedBank.bankId,
  bankName: seedBank.bankName,
  bankVersion: seedBank.bankVersion,
  schemaVersion: seedBank.schemaVersion,
  description: seedBank.description,
} as const;

const DISCIPLINE_VISUALS: Record<
  DisciplineId,
  { accentHex: string; glowRgba: string }
> = {
  "physics-astronomy": {
    accentHex: "#60A5FA",
    glowRgba: "rgba(96, 165, 250, 0.34)",
  },
  mathematics: {
    accentHex: "#818CF8",
    glowRgba: "rgba(129, 140, 248, 0.34)",
  },
  "computer-science": {
    accentHex: "#38BDF8",
    glowRgba: "rgba(56, 189, 248, 0.34)",
  },
  biology: {
    accentHex: "#34D399",
    glowRgba: "rgba(52, 211, 153, 0.34)",
  },
  engineering: {
    accentHex: "#F59E0B",
    glowRgba: "rgba(245, 158, 11, 0.34)",
  },
  music: {
    accentHex: "#C084FC",
    glowRgba: "rgba(192, 132, 252, 0.34)",
  },
  philosophy: {
    accentHex: "#E5B567",
    glowRgba: "rgba(229, 181, 103, 0.36)",
  },
  language: {
    accentHex: "#F472B6",
    glowRgba: "rgba(244, 114, 182, 0.32)",
  },
  "art-design": {
    accentHex: "#FB7185",
    glowRgba: "rgba(251, 113, 133, 0.32)",
  },
  "human-experience": {
    accentHex: "#2DD4BF",
    glowRgba: "rgba(45, 212, 191, 0.34)",
  },
  custom: {
    accentHex: "#A78BFA",
    glowRgba: "rgba(167, 139, 250, 0.36)",
  },
};

export const SEED_DISCIPLINES: DisciplineMeta[] = seedBank.disciplines.map(
  (d) => ({
    ...d,
    ...DISCIPLINE_VISUALS[d.id],
  })
);

export const ALL_DISCIPLINES: DisciplineMeta[] = [
  ...SEED_DISCIPLINES,
  {
    id: "custom",
    label: "User-Proposed",
    shortLabel: "Custom",
    description: "Concepts introduced locally by the explorer during inquiry.",
    ...DISCIPLINE_VISUALS.custom,
  },
];

const DISCIPLINE_MAP = new Map<DisciplineId, DisciplineMeta>(
  ALL_DISCIPLINES.map((d) => [d.id, d])
);

export function getDisciplineMeta(disciplineId: DisciplineId): DisciplineMeta {
  return (
    DISCIPLINE_MAP.get(disciplineId) ?? {
      id: "custom",
      label: "User-Proposed",
      shortLabel: "Custom",
      description: "Concepts introduced locally by the explorer.",
      ...DISCIPLINE_VISUALS.custom,
    }
  );
}

export const DIFFICULTY_LABELS: Record<DifficultyTier, string> = {
  foundational: "Foundational",
  intermediate: "Intermediate",
  advanced: "Advanced",
  graduate: "Graduate",
  specialized: "Specialized",
};

/**
 * Hydrate the immutable seed library from the external JSON file.
 */
export const SEED_CONCEPTS: readonly Concept[] = Object.freeze(
  seedBank.concepts.map((raw) =>
    Object.freeze({
      ...raw,
      source: "seed" as const,
      bankId: seedBank.bankId,
      bankVersion: seedBank.bankVersion,
      version: 1,
    })
  )
);

/**
 * Combine seed concepts with user-proposed local concepts (and optional demo concepts).
 */
export function buildConceptCatalog(
  customConcepts: readonly Concept[] = [],
  extraConcepts: readonly Concept[] = []
): Map<string, Concept> {
  const catalog = new Map<string, Concept>();
  for (const concept of SEED_CONCEPTS) {
    catalog.set(concept.id, concept);
  }
  for (const concept of customConcepts) {
    catalog.set(concept.id, concept);
  }
  for (const concept of extraConcepts) {
    if (!catalog.has(concept.id)) {
      catalog.set(concept.id, concept);
    }
  }
  return catalog;
}

export function getAllAvailableConcepts(
  customConcepts: readonly Concept[] = []
): Concept[] {
  return [...SEED_CONCEPTS, ...customConcepts];
}

export function getConceptsByDiscipline(
  discipline: DisciplineId,
  customConcepts: readonly Concept[] = []
): Concept[] {
  return getAllAvailableConcepts(customConcepts).filter(
    (c) => c.discipline === discipline
  );
}

export function searchConcepts(
  query: string,
  options: {
    discipline?: DisciplineId | "all";
    difficulty?: DifficultyTier | "all";
    excludeIds?: readonly string[];
    customConcepts?: readonly Concept[];
  } = {}
): Concept[] {
  const {
    discipline = "all",
    difficulty = "all",
    excludeIds = [],
    customConcepts = [],
  } = options;
  const excluded = new Set(excludeIds);
  const normalized = query.trim().toLowerCase();

  return getAllAvailableConcepts(customConcepts).filter((concept) => {
    if (excluded.has(concept.id)) return false;
    if (discipline !== "all" && concept.discipline !== discipline) return false;
    if (difficulty !== "all" && concept.difficulty !== difficulty) return false;
    if (!normalized) return true;

    return (
      concept.name.toLowerCase().includes(normalized) ||
      concept.definition.toLowerCase().includes(normalized) ||
      concept.subtopic.toLowerCase().includes(normalized) ||
      getDisciplineMeta(concept.discipline)
        .label.toLowerCase()
        .includes(normalized)
    );
  });
}

export function createUserProposedConcept(input: {
  name: string;
  definition: string;
  discipline?: DisciplineId;
  subtopic?: string;
  difficulty?: DifficultyTier;
  id?: string;
  createdAt?: string;
}): Concept {
  const trimmedName = input.name.trim();
  const trimmedDefinition = input.definition.trim();
  if (!trimmedName) {
    throw new Error("A proposed concept requires a name.");
  }
  if (!trimmedDefinition) {
    throw new Error("A proposed concept requires a concise definition.");
  }

  const slug = trimmedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);

  const uniqueSuffix = Math.random().toString(36).slice(2, 8);
  const id = input.id ?? `concept_user_${slug || "idea"}_${uniqueSuffix}`;

  return {
    id,
    name: trimmedName,
    definition: trimmedDefinition,
    discipline: input.discipline ?? "custom",
    subtopic: input.subtopic?.trim() || "Explorer Contribution",
    difficulty: input.difficulty ?? "foundational",
    source: "user_proposed",
    bankId: "local_user_contributions",
    bankVersion: "local-1",
    version: 1,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
}
