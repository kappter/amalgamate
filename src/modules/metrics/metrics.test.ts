import { describe, expect, it } from "vitest";
import { createUserProposedConcept, SEED_CONCEPTS } from "../concept-banks";
import { createConceptionNote, recordEvaluation } from "../evaluations";
import {
  branchConfigurationByAccretion,
  createRootEncounter,
} from "../lineage";
import { deriveParticipationMetrics } from "./index";
import {
  createEmptyUniverseState,
  exportUniverseJson,
  importUniverseJson,
  loadLocalUniverseState,
  saveLocalUniverseState,
  type StorageAdapter,
} from "../persistence";

function createMemoryStorage(): StorageAdapter {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

describe("Derived participation metrics & persistence (M0 + M0.1 refinements)", () => {
  it("reconciles lifetime evaluations, canonical configurations, explicit pioneers, conception notes, position changes, accretions, and discipline coverage", () => {
    const state = createEmptyUniverseState("2026-12-02T12:00:00.000Z");

    // Encounter 1: Resonance (physics) + Counterpoint (music)
    const enc1 = createRootEncounter({
      conceptIds: ["concept_phys_resonance", "concept_mus_counterpoint"],
      mode: "random",
      now: "2026-12-02T12:01:00.000Z",
    });

    // Branch enc1 by introducing a user-proposed concept
    const customConcept = createUserProposedConcept({
      name: "Acoustic Room Geometry",
      definition: "Spatial reflections shaping standing waves in an enclosure.",
      discipline: "engineering",
      createdAt: "2026-12-02T12:02:00.000Z",
    });

    const enc1v2 = branchConfigurationByAccretion({
      parentVersion: enc1.version,
      existingVersionsInAmalgamation: [enc1.version],
      addedConceptId: customConcept.id,
      role: "constraint",
      rationale: "Room geometry governs which resonant modes survive.",
      now: "2026-12-02T12:03:00.000Z",
    });

    // Encounter 2: Mycelial Network (biology) + Cache (computer-science)
    const enc2 = createRootEncounter({
      conceptIds: ["concept_bio_mycelial_network", "concept_cs_cache"],
      mode: "focus",
      focusDiscipline: "biology",
      anchoredConceptId: "concept_bio_mycelial_network",
      now: "2026-12-02T12:04:00.000Z",
    });

    // Conception note on enc1 v1
    const note1 = createConceptionNote({
      amalgamationId: enc1.amalgamation.id,
      versionId: enc1.version.id,
      canonicalConceptKey: enc1.version.canonicalConceptKey,
      content: "Noticing standing-wave analogies in polyphonic voice leading.",
      existingNotes: [],
      now: "2026-12-02T12:04:30.000Z",
    });

    // Evaluations:
    // 1) enc1 v1: insufficient_information
    const e1 = recordEvaluation({
      amalgamationId: enc1.amalgamation.id,
      versionId: enc1.version.id,
      classification: "insufficient_information",
      existingEvaluations: [],
      now: "2026-12-02T12:05:00.000Z",
    });
    // 2) enc1 v1 revised -> already_established (with rationale -> reasoned position change)
    const e2 = recordEvaluation({
      amalgamationId: enc1.amalgamation.id,
      versionId: enc1.version.id,
      classification: "already_established",
      rationale: "Harmonic acoustics links resonance and voice-leading intervals.",
      existingEvaluations: [e1],
      now: "2026-12-02T12:06:00.000Z",
    });
    // 3) enc1 v2: potentially_novel_meaningful WITH explicit pioneer opt-in (pioneer #1)
    const e3 = recordEvaluation({
      amalgamationId: enc1.amalgamation.id,
      versionId: enc1v2.id,
      classification: "potentially_novel_meaningful",
      isExplicitPioneerProposal: true,
      existingEvaluations: [e1, e2],
      now: "2026-12-02T12:07:00.000Z",
    });
    // 4) enc2 v1: potentially_novel_meaningful WITHOUT explicit pioneer opt-in (NOT counted as pioneer!)
    const e4 = recordEvaluation({
      amalgamationId: enc2.amalgamation.id,
      versionId: enc2.version.id,
      classification: "potentially_novel_meaningful",
      existingEvaluations: [e1, e2, e3],
      now: "2026-12-02T12:08:00.000Z",
    });

    state.amalgamations = [enc1.amalgamation, enc2.amalgamation];
    state.versions = [enc1.version, enc1v2, enc2.version];
    state.evaluations = [e1, e2, e3, e4];
    state.conceptionNotes = [note1];
    state.customConcepts = [customConcept];
    state.investigatedConceptIds = [
      "concept_phys_resonance",
      "concept_mus_counterpoint",
      "concept_bio_mycelial_network",
      customConcept.id,
    ];

    const metrics = deriveParticipationMetrics(state);

    expect(metrics.lifetimeEvaluationCount).toBe(4);
    expect(metrics.distinctAmalgamationsEvaluated).toBe(2);
    expect(metrics.distinctConfigurationsEvaluated).toBe(3);
    expect(metrics.distinctVersionsEvaluated).toBe(3);
    // Only e3 explicitly opted into local pioneer proposal; e4 did not
    expect(metrics.pioneerProposalsLocal).toBe(1);
    expect(metrics.conceptionNotesCount).toBe(1);
    expect(metrics.positionChanges).toBe(1);
    expect(metrics.reasonedPositionChanges).toBe(1);
    expect(metrics.accretionContributions).toBe(1);
    expect(metrics.customConceptsProposed).toBe(1);
    expect(metrics.conceptsInvestigatedCount).toBe(4);
    expect(metrics.seedConceptsInvestigatedCount).toBe(3);
    expect(metrics.totalSeedConceptsCount).toBe(SEED_CONCEPTS.length);
    expect(metrics.disciplinesInvestigatedCount).toBe(4);
    expect(metrics.seedDisciplinesInvestigatedCount).toBe(3);

    expect(metrics.latestClassificationBreakdown.already_established).toBe(1);
    expect(
      metrics.latestClassificationBreakdown.potentially_novel_meaningful
    ).toBe(2);
    expect(metrics.latestClassificationBreakdown.insufficient_information).toBe(
      0
    );
  });

  it("deduplicates distinctConfigurationsEvaluated by canonicalConceptKey across repeat encounters", () => {
    const state = createEmptyUniverseState("2026-12-03T09:00:00.000Z");

    // Two separate encounters of the exact same concept pair in reversed order
    const encA = createRootEncounter({
      conceptIds: ["concept_phys_resonance", "concept_mus_counterpoint"],
      mode: "random",
      now: "2026-12-03T09:01:00.000Z",
    });
    const encB = createRootEncounter({
      conceptIds: ["concept_mus_counterpoint", "concept_phys_resonance"],
      mode: "focus",
      focusDiscipline: "music",
      anchoredConceptId: "concept_mus_counterpoint",
      now: "2026-12-03T09:02:00.000Z",
    });

    const evalA = recordEvaluation({
      amalgamationId: encA.amalgamation.id,
      versionId: encA.version.id,
      classification: "potentially_novel_meaningful",
      isExplicitPioneerProposal: true,
      existingEvaluations: [],
      now: "2026-12-03T09:03:00.000Z",
    });
    const evalB = recordEvaluation({
      amalgamationId: encB.amalgamation.id,
      versionId: encB.version.id,
      classification: "already_established",
      existingEvaluations: [evalA],
      now: "2026-12-03T09:04:00.000Z",
    });

    state.amalgamations = [encA.amalgamation, encB.amalgamation];
    state.versions = [encA.version, encB.version];
    state.evaluations = [evalA, evalB];

    const metrics = deriveParticipationMetrics(state);
    expect(metrics.lifetimeEvaluationCount).toBe(2);
    expect(metrics.distinctAmalgamationsEvaluated).toBe(2);
    // Two distinct version records were evaluated, but only ONE canonical concept configuration!
    expect(metrics.distinctVersionsEvaluated).toBe(2);
    expect(metrics.distinctConfigurationsEvaluated).toBe(1);
    expect(metrics.pioneerProposalsLocal).toBe(1);
    // Latest judgment for this canonical configuration is evalB (already_established)
    expect(metrics.latestClassificationBreakdown.already_established).toBe(1);
    expect(
      metrics.latestClassificationBreakdown.potentially_novel_meaningful
    ).toBe(0);
    // Order-independent revisit detected between encA (phys+mus) and encB (mus+phys)
    expect(metrics.uniqueConfigurationsEncountered).toBe(1);
    expect(metrics.revisitCount).toBe(1);
    expect(metrics.revisitedConfigurationsCount).toBe(1);
    expect(metrics.totalEncounters).toBe(2);
  });

  it("tracks revisits cleanly as a distinct intellectual activity and deduplicates page refreshes (E05)", () => {
    const state = createEmptyUniverseState("2026-12-04T09:00:00.000Z");
    const enc = createRootEncounter({
      conceptIds: ["concept_phys_resonance", "concept_mus_counterpoint"],
      mode: "random",
      now: "2026-12-04T09:01:00.000Z",
    });
    state.amalgamations = [enc.amalgamation];
    state.versions = [enc.version];

    state.events = [
      {
        id: "evt_revisit_1",
        universeId: state.universeId,
        type: "encounter_revisited",
        timestamp: "2026-12-04T09:05:00.000Z",
        amalgamationId: enc.amalgamation.id,
        versionId: enc.version.id,
        metadata: {
          canonicalConceptKey: enc.version.canonicalConceptKey,
          visitKey: "visit_reopen_1",
          source: "history_reopen",
        },
      },
      {
        id: "evt_revisit_1_dup_refresh",
        universeId: state.universeId,
        type: "encounter_revisited",
        timestamp: "2026-12-04T09:05:01.000Z",
        amalgamationId: enc.amalgamation.id,
        versionId: enc.version.id,
        metadata: {
          canonicalConceptKey: enc.version.canonicalConceptKey,
          visitKey: "visit_reopen_1",
          source: "history_reopen",
        },
      },
      {
        id: "evt_revisit_2",
        universeId: state.universeId,
        type: "encounter_revisited",
        timestamp: "2026-12-04T09:10:00.000Z",
        amalgamationId: enc.amalgamation.id,
        versionId: enc.version.id,
        metadata: {
          canonicalConceptKey: enc.version.canonicalConceptKey,
          visitKey: "visit_reopen_2",
          source: "history_reopen",
        },
      },
    ];

    const metrics = deriveParticipationMetrics(state);
    expect(metrics.uniqueConfigurationsEncountered).toBe(1);
    expect(metrics.revisitCount).toBe(2);
    expect(metrics.revisitedConfigurationsCount).toBe(1);
    expect(metrics.totalEncounters).toBe(3);
    expect(metrics.revisitCountByCanonicalKey[enc.version.canonicalConceptKey]).toBe(2);
    expect(metrics.lifetimeEvaluationCount).toBe(0);
    expect(metrics.positionChanges).toBe(0);
    expect(metrics.pioneerProposalsLocal).toBe(0);
    expect(metrics.accretionContributions).toBe(0);
  });

  it("persists conception notes and round-trips through JSON export/import, including legacy M0 backups", () => {
    const storage = createMemoryStorage();
    const state = createEmptyUniverseState("2026-12-03T12:00:00.000Z");
    const enc = createRootEncounter({
      conceptIds: ["concept_phil_falsifiability", "concept_art_kintsugi"],
      mode: "random",
      now: "2026-12-03T12:01:00.000Z",
    });
    const note = createConceptionNote({
      amalgamationId: enc.amalgamation.id,
      versionId: enc.version.id,
      canonicalConceptKey: enc.version.canonicalConceptKey,
      content: "Repairing broken hypotheses visibly like golden seams.",
      existingNotes: [],
      now: "2026-12-03T12:02:00.000Z",
    });

    state.amalgamations = [enc.amalgamation];
    state.versions = [enc.version];
    state.conceptionNotes = [note];
    state.investigatedConceptIds = ["concept_phil_falsifiability"];

    expect(saveLocalUniverseState(state, storage)).toBe(true);
    const loaded = loadLocalUniverseState(storage);
    expect(loaded.amalgamations).toHaveLength(1);
    expect(loaded.conceptionNotes).toHaveLength(1);
    expect(loaded.conceptionNotes[0].createdAt).toBe("2026-12-03T12:02:00.000Z");

    const exported = exportUniverseJson(loaded);
    const reimported = importUniverseJson(exported);
    expect(reimported.conceptionNotes).toHaveLength(1);
    expect(reimported.conceptionNotes[0].content).toContain("golden seams");

    // Backwards compatibility: Milestone 0 backup without `conceptionNotes` imports cleanly
    const legacyM0 = JSON.parse(exported);
    delete legacyM0.conceptionNotes;
    const importedLegacy = importUniverseJson(JSON.stringify(legacyM0));
    expect(importedLegacy.conceptionNotes).toEqual([]);
    expect(importedLegacy.versions[0].canonicalConceptKey).toBe(
      enc.version.canonicalConceptKey
    );
  });

  it("keeps seed coverage strictly bounded even when custom cross-domain concepts are investigated", () => {
    const state = createEmptyUniverseState("2026-12-02T12:00:00.000Z");
    const customCross = createUserProposedConcept({
      name: "Atmospheric Shear",
      definition: "Differential wind speed across adjacent atmospheric layers.",
      discipline: "custom",
    });
    state.customConcepts = [customCross];
    state.investigatedConceptIds = [
      ...SEED_CONCEPTS.map((c) => c.id),
      customCross.id,
    ];

    const metrics = deriveParticipationMetrics(state);
    expect(metrics.conceptsInvestigatedCount).toBe(101);
    expect(metrics.seedConceptsInvestigatedCount).toBe(100);
    expect(metrics.seedDisciplinesInvestigatedCount).toBe(10);
    expect(metrics.disciplinesInvestigatedCount).toBe(11);
  });

  it("rejects malformed backup imports and unsupported future schema versions", () => {
    expect(() =>
      importUniverseJson(JSON.stringify({ amalgamations: [null], versions: [] }))
    ).toThrow(/malformed amalgamation/i);

    expect(() =>
      importUniverseJson(
        JSON.stringify({
          schemaVersion: 1,
          amalgamations: [],
          versions: [],
          conceptionNotes: [{ id: "" }],
        })
      )
    ).toThrow(/malformed conception note/i);

    expect(() =>
      importUniverseJson(
        JSON.stringify({ schemaVersion: 999, amalgamations: [], versions: [] })
      )
    ).toThrow(/unsupported backup schemaVersion/i);
  });

  it("returns false cleanly when storage throws quota errors", () => {
    const brokenStorage: StorageAdapter = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    const state = createEmptyUniverseState();
    expect(saveLocalUniverseState(state, brokenStorage)).toBe(false);
    expect(loadLocalUniverseState(brokenStorage).amalgamations).toEqual([]);
  });
});
