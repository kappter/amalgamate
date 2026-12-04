/**
 * Milestone 1.1 (E03) — Configurable Intellectual Passport Participation Badges
 *
 * Governance invariants (docs/REPUTATION.md, docs/COGNITIVE_PRIMACY.md):
 * - Derived strictly from genuine distinct evaluated configurations (never raw
 *   duplicate re-votes on the same pair, never majority agreement, never
 *   intelligence or mastery rankings).
 * - Deduplicates awards cleanly by badgeId.
 * - Configurable and extensible so new badge families can be added cleanly.
 */

export type BadgeFamily = "participation";

export interface ParticipationBadgeDefinition {
  id: string;
  family: BadgeFamily;
  name: string;
  threshold: number;
  tagline: string;
  description: string;
  accentHex: string;
  /** Icon key rendered by PassportView / celebration toast */
  emblem: "spark" | "compass" | "orbit" | "telescope" | "constellation";
}

export const DEFAULT_PARTICIPATION_BADGES: readonly ParticipationBadgeDefinition[] =
  [
    {
      id: "first_contact",
      family: "participation",
      name: "First Contact",
      threshold: 1,
      tagline: "First independent judgment recorded",
      description:
        "Evaluated your first conceptual configuration with independent thought.",
      accentHex: "#38bdf8",
      emblem: "spark",
    },
    {
      id: "spark_seeker",
      family: "participation",
      name: "Spark Seeker",
      threshold: 10,
      tagline: "Ten distinct configurations explored",
      description:
        "Recorded independent evaluations across 10 distinct conceptual configurations—your opening constellation.",
      accentHex: "#e5b567",
      emblem: "compass",
    },
    {
      id: "wanderer",
      family: "participation",
      name: "Wanderer",
      threshold: 100,
      tagline: "One hundred distinct configurations",
      description:
        "Sustained curiosity across 100 distinct conceptual configurations.",
      accentHex: "#34d399",
      emblem: "orbit",
    },
    {
      id: "voyager",
      family: "participation",
      name: "Voyager",
      threshold: 1000,
      tagline: "One thousand distinct configurations",
      description:
        "Charted 1,000 distinct conceptual juxtapositions across the observatory.",
      accentHex: "#a78bfa",
      emblem: "telescope",
    },
    {
      id: "cosmic_cartographer",
      family: "participation",
      name: "Cosmic Cartographer",
      threshold: 10000,
      tagline: "Ten thousand distinct configurations",
      description:
        "Evaluated 10,000 distinct conceptual configurations—an enduring archive of inquiry.",
      accentHex: "#fbbf24",
      emblem: "constellation",
    },
  ] as const;

export interface EvaluatedBadgeStatus {
  definition: ParticipationBadgeDefinition;
  earned: boolean;
  qualifyingCount: number;
  progressRatio: number;
  remaining: number;
  awardedAt?: string | null;
}

export interface ParticipationBadgeProgress {
  qualifyingDistinctConfigurations: number;
  badges: EvaluatedBadgeStatus[];
  earnedBadges: EvaluatedBadgeStatus[];
  nextBadge: EvaluatedBadgeStatus | null;
  /** True during the inviting opening arc toward Spark Seeker (0..9 distinct evaluations) */
  isOpeningTenArc: boolean;
}

/**
 * Evaluates participation badge progress strictly from distinct evaluated
 * canonical configurations (deduplicated by badge definition ID).
 */
export function evaluateParticipationBadges(
  distinctConfigurationsEvaluated: number,
  options: {
    definitions?: readonly ParticipationBadgeDefinition[];
    awardedTimestampsByBadgeId?: Readonly<Record<string, string>>;
  } = {}
): ParticipationBadgeProgress {
  const safeCount = Math.max(0, Math.floor(distinctConfigurationsEvaluated));
  const rawDefs = options.definitions ?? DEFAULT_PARTICIPATION_BADGES;

  // Deduplicate definitions by id and sort ascending by threshold
  const seenIds = new Set<string>();
  const uniqueSorted = [...rawDefs]
    .filter((def) => {
      if (seenIds.has(def.id)) return false;
      seenIds.add(def.id);
      return true;
    })
    .sort((a, b) => a.threshold - b.threshold);

  const badges: EvaluatedBadgeStatus[] = uniqueSorted.map((definition) => {
    const earned = safeCount >= definition.threshold;
    const progressRatio = Math.min(1, safeCount / Math.max(1, definition.threshold));
    const remaining = Math.max(0, definition.threshold - safeCount);
    const awardedAt = earned
      ? (options.awardedTimestampsByBadgeId?.[definition.id] ?? null)
      : null;

    return {
      definition,
      earned,
      qualifyingCount: safeCount,
      progressRatio,
      remaining,
      awardedAt,
    };
  });

  const earnedBadges = badges.filter((b) => b.earned);
  const nextBadge = badges.find((b) => !b.earned) ?? null;

  return {
    qualifyingDistinctConfigurations: safeCount,
    badges,
    earnedBadges,
    nextBadge,
    isOpeningTenArc: safeCount < 10,
  };
}

/**
 * Detects badges newly unlocked when distinct evaluated configurations advance
 * from `previousCount` to `nextCount`. Returns empty array on duplicate
 * re-evaluations where `nextCount === previousCount`.
 */
export function detectNewlyUnlockedBadges(
  previousDistinctCount: number,
  nextDistinctCount: number,
  definitions: readonly ParticipationBadgeDefinition[] = DEFAULT_PARTICIPATION_BADGES
): ParticipationBadgeDefinition[] {
  const prev = Math.max(0, Math.floor(previousDistinctCount));
  const next = Math.max(0, Math.floor(nextDistinctCount));
  if (next <= prev) return [];

  const seen = new Set<string>();
  return definitions
    .filter((def) => {
      if (seen.has(def.id)) return false;
      seen.add(def.id);
      return prev < def.threshold && next >= def.threshold;
    })
    .sort((a, b) => a.threshold - b.threshold);
}
