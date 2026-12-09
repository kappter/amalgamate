import { getDisciplineMeta } from "@/modules/concept-banks";
import {
  filterConceptsForSide,
  formatSideTargetSummary,
  type BranchConceptResolver,
  type SideTargetConfig,
} from "@/modules/exploration";
import type { Concept, DisciplineId } from "@/modules/types";

/** Adding a constituent respects the left source but never replaces a locked orb. */
export function getLeftBankAccretionSource(
  allConcepts: readonly Concept[],
  leftTarget: SideTargetConfig,
  existingIds: ReadonlySet<string>,
  branchConceptResolver?: BranchConceptResolver
) {
  const result = filterConceptsForSide(allConcepts, leftTarget, existingIds, branchConceptResolver);
  const unconstrained = !leftTarget.branchTargetKey && leftTarget.discipline === "any" && leftTarget.level === "any";
  return {
    ...result,
    label: unconstrained
      ? "Channel A source: All available concepts"
      : `Channel A source: ${formatSideTargetSummary({ ...leftTarget, locked: false })}`,
  };
}

export function searchAccretionCandidates(
  concepts: readonly Concept[],
  query: string,
  discipline: DisciplineId | "all",
  existingIds: ReadonlySet<string>
): Concept[] {
  const normalized = query.trim().toLowerCase();
  return concepts.filter((concept) => {
    if (existingIds.has(concept.id)) return false;
    if (discipline !== "all" && concept.discipline !== discipline) return false;
    if (!normalized) return true;
    return [concept.name, concept.definition, concept.subtopic, getDisciplineMeta(concept.discipline).label]
      .some((value) => value.toLowerCase().includes(normalized));
  });
}

export function isEligibleAccretionCandidate(
  conceptId: string,
  pool: readonly Concept[],
  existingIds: ReadonlySet<string>
): boolean {
  return !existingIds.has(conceptId) && pool.some((concept) => concept.id === conceptId);
}

/** Uniform single draw from the eligible source. Empty means no addition, never fallback. */
export function pickRandomAccretionCandidate(
  pool: readonly Concept[],
  random: () => number = Math.random
): Concept | null {
  if (pool.length === 0) return null;
  const sample = random();
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(sample * pool.length)));
  return pool[index] ?? null;
}
