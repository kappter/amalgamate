import { describe, expect, it } from "vitest";
import { SEED_CONCEPTS } from "@/modules/concept-banks";
import { branchConfigurationByAccretion, createRootEncounter } from "@/modules/lineage";
import { DEFAULT_SIDE_TARGET } from "@/modules/exploration";
import type { Concept } from "@/modules/types";
import { getLeftBankAccretionSource, isEligibleAccretionCandidate, pickRandomAccretionCandidate, searchAccretionCandidates } from "./accretionLibrary";

const imported: Concept[] = [
  { ...SEED_CONCEPTS[0], id: "import-a-existing", name: "Existing A", discipline: "custom", difficulty: "foundational" },
  { ...SEED_CONCEPTS[1], id: "import-a-next", name: "Next A", discipline: "custom", difficulty: "advanced" },
  { ...SEED_CONCEPTS[2], id: "import-b-other", name: "Other B", discipline: "custom", difficulty: "advanced" },
];
const all = [...SEED_CONCEPTS, ...imported];
const branchResolver = (key: string) => key === "bank-a::root"
  ? new Set(["import-a-existing", "import-a-next"])
  : new Set<string>();

describe("left-bank add-entity UI scope", () => {
  it("draws one uniformly indexed eligible concept with injected randomness, and never falls back from an empty pool", () => {
    expect(pickRandomAccretionCandidate(imported, () => 0)).toBe(imported[0]);
    expect(pickRandomAccretionCandidate(imported, () => 0.5)).toBe(imported[1]);
    expect(pickRandomAccretionCandidate(imported, () => 0.999)).toBe(imported[2]);
    let called = false;
    expect(pickRandomAccretionCandidate([], () => { called = true; return 0; })).toBeNull();
    expect(called).toBe(false);
  });

  it("retains every original constituent through repeated random additions and stops when the chosen branch is exhausted", () => {
    const root = createRootEncounter({ conceptIds: [SEED_CONCEPTS[0].id, "import-a-existing"], mode: "random" }).version;
    const target = { ...DEFAULT_SIDE_TARGET, branchTargetKey: "bank-a::root" };
    const existing = new Set(root.constituents.map((constituent) => constituent.conceptId));
    const candidate = pickRandomAccretionCandidate(getLeftBankAccretionSource(all, target, existing, branchResolver).pool, () => 0);
    expect(candidate?.id).toBe("import-a-next");
    const branch = branchConfigurationByAccretion({ parentVersion: root, existingVersionsInAmalgamation: [root], addedConceptId: candidate!.id });
    expect(branch.constituents.slice(0, root.constituents.length)).toEqual(root.constituents);
    expect(branch.constituents).toHaveLength(root.constituents.length + 1);
    expect(root.constituents).toHaveLength(2);
    const nextIds = new Set(branch.constituents.map((constituent) => constituent.conceptId));
    expect(pickRandomAccretionCandidate(getLeftBankAccretionSource(all, target, nextIds, branchResolver).pool, () => 0)).toBeNull();
  });

  it("uses imported branch concepts, excludes existing IDs and other banks, and ignores the left lock", () => {
    const source = getLeftBankAccretionSource(all, {
      ...DEFAULT_SIDE_TARGET,
      locked: true,
      branchTargetKey: "bank-a::root",
      branchLabel: "Bank A: Root",
    }, new Set(["import-a-existing"]), branchResolver);
    expect(source.pool.map((concept) => concept.id)).toEqual(["import-a-next"]);
    expect(source.label).toContain("Bank A: Root");
  });

  it("respects the left level filter without silently broadening an empty source", () => {
    const source = getLeftBankAccretionSource(all, {
      ...DEFAULT_SIDE_TARGET,
      level: "graduate",
      branchTargetKey: "bank-a::root",
      branchLabel: "Bank A: Root",
    }, new Set(), branchResolver);
    expect(source.pool).toEqual([]);
    expect(source.emptyReason).toContain("No concepts");
  });

  it("reports exhaustion instead of offering duplicates or falling back to the seed library", () => {
    const source = getLeftBankAccretionSource(all, {
      ...DEFAULT_SIDE_TARGET,
      branchTargetKey: "bank-a::root",
    }, new Set(["import-a-existing", "import-a-next"]), branchResolver);
    expect(source.pool).toEqual([]);
    expect(source.emptyReason).toContain("already active");
  });

  it("uses all available concepts for an unconstrained left source and honors discipline constraints", () => {
    const source = getLeftBankAccretionSource(all, DEFAULT_SIDE_TARGET, new Set([SEED_CONCEPTS[0].id]));
    expect(source.pool).toContain(imported[2]);
    expect(source.pool.some((concept) => concept.id === SEED_CONCEPTS[0].id)).toBe(false);
    expect(source.label).toContain("All available");
    const custom = getLeftBankAccretionSource(all, { ...DEFAULT_SIDE_TARGET, discipline: "custom" }, new Set());
    expect(custom.pool).toEqual(imported);
  });

  it("searches imported candidates and rejects stale or already-present selections", () => {
    expect(searchAccretionCandidates(imported, "next a", "all", new Set())).toEqual([imported[1]]);
    expect(isEligibleAccretionCandidate("import-a-next", [imported[1]], new Set())).toBe(true);
    expect(isEligibleAccretionCandidate("import-a-next", [imported[2]], new Set())).toBe(false);
    expect(isEligibleAccretionCandidate("import-a-next", imported, new Set(["import-a-next"]))).toBe(false);
  });
});
