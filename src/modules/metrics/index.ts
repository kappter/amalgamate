import {
  buildConceptCatalog,
  SEED_BANK_INFO,
  SEED_CONCEPTS,
  SEED_DISCIPLINES,
} from "../concept-banks";
import type {
  Concept,
  DerivedParticipationMetrics,
  DisciplineCoverage,
  DisciplineId,
  Evaluation,
  EvaluationClassification,
  LocalUniverseState,
} from "../types";

/**
 * Derives all local intellectual participation counters strictly from stored
 * entities and events (docs/REPUTATION.md, docs/ARCHITECTURE.md, docs/milestones/M0.1_THE_DANCE.md).
 *
 * Milestone 0.1 refinements:
 * 1. `distinctConfigurationsEvaluated` counts unique canonical concept sets
 *    (`canonicalConceptKey`), preventing double-counting when the same concept
 *    combination is encountered in separate sessions, while `distinctVersionsEvaluated`
 *    retains the per-version count.
 * 2. `pioneerProposalsLocal` counts only explicit local pioneer proposals
 *    (`isExplicitPioneerProposal === true`), deduplicated to the first explicit
 *    proposal per canonical configuration within this local universe.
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
  const nonDemoNotes = (state.conceptionNotes ?? []).filter(
    (n) => !demoAmalgamationIds.has(n.amalgamationId)
  );
  const versionById = new Map(nonDemoVersions.map((v) => [v.id, v]));

  // E05 — Canonical encounter & revisit accounting (order-independent by canonicalConceptKey)
  // Root encounters across separate amalgamations + explicit `encounter_revisited` events
  const rootVersions = nonDemoVersions.filter((v) => v.parentVersionId === null);
  const rootCountsByKey = new Map<string, number>();
  for (const rv of rootVersions) {
    rootCountsByKey.set(
      rv.canonicalConceptKey,
      (rootCountsByKey.get(rv.canonicalConceptKey) ?? 0) + 1
    );
  }
  // All distinct canonical configurations encountered (including branched versions)
  const encounteredCanonicalKeys = new Set<string>(
    nonDemoVersions.map((v) => v.canonicalConceptKey)
  );

  // Explicit revisit events (from reopening in History/Lineage or re-generating an existing canonical configuration)
  const explicitRevisitsByKey = new Map<string, number>();
  const seenRevisitDedupKeys = new Set<string>();
  for (const ev of state.events ?? []) {
    if (ev.type !== "encounter_revisited") continue;
    if (ev.amalgamationId && demoAmalgamationIds.has(ev.amalgamationId)) continue;
    const canonicalKey =
      typeof ev.metadata?.canonicalConceptKey === "string"
        ? ev.metadata.canonicalConceptKey
        : ev.versionId
          ? versionById.get(ev.versionId)?.canonicalConceptKey
          : undefined;
    if (!canonicalKey) continue;

    // Deduplicate accidental refresh / duplicate visit keys
    const dedupKey =
      typeof ev.metadata?.visitKey === "string" ? ev.metadata.visitKey : ev.id;
    if (seenRevisitDedupKeys.has(dedupKey)) continue;
    seenRevisitDedupKeys.add(dedupKey);

    encounteredCanonicalKeys.add(canonicalKey);
    explicitRevisitsByKey.set(
      canonicalKey,
      (explicitRevisitsByKey.get(canonicalKey) ?? 0) + 1
    );
  }

  // Combine repeat root encounters (count - 1) with explicit revisit events without double-counting
  // Note: when a repeat root encounter is created AND an encounter_revisited event was logged for that
  // exact amalgamationId, we count it once by checking logged amalgamationIds.
  const revisitLoggedAmalgamationIds = new Set<string>();
  for (const ev of state.events ?? []) {
    if (ev.type === "encounter_revisited" && ev.amalgamationId && ev.metadata?.source === "repeat_root") {
      revisitLoggedAmalgamationIds.add(ev.amalgamationId);
    }
  }

  const revisitCountByCanonicalKey: Record<string, number> = {};
  let revisitCount = 0;
  let revisitedConfigurationsCount = 0;

  for (const key of Array.from(encounteredCanonicalKeys)) {
    const rootsForKey = rootVersions.filter((v) => v.canonicalConceptKey === key);
    const unloggedRepeatRoots = Math.max(
      0,
      rootsForKey.filter((v) => !revisitLoggedAmalgamationIds.has(v.amalgamationId))
        .length - 1
    );
    const explicitCount = explicitRevisitsByKey.get(key) ?? 0;
    const totalForKey = unloggedRepeatRoots + explicitCount;
    if (totalForKey > 0) {
      revisitCountByCanonicalKey[key] = totalForKey;
      revisitCount += totalForKey;
      revisitedConfigurationsCount += 1;
    }
  }

  const uniqueConfigurationsEncountered = encounteredCanonicalKeys.size;
  const totalEncounters = uniqueConfigurationsEncountered + revisitCount;

  const lifetimeEvaluationCount = nonDemoEvaluations.length;

  const evaluatedAmalgamationIds = new Set<string>();
  const evaluatedVersionIds = new Set<string>();
  const evaluatedCanonicalKeys = new Set<string>();

  // Track chronologically latest evaluation per distinct canonical configuration
  const latestByCanonicalKey = new Map<string, Evaluation>();

  const chronologicalEvaluations = [...nonDemoEvaluations].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );

  // Explicit local pioneer proposals: first explicit proposal per canonical key
  const pioneerCanonicalKeys = new Set<string>();

  for (const evaluation of chronologicalEvaluations) {
    evaluatedAmalgamationIds.add(evaluation.amalgamationId);
    evaluatedVersionIds.add(evaluation.versionId);

    const version = versionById.get(evaluation.versionId);
    if (version) {
      const key = version.canonicalConceptKey;
      evaluatedCanonicalKeys.add(key);
      latestByCanonicalKey.set(key, evaluation);

      if (
        evaluation.isExplicitPioneerProposal === true &&
        evaluation.classification === "potentially_novel_meaningful"
      ) {
        pioneerCanonicalKeys.add(key);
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

  // Latest classification distribution across distinct canonical configurations
  const latestClassificationBreakdown: Record<EvaluationClassification, number> =
    {
      already_established: 0,
      potentially_novel_meaningful: 0,
      meaningful_trivial: 0,
      no_defensible_relationship: 0,
      insufficient_information: 0,
    };

  for (const latest of Array.from(latestByCanonicalKey.values())) {
    latestClassificationBreakdown[latest.classification] += 1;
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
    totalEncounters,
    uniqueConfigurationsEncountered,
    revisitCount,
    revisitedConfigurationsCount,
    revisitCountByCanonicalKey,
    lifetimeEvaluationCount,
    distinctAmalgamationsEvaluated: evaluatedAmalgamationIds.size,
    distinctConfigurationsEvaluated: evaluatedCanonicalKeys.size,
    distinctVersionsEvaluated: evaluatedVersionIds.size,
    pioneerProposalsLocal: pioneerCanonicalKeys.size,
    conceptionNotesCount: nonDemoNotes.length,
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
