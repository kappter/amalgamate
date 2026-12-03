import { describe, expect, it } from "vitest";
import {
  getEvaluationsForVersion,
  recordEvaluation,
} from "../evaluations";
import {
  branchConfigurationByAccretion,
  canonicalizeConceptIds,
  createRootEncounter,
  getAmalgamationVersions,
  getChildBranches,
  getVersionAncestry,
} from "./index";
import type { Evaluation } from "../types";

describe("Configuration and lineage management", () => {
  it("canonicalizes unordered concept sets identically regardless of order", () => {
    const keyA = canonicalizeConceptIds([
      "concept_demo_sail",
      "concept_demo_boat",
      "concept_demo_wind",
    ]);
    const keyB = canonicalizeConceptIds([
      "concept_demo_wind",
      "concept_demo_sail",
      "concept_demo_boat",
    ]);
    expect(keyA).toBe(keyB);
  });

  it("creates an immutable root configuration and branches cleanly on accretion", () => {
    const { amalgamation, version: v1 } = createRootEncounter({
      conceptIds: ["concept_demo_sail", "concept_demo_boat"],
      mode: "random",
      now: "2026-12-02T10:00:00.000Z",
    });

    expect(v1.parentVersionId).toBeNull();
    expect(v1.versionNumber).toBe(1);
    expect(v1.constituents).toHaveLength(2);

    const v2 = branchConfigurationByAccretion({
      parentVersion: v1,
      existingVersionsInAmalgamation: [v1],
      addedConceptId: "concept_demo_wind",
      role: "enabler",
      rationale: "Supplies external kinetic energy.",
      now: "2026-12-02T10:05:00.000Z",
    });

    // Parent v1 must remain completely untouched
    expect(v1.constituents).toHaveLength(2);
    expect(v2.id).not.toBe(v1.id);
    expect(v2.amalgamationId).toBe(amalgamation.id);
    expect(v2.parentVersionId).toBe(v1.id);
    expect(v2.versionNumber).toBe(2);
    expect(v2.constituents).toHaveLength(3);
    expect(v2.constituents[2].role).toBe("enabler");
    expect(v2.accretionReason).toBe("Supplies external kinetic energy.");

    // Parallel sibling branch directly off v1
    const v3Sibling = branchConfigurationByAccretion({
      parentVersion: v1,
      existingVersionsInAmalgamation: [v1, v2],
      addedConceptId: "concept_demo_mast",
      role: "structural_support",
      now: "2026-12-02T10:06:00.000Z",
    });

    // Deeper extension off v2
    const v4Child = branchConfigurationByAccretion({
      parentVersion: v2,
      existingVersionsInAmalgamation: [v1, v2, v3Sibling],
      addedConceptId: "concept_demo_steering",
      role: "regulator",
      now: "2026-12-02T10:07:00.000Z",
    });

    const allVersions = [v1, v2, v3Sibling, v4Child];
    expect(getAmalgamationVersions(amalgamation.id, allVersions)).toHaveLength(4);
    expect(getChildBranches(v1.id, allVersions).map((v) => v.id)).toEqual([
      v2.id,
      v3Sibling.id,
    ]);
    expect(getVersionAncestry(v4Child.id, allVersions).map((v) => v.id)).toEqual(
      [v1.id, v2.id, v4Child.id]
    );
  });

  it("prevents introducing a concept already present in the configuration", () => {
    const { version: v1 } = createRootEncounter({
      conceptIds: ["concept_phys_resonance", "concept_mus_overtone_series"],
      mode: "random",
    });

    expect(() =>
      branchConfigurationByAccretion({
        parentVersion: v1,
        existingVersionsInAmalgamation: [v1],
        addedConceptId: "concept_phys_resonance",
      })
    ).toThrow(/already present/i);
  });

  it("isolates evaluations between parent and branched configurations (Law IV)", () => {
    const { amalgamation, version: v1 } = createRootEncounter({
      conceptIds: ["concept_demo_sail", "concept_demo_boat"],
      mode: "random",
    });

    const evaluations: Evaluation[] = [];
    const evalV1 = recordEvaluation({
      amalgamationId: amalgamation.id,
      versionId: v1.id,
      classification: "insufficient_information",
      rationale: "Needs an external propulsion source.",
      existingEvaluations: evaluations,
      now: "2026-12-02T10:01:00.000Z",
    });
    evaluations.push(evalV1);

    const v2 = branchConfigurationByAccretion({
      parentVersion: v1,
      existingVersionsInAmalgamation: [v1],
      addedConceptId: "concept_demo_wind",
      role: "enabler",
      now: "2026-12-02T10:02:00.000Z",
    });

    // Newly branched v2 must NOT inherit v1's evaluation
    expect(getEvaluationsForVersion(v2.id, evaluations)).toHaveLength(0);

    const evalV2 = recordEvaluation({
      amalgamationId: amalgamation.id,
      versionId: v2.id,
      classification: "already_established",
      rationale: "Wind completes the sailing configuration.",
      existingEvaluations: evaluations,
      now: "2026-12-02T10:03:00.000Z",
    });
    evaluations.push(evalV2);

    // v2's first evaluation is not a position change from v1, and v1 remains intact
    expect(evalV2.isPositionChange).toBe(false);
    expect(getEvaluationsForVersion(v1.id, evaluations)).toHaveLength(1);
    expect(getEvaluationsForVersion(v1.id, evaluations)[0].classification).toBe(
      "insufficient_information"
    );
    expect(getEvaluationsForVersion(v2.id, evaluations)).toHaveLength(1);
    expect(getEvaluationsForVersion(v2.id, evaluations)[0].classification).toBe(
      "already_established"
    );
  });
});
