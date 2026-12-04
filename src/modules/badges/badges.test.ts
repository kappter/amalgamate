import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARTICIPATION_BADGES,
  detectNewlyUnlockedBadges,
  evaluateParticipationBadges,
} from "./index";

describe("Workstream D: Intellectual Passport & Participation Badges (E03)", () => {
  it("starts at 0 with First Contact as the next inviting milestone", () => {
    const progress = evaluateParticipationBadges(0);
    expect(progress.earnedBadges).toHaveLength(0);
    expect(progress.nextBadge?.definition.id).toBe("first_contact");
    expect(progress.nextBadge?.remaining).toBe(1);
    expect(progress.isOpeningTenArc).toBe(true);
  });

  it("awards First Contact at 1 and sets Spark Seeker (10) as the next milestone", () => {
    const progress = evaluateParticipationBadges(1);
    expect(progress.earnedBadges.map((b) => b.definition.id)).toEqual([
      "first_contact",
    ]);
    expect(progress.nextBadge?.definition.id).toBe("spark_seeker");
    expect(progress.nextBadge?.remaining).toBe(9);
    expect(progress.isOpeningTenArc).toBe(true);
  });

  it("awards all five milestones at 1, 10, 100, 1,000, and 10,000 distinct configurations", () => {
    expect(
      evaluateParticipationBadges(10).earnedBadges.map((b) => b.definition.id)
    ).toEqual(["first_contact", "spark_seeker"]);
    expect(evaluateParticipationBadges(10).isOpeningTenArc).toBe(false);

    expect(
      evaluateParticipationBadges(100).earnedBadges.map((b) => b.definition.id)
    ).toEqual(["first_contact", "spark_seeker", "wanderer"]);

    expect(
      evaluateParticipationBadges(1000).earnedBadges.map((b) => b.definition.id)
    ).toEqual(["first_contact", "spark_seeker", "wanderer", "voyager"]);

    const maxProgress = evaluateParticipationBadges(10000);
    expect(maxProgress.earnedBadges.map((b) => b.definition.id)).toEqual([
      "first_contact",
      "spark_seeker",
      "wanderer",
      "voyager",
      "cosmic_cartographer",
    ]);
    expect(maxProgress.nextBadge).toBeNull();
  });

  it("prevents duplicate awards when re-evaluating an already evaluated configuration", () => {
    // Re-evaluating the same pair keeps distinctConfigurationsEvaluated at 1
    expect(detectNewlyUnlockedBadges(1, 1)).toHaveLength(0);
    expect(detectNewlyUnlockedBadges(10, 10)).toHaveLength(0);
    // Crossing from 0 -> 1 unlocks only First Contact once
    expect(detectNewlyUnlockedBadges(0, 1).map((b) => b.id)).toEqual([
      "first_contact",
    ]);
    // Crossing from 9 -> 10 unlocks Spark Seeker
    expect(detectNewlyUnlockedBadges(9, 10).map((b) => b.id)).toEqual([
      "spark_seeker",
    ]);
  });

  it("deduplicates custom badge definitions by ID and remains extensible", () => {
    const duplicated = [
      DEFAULT_PARTICIPATION_BADGES[0],
      DEFAULT_PARTICIPATION_BADGES[0],
      {
        id: "custom_25",
        family: "participation" as const,
        name: "Custom 25",
        threshold: 25,
        tagline: "Custom extensible badge",
        description: "Test custom badge",
        accentHex: "#fff",
        emblem: "spark" as const,
      },
    ];
    const progress = evaluateParticipationBadges(25, {
      definitions: duplicated,
    });
    expect(progress.badges).toHaveLength(2);
    expect(progress.earnedBadges.map((b) => b.definition.id)).toEqual([
      "first_contact",
      "custom_25",
    ]);
  });
});
