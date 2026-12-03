import {
  buildConceptCatalog,
  SEED_BANK_INFO,
  SEED_CONCEPTS,
  SEED_DISCIPLINES,
} from "../concept-banks";
import { getLatestEvaluationForVersion } from "../evaluations";
import type {
  Concept,
  DerivedParticipationMetrics,
  DisciplineCoverage,
  DisciplineId,
  EvaluationClassification,
  LocalUniverseState,
} from "../types";

/**
 * Derives all local intellectual participation counters strictly from stored
 * entities and events (docs/REPUTATION.md & docs/ARCHITECTURE.md).
 *
 * Intentionally excludes any universal reputation score or ranking.
 */
export function deriveParticipationMetrics(
  state: LocalUniverseState,
  extraConcepts: readonly Concept[] = []
): DerivedParticipationMetrics {
  const catalog = buildConceptCatalog(state.customConcepts, extraConcepts);

  // Exclude guided demo records from personal universe counters unless they
  // were explicitly saved as non-demo encounters.
  const demoAmalgamationIds = new Set(
    state.amalgamations.filter((a) => a.isDemo).map((a) => a.id)
  );

  const nonDemoEvaluations = state.evaluations.filter(
    (e) => !demoAmalgamationIds.has(e.amalgamationId)
  );
  const nonDemoVersions = state.versions.filter(
    (v) => !demoAmalgamationIds.has(v.amalgamationId)
  );
  const versionById = new Map(nonDemoVersions.map((v) => [v.id, v]));

  const lifetimeEvaluationCount = nonDemoEvaluations.length;

  const evaluatedAmalgamationIds = new Set<string>();
  const evaluatedVersionIds = new Set<string>();

  for (const evaluation of nonDemoEvaluations) {
    evaluatedAmalgamationIds.add(evaluation.amalgamationId);
    evaluatedVersionIds.add(evaluation.versionId);
  }

  // Pioneer proposals within the local universe:
  // Count distinct canonical configurations for which the user recorded a first
  // "potentially_novel_meaningful" proposal in this local universe (not a claim
  // of worldwide priority, per docs/REPUTATION.md).
  const pioneerCanonicalKeys = new Set<string>();
  const chronologicalEvaluations = [...nonDemoEvaluations].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );
  for (const evaluation of chronologicalEvaluations) {
    if (evaluation.classification === "potentially_novel_meaningful") {
      const version = versionById.get(evaluation.versionId);
      if (version) {
        pioneerCanonicalKeys.add(version.canonicalConceptKey);
      }
    }
  }

  // Position changes & reasoned revisions
  const positionChangeEvaluations = nonDemoEvaluations.filter(
    (e) => e.isPositionChange
  );
  const positionChanges = positionChangeEvaluations.length;
  const reasonedPositionChanges = positionChangeEvaluations.filter(
    (e) => Boolean(e.rationale && e.rationale.trim().length > 0)
  ).length;

  // Accretion contributions: every branched version created by adding a concept
  const accretionContributions = nonDemoVersions.filter(
    (v) => v.parentVersionId !== null && Boolean(v.addedConceptId)
  ).length;

  // Latest classification distribution across distinct evaluated configurations
  const latestClassificationBreakdown: Record<EvaluationClassification, number> =
    {
      already_established: 0,
      potentially_novel_meaningful: 0,
      meaningful_trivial: 0,
      no_defensible_relationship: 0,
      insufficient_information: 0,
    };

  for (const versionId of Array.from(evaluatedVersionIds)) {
    const latest = getLatestEvaluationForVersion(versionId, nonDemoEvaluations);
    if (latest) {
      latestClassificationBreakdown[latest.classification] += 1;
    }
  }

  // Concepts & disciplines investigated against versioned seed bank denominators
  const investigatedSet = new Set(state.investigatedConceptIds);
  const seedConceptMap = new Map(SEED_CONCEPTS.map((c) => [c.id, c]));
  const investigatedDisciplines = new Set<DisciplineId>();
  const investigatedSeedDisciplines = new Set<DisciplineId>();
  let seedConceptsInvestigatedCount = 0;

  for (const conceptId of Array.from(investigatedSet)) {
    const concept = catalog.get(conceptId);
    if (concept) {
      investigatedDisciplines.add(concept.discipline);
    }
    const seedConcept = seedConceptMap.get(conceptId);
    if (seedConcept) {
      seedConceptsInvestigatedCount += 1;
      investigatedSeedDisciplines.add(seedConcept.discipline);
    }
  }

  const disciplineCoverage: DisciplineCoverage[] = SEED_DISCIPLINES.map(
    (discipline) => {
      const seedInDiscipline = SEED_CONCEPTS.filter(
        (c) => c.discipline === discipline.id
      );
      const investigatedInDiscipline = seedInDiscipline.filter((c) =>
        investigatedSet.has(c.id)
      ).length;
      const totalSeedCount = seedInDiscipline.length;

      return {
        discipline: discipline.id,
        label: discipline.label,
        accentHex: discipline.accentHex,
        investigatedCount: investigatedInDiscipline,
        totalSeedCount,
        bankVersion: SEED_BANK_INFO.bankVersion,
        coverageRatio:
          totalSeedCount > 0 ? investigatedInDiscipline / totalSeedCount : 0,
      };
    }
  );

  // Count how many distinct seed + custom concepts were investigated
  const validInvestigatedCount = Array.from(investigatedSet).filter((id) =>
    catalog.has(id)
  ).length;

  return {
    lifetimeEvaluationCount,
    distinctAmalgamationsEvaluated: evaluatedAmalgamationIds.size,
    distinctConfigurationsEvaluated: evaluatedVersionIds.size,
    pioneerProposalsLocal: pioneerCanonicalKeys.size,
    positionChanges,
    reasonedPositionChanges,
    accretionContributions,
    customConceptsProposed: state.customConcepts.length,
    conceptsInvestigatedCount: validInvestigatedCount,
    seedConceptsInvestigatedCount,
    totalSeedConceptsCount: SEED_CONCEPTS.length,
    seedBankVersion: SEED_BANK_INFO.bankVersion,
    disciplinesInvestigatedCount: investigatedDisciplines.size,
    seedDisciplinesInvestigatedCount: investigatedSeedDisciplines.size,
    totalSeedDisciplinesCount: SEED_DISCIPLINES.length,
    disciplineCoverage,
    latestClassificationBreakdown,
  };
}
