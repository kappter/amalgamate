import { describe, expect, it } from "vitest";
import {
  createConceptionNote,
  recordEvaluation,
} from "../evaluations";
import { createRootEncounter } from "../lineage";
import { createEmptyUniverseState } from "../persistence";
import {
  buildLocalMigrationPayload,
  computeImportFingerprint,
  summarizeLocalMigration,
} from "./index";

describe("Local History Migration (Workstream G)", () => {
  function buildSampleState() {
    const state = createEmptyUniverseState();
    const { amalgamation, version } = createRootEncounter({
      conceptIds: ["concept_bio_biomimicry", "concept_art_negative_space"],
      mode: "random",
      universeId: state.universeId,
    });
    const evalRec = recordEvaluation({
      universeId: state.universeId,
      amalgamationId: amalgamation.id,
      versionId: version.id,
      classification: "potentially_novel_meaningful",
      rationale: "Organic negative space forms structural lightness.",
      isExplicitPioneerProposal: true,
      existingEvaluations: [],
    });
    const noteRec = createConceptionNote({
      universeId: state.universeId,
      amalgamationId: amalgamation.id,
      versionId: version.id,
      canonicalConceptKey: version.canonicalConceptKey,
      content: "Private notebook entry that must never be auto-published.",
      existingNotes: [],
    });

    // Also include a demo encounter to prove it is excluded from migration
    const demo = createRootEncounter({
      conceptIds: ["concept_phys_buoyancy", "concept_eng_lever"],
      mode: "demo",
      universeId: state.universeId,
      isDemo: true,
    });

    state.amalgamations.push(amalgamation, demo.amalgamation);
    state.versions.push(version, demo.version);
    state.evaluations.push(evalRec);
    state.conceptionNotes.push(noteRec);
    return { state, amalgamation, version, evalRec, noteRec };
  }

  it("excludes demo encounters and produces deterministic fingerprints preventing duplicate imports", () => {
    const { state } = buildSampleState();
    const p1 = buildLocalMigrationPayload(state, { includePrivateNotes: true });
    const p2 = buildLocalMigrationPayload(state, { includePrivateNotes: true });

    expect(p1.amalgamations).toHaveLength(1);
    expect(p1.versions).toHaveLength(1);
    expect(p1.evaluations).toHaveLength(1);
    expect(p1.conception_notes).toHaveLength(1);

    expect(p1.amalgamations[0].import_fingerprint).toBe(
      p2.amalgamations[0].import_fingerprint
    );
    expect(p1.evaluations[0].import_fingerprint).toBe(
      p2.evaluations[0].import_fingerprint
    );
    expect(p1.conception_notes[0].import_fingerprint).toBe(
      p2.conception_notes[0].import_fingerprint
    );
  });

  it("preserves original historical timestamps distinctly and locks imported notes to private visibility", () => {
    const { state, evalRec, noteRec } = buildSampleState();
    const withNotes = buildLocalMigrationPayload(state, {
      includePrivateNotes: true,
    });
    const withoutNotes = buildLocalMigrationPayload(state, {
      includePrivateNotes: false,
    });

    expect(withoutNotes.conception_notes).toHaveLength(0);
    expect(withNotes.conception_notes).toHaveLength(1);
    expect(withNotes.conception_notes[0].visibility).toBe("private");
    expect(withNotes.conception_notes[0].original_recorded_at).toBe(
      noteRec.createdAt
    );
    expect(withNotes.evaluations[0].original_recorded_at).toBe(
      evalRec.createdAt
    );
  });

  it("never elevates historical local pioneer proposals into verified universe-first discoveries", () => {
    const { state } = buildSampleState();
    const summary = summarizeLocalMigration(state);
    expect(summary.historicalPioneerEvaluationsCount).toBe(1);

    const payload = buildLocalMigrationPayload(state, {
      includePrivateNotes: false,
    });
    expect("pioneer_proposals" in payload).toBe(false);
    expect("is_verified_universe_first" in payload.evaluations[0]).toBe(false);
  });

  it("produces distinct fingerprints for distinct records", () => {
    const a = computeImportFingerprint([
      "eval",
      "u1",
      "id1",
      "2026-12-01T00:00:00Z",
    ]);
    const b = computeImportFingerprint([
      "eval",
      "u1",
      "id2",
      "2026-12-01T00:00:00Z",
    ]);
    expect(a).not.toBe(b);
    expect(a.startsWith("m1imp_")).toBe(true);
  });
});
