import { describe, expect, it } from "vitest";
import {
  getEvaluationsForVersion,
  getLatestEvaluationForVersion,
  recordEvaluation,
} from "./index";
import type { Evaluation } from "../types";

describe("Evaluation history and position changes", () => {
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
      existingEvaluations: history,
      now: "2026-12-02T11:10:00.000Z",
    });
    history.push(revised);

    expect(revised.isPositionChange).toBe(true);
    expect(revised.previousClassification).toBe("no_defensible_relationship");
    expect(revised.proposedAction).toBe("investigate");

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
});
