import {
  DEFAULT_UNIVERSE_ID,
  SCHEMA_VERSION,
  type Amalgamation,
  type AmalgamationVersion,
  type Constituent,
  type ConstituentRole,
  type DisciplineId,
  type EncounterMode,
} from "../types";

export interface RoleMeta {
  id: ConstituentRole;
  label: string;
  description: string;
  sailboatExample: string;
}

export const CONSTITUENT_ROLES: readonly RoleMeta[] = [
  {
    id: "constituent",
    label: "Constituent",
    description: "Forms a core part of the emerging configuration.",
    sailboatExample: "Sail",
  },
  {
    id: "foundation",
    label: "Foundation",
    description: "Provides the underlying structure or capability.",
    sailboatExample: "Boat",
  },
  {
    id: "enabler",
    label: "Enabler",
    description: "Supplies a missing condition that makes the relationship work.",
    sailboatExample: "Wind",
  },
  {
    id: "connector",
    label: "Connector",
    description: "Links components so they can transfer force, signal, or meaning.",
    sailboatExample: "Rope",
  },
  {
    id: "structural_support",
    label: "Structural support",
    description: "Maintains geometry, tension, or stability of the configuration.",
    sailboatExample: "Mast",
  },
  {
    id: "regulator",
    label: "Regulator",
    description: "Controls, steers, or modulates the resulting behavior.",
    sailboatExample: "Steering",
  },
  {
    id: "constraint",
    label: "Constraint",
    description: "Defines boundaries or limits on what the configuration can do.",
    sailboatExample: "Water depth",
  },
  {
    id: "catalyst",
    label: "Catalyst",
    description: "Accelerates or facilitates realization without being consumed.",
    sailboatExample: "Improved materials",
  },
  {
    id: "application",
    label: "Application",
    description: "Gives the configuration a concrete purpose or context.",
    sailboatExample: "Transportation",
  },
  {
    id: "contradiction",
    label: "Contradiction",
    description: "Challenges feasibility or exposes a tension that demands resolution.",
    sailboatExample: "Insufficient stability",
  },
] as const;

export function getRoleMeta(role?: ConstituentRole): RoleMeta | undefined {
  if (!role) return undefined;
  return CONSTITUENT_ROLES.find((r) => r.id === role);
}

/**
 * Canonicalizes an unordered set of distinct concept IDs for duplicate detection
 * across configurations (docs/ARCHITECTURE.md invariant).
 */
export function canonicalizeConceptIds(conceptIds: readonly string[]): string {
  const unique = Array.from(new Set(conceptIds));
  unique.sort();
  return unique.join("|");
}

