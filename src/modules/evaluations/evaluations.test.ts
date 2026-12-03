import { describe, expect, it } from "vitest";
import { createRootEncounter } from "../lineage";
import { createEmptyUniverseState } from "../persistence";
import type { Evaluation } from "../types";
import {
  createConceptionNote,
  DEFAULT_RATIONALE_MAX_CHARS,
  getCanonicalActivitySummary,
  getConceptionNotesForVersion,
  getEvaluationsForVersion,
  getLatestEvaluationForVersion,
  normalizeConciseRationale,
  recordEvaluation,
} from "./index";

describe("Evaluation history, concise rationale, conception notes, and pioneer semantics", () => {
  it("preserves timestamped evaluations and detects true position changes", () => {
    const history: Evaluation[] = [];

    const first = recordEvaluation({
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      classification: "no_defensible_relationship",
      confidence: 70,
      rationale: "Initially seems unrelated.",
      existingEvaluations: history,
      now: "2026-12-02T11:00:00.000Z",
    });
    history.push(first);

    expect(first.isPositionChange).toBe(false);
    expect(first.previousClassification).toBeUndefined();

    // Re-affirming the same classification is NOT a position change
    const reaffirm = recordEvaluation({
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      classification: "no_defensible_relationship",
      confidence: 85,
      existingEvaluations: history,
      now: "2026-12-02T11:05:00.000Z",
    });
    history.push(reaffirm);

    expect(reaffirm.isPositionChange).toBe(false);

    // Reconsidering to a new classification IS a position change and keeps earlier entries
    const revised = recordEvaluation({
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      classification: "potentially_novel_meaningful",
      proposedAction: "investigate",
      confidence: 65,
      rationale: "Noticed a shared feedback constraint after rereading definitions.",
      isExplicitPioneerProposal: true,
      existingEvaluations: history,
      now: "2026-12-02T11:10:00.000Z",
    });
    history.push(revised);

    expect(revised.isPositionChange).toBe(true);
    expect(revised.previousClassification).toBe("no_defensible_relationship");
    expect(revised.proposedAction).toBe("investigate");
    expect(revised.isExplicitPioneerProposal).toBe(true);

    const allForV1 = getEvaluationsForVersion("ver_1", history);
    expect(allForV1).toHaveLength(3);
    expect(getLatestEvaluationForVersion("ver_1", history)?.id).toBe(revised.id);
  });

  it("clamps optional confidence values and omits empty rationale", () => {
    const ev = recordEvaluation({
      amalgamationId: "amalg_2",
      versionId: "ver_2",
      classification: "meaningful_trivial",
      confidence: 145,
      rationale: "   ",
      existingEvaluations: [],
    });

    expect(ev.confidence).toBe(100);
    expect(ev.rationale).toBeUndefined();
  });

  it("scopes evaluation history strictly to versionId so parent votes never leak to branches", () => {
    const parentEval = recordEvaluation({
      amalgamationId: "amalg_1",
      versionId: "ver_parent",
      classification: "already_established",
      existingEvaluations: [],
      now: "2026-12-02T10:00:00.000Z",
    });

    expect(getEvaluationsForVersion("ver_child", [parentEval])).toHaveLength(0);

    const childEval = recordEvaluation({
      amalgamationId: "amalg_1",
      versionId: "ver_child",
      classification: "potentially_novel_meaningful",
      existingEvaluations: [parentEval],
      now: "2026-12-02T10:02:00.000Z",
    });

    expect(childEval.isPositionChange).toBe(false);
    expect(childEval.previousClassification).toBeUndefined();
  });

  it("enforces the configurable concise rationale character limit (D07)", () => {
    const exactlyMax = "a".repeat(DEFAULT_RATIONALE_MAX_CHARS);
    const ok = normalizeConciseRationale(exactlyMax);
    expect(ok.exceedsLimit).toBe(false);
    expect(ok.remaining).toBe(0);

    const tooLong = "a".repeat(DEFAULT_RATIONALE_MAX_CHARS + 1);
    const over = normalizeConciseRationale(tooLong);
    expect(over.exceedsLimit).toBe(true);
    expect(over.remaining).toBe(-1);

    expect(() =>
      recordEvaluation({
        amalgamationId: "amalg_1",
        versionId: "ver_1",
        classification: "already_established",
        rationale: tooLong,
        existingEvaluations: [],
      })
    ).toThrow(/exceeds 280 characters/i);
  });

  it("only attaches isExplicitPioneerProposal when explicitly opted in on potentially_novel_meaningful", () => {
    const implicitNovel = recordEvaluation({
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      classification: "potentially_novel_meaningful",
      existingEvaluations: [],
    });
    expect(implicitNovel.isExplicitPioneerProposal).toBeUndefined();

    const invalidPioneer = recordEvaluation({
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      classification: "already_established",
      isExplicitPioneerProposal: true,
      existingEvaluations: [],
    });
    expect(invalidPioneer.isExplicitPioneerProposal).toBeUndefined();
  });

  it("captures immutable timestamped conception notes separately from evaluations (D08)", () => {
    const firstNote = createConceptionNote({
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      canonicalConceptKey: "concept_a|concept_b",
      content: "Initial hunch: acoustic damping might mirror cache eviction.",
      existingNotes: [],
      now: "2026-12-03T07:00:00.000Z",
    });
    expect(firstNote.isInitialObservation).toBe(true);

    const followUp = createConceptionNote({
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      canonicalConceptKey: "concept_a|concept_b",
      content: "Follow-up: check whether decay curves match LRU frequency decay.",
      existingNotes: [firstNote],
      now: "2026-12-03T07:15:00.000Z",
    });
    expect(followUp.isInitialObservation).toBe(false);

    const ordered = getConceptionNotesForVersion("ver_1", [followUp, firstNote]);
    expect(ordered).toHaveLength(2);
    expect(ordered[0].id).toBe(firstNote.id);
    expect(ordered[1].id).toBe(followUp.id);
  });

  it("computes honest local activity summaries across canonical duplicates without exposing outcomes (D05)", () => {
    const state = createEmptyUniverseState("2026-12-03T08:00:00.000Z");
    const enc1 = createRootEncounter({
      conceptIds: ["concept_phys_resonance", "concept_mus_counterpoint"],
      mode: "random",
      now: "2026-12-03T08:01:00.000Z",
    });
    const enc2 = createRootEncounter({
      conceptIds: ["concept_mus_counterpoint", "concept_phys_resonance"],
      mode: "focus",
      focusDiscipline: "music",
      anchoredConceptId: "concept_mus_counterpoint",
      now: "2026-12-03T08:05:00.000Z",
    });

    state.amalgamations = [enc1.amalgamation, enc2.amalgamation];
    state.versions = [enc1.version, enc2.version];

    const before = getCanonicalActivitySummary(enc1.version, state);
    expect(before.evaluationEventCount).toBe(0);
    expect(before.distinctLocalParticipants).toBe(0);
    expect(before.isUnexaminedLocal).toBe(true);
    expect(before.isPioneerEligibleLocal).toBe(true);
    expect(before.hasExplicitPioneerProposal).toBe(false);

    const e1 = recordEvaluation({
      amalgamationId: enc1.amalgamation.id,
      versionId: enc1.version.id,
      classification: "insufficient_information",
      existingEvaluations: [],
      now: "2026-12-03T08:02:00.000Z",
    });
    const e2 = recordEvaluation({
      amalgamationId: enc2.amalgamation.id,
      versionId: enc2.version.id,
      classification: "potentially_novel_meaningful",
      isExplicitPioneerProposal: true,
      existingEvaluations: [e1],
      now: "2026-12-03T08:06:00.000Z",
    });
    state.evaluations = [e1, e2];

    const after = getCanonicalActivitySummary(enc1.version, state);
    expect(after.evaluationEventCount).toBe(2);
    expect(after.distinctLocalParticipants).toBe(1);
    expect(after.isUnexaminedLocal).toBe(false);
    expect(after.hasExplicitPioneerProposal).toBe(true);
    expect(after.isPioneerEligibleLocal).toBe(false);
    expect(after.firstPioneerProposalAt).toBe("2026-12-03T08:06:00.000Z");
  });
});