export function generateStableId(prefix: string): string {
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${timePart}_${randPart}`;
}

/**
 * Creates a new Amalgamation and its immutable root AmalgamationVersion (v1).
 */
export function createRootEncounter(input: {
  conceptIds: [string, string] | string[];
  mode: EncounterMode;
  focusDiscipline?: DisciplineId;
  anchoredConceptId?: string;
  initialRoles?: Partial<Record<string, ConstituentRole>>;
  universeId?: string;
  isDemo?: boolean;
  now?: string;
  amalgamationId?: string;
  versionId?: string;
}): { amalgamation: Amalgamation; version: AmalgamationVersion } {
  const uniqueIds = Array.from(new Set(input.conceptIds));
  if (uniqueIds.length < 2) {
    throw new Error("An encounter requires at least two distinct concepts.");
  }

  const now = input.now ?? new Date().toISOString();
  const universeId = input.universeId ?? DEFAULT_UNIVERSE_ID;
  const amalgamationId = input.amalgamationId ?? generateStableId("amalg");
  const versionId = input.versionId ?? generateStableId("ver");

  const constituents: Constituent[] = uniqueIds.map((conceptId) => ({
    conceptId,
    role: input.initialRoles?.[conceptId],
    anchored: input.anchoredConceptId === conceptId,
    addedAt: now,
  }));

  const amalgamation: Amalgamation = {
    id: amalgamationId,
    universeId,
    mode: input.mode,
    focusDiscipline: input.focusDiscipline,
    rootVersionId: versionId,
    createdAt: now,
    updatedAt: now,
    isDemo: input.isDemo,
  };

  const version: AmalgamationVersion = {
    id: versionId,
    amalgamationId,
    universeId,
    parentVersionId: null,
    versionNumber: 1,
    label: "v1",
    constituents,
    canonicalConceptKey: canonicalizeConceptIds(uniqueIds),
    createdAt: now,
    schemaVersion: SCHEMA_VERSION,
  };

  return { amalgamation, version };
}

/**
 * Branches an existing AmalgamationVersion by accreting a new distinct concept.
 *
 * Architectural commitments enforced here:
 * - Law II (Accretion): additional concepts may enter at any stage.
 * - Law III (Lineage): retains traceable parentVersionId and all prior constituents.
 * - Law IV (Independent Evaluation): returns a brand-new immutable version with a
 *   distinct ID; the parent version is never mutated and its votes are never copied.
 */
export function branchConfigurationByAccretion(input: {
  parentVersion: AmalgamationVersion;
  existingVersionsInAmalgamation: readonly AmalgamationVersion[];
  addedConceptId: string;
  role?: ConstituentRole;
  rationale?: string;
  now?: string;
  versionId?: string;
}): AmalgamationVersion {
  const { parentVersion, existingVersionsInAmalgamation, addedConceptId } = input;

  if (parentVersion.constituents.some((c) => c.conceptId === addedConceptId)) {
    throw new Error("This concept is already present in the current configuration.");
  }

  const now = input.now ?? new Date().toISOString();
  const nextVersionNumber =
    existingVersionsInAmalgamation.reduce(
      (max, v) => Math.max(max, v.versionNumber),
      0
    ) + 1;

  // Determine clear branch label: linear extensions increment (v2, v3),
  // parallel branches off an earlier parent get sibling notation (e.g., v2b).
  const siblingsOfParent = existingVersionsInAmalgamation.filter(
    (v) => v.parentVersionId === parentVersion.id
  );
  const label =
    siblingsOfParent.length === 0
      ? `v${nextVersionNumber}`
      : `v${nextVersionNumber} (${parentVersion.label}.${siblingsOfParent.length + 1})`;

  const newConstituent: Constituent = {
    conceptId: addedConceptId,
    role: input.role,
    addedAt: now,
    rationale: input.rationale?.trim() || undefined,
  };

  // Clone parent constituents defensively so parentVersion remains immutable.
  const nextConstituents: Constituent[] = [
    ...parentVersion.constituents.map((c) => ({ ...c })),
    newConstituent,
  ];

  return {
    id: input.versionId ?? generateStableId("ver"),
    amalgamationId: parentVersion.amalgamationId,
    universeId: parentVersion.universeId,
    parentVersionId: parentVersion.id,
    versionNumber: nextVersionNumber,
    label,
    constituents: nextConstituents,
    canonicalConceptKey: canonicalizeConceptIds(
      nextConstituents.map((c) => c.conceptId)
    ),
    addedConceptId,
    accretionReason: input.rationale?.trim() || undefined,
    createdAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
}

/**
 * Returns the ancestry chain from root (v1) down to targetVersionId.
 */
export function getVersionAncestry(
  targetVersionId: string,
  allVersions: readonly AmalgamationVersion[]
): AmalgamationVersion[] {
  const byId = new Map(allVersions.map((v) => [v.id, v]));
  const chain: AmalgamationVersion[] = [];
  const visited = new Set<string>();

  let current = byId.get(targetVersionId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.unshift(current);
    current = current.parentVersionId ? byId.get(current.parentVersionId) : undefined;
  }
  return chain;
}

/**
 * Returns all versions belonging to an amalgamation, ordered chronologically by versionNumber.
 */
export function getAmalgamationVersions(
  amalgamationId: string,
  allVersions: readonly AmalgamationVersion[]
): AmalgamationVersion[] {
  return allVersions
    .filter((v) => v.amalgamationId === amalgamationId)
    .sort((a, b) => a.versionNumber - b.versionNumber);
}

/**
 * Returns direct child branches created from a given version.
 */
export function getChildBranches(
  versionId: string,
  allVersions: readonly AmalgamationVersion[]
): AmalgamationVersion[] {
  return allVersions
    .filter((v) => v.parentVersionId === versionId)
    .sort((a, b) => a.versionNumber - b.versionNumber);
}
