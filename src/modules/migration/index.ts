import {
  computeSharedCanonicalKey,
  type LocalMigrationOptions,
  type LocalMigrationPayload,
} from "../supabase/types";
import type { LocalUniverseState } from "../types";

/**
 * Deterministic 64-bit FNV-1a hex fingerprint for duplicate-free idempotent
 * imports across retries and repeated browser sessions (Workstream G).
 */
export function computeImportFingerprint(
  parts: readonly (string | number | null | undefined)[]
): string {
  const input = parts
    .map((p) => (p === null || p === undefined ? "" : String(p)))
    .join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `m1imp_${hex1}${hex2}`;
}

export interface LocalMigrationPreview {
  amalgamationsCount: number;
  versionsCount: number;
  evaluationsCount: number;
  privateNotesCount: number;
  historicalPioneerEvaluationsCount: number;
}

/**
 * Summarizes eligible non-demo local records before the user explicitly
 * confirms migration into a shared universe.
 */
export function summarizeLocalMigration(
  state: LocalUniverseState
): LocalMigrationPreview {
  const eligibleAmalgamations = state.amalgamations.filter((a) => !a.isDemo);
  const eligibleAmalgIds = new Set(eligibleAmalgamations.map((a) => a.id));

  const eligibleVersions = state.versions.filter((v) =>
    eligibleAmalgIds.has(v.amalgamationId)
  );
  const eligibleVersionIds = new Set(eligibleVersions.map((v) => v.id));

  const eligibleEvaluations = state.evaluations.filter((e) =>
    eligibleVersionIds.has(e.versionId)
  );
  const eligibleNotes = (state.conceptionNotes ?? []).filter((n) =>
    eligibleVersionIds.has(n.versionId)
  );

  return {
    amalgamationsCount: eligibleAmalgamations.length,
    versionsCount: eligibleVersions.length,
    evaluationsCount: eligibleEvaluations.length,
    privateNotesCount: eligibleNotes.length,
    historicalPioneerEvaluationsCount: eligibleEvaluations.filter(
      (e) => e.isExplicitPioneerProposal
    ).length,
  };
}

/**
 * Constructs an explicit, idempotent migration payload for `import_local_history`.
 *
 * Guarantees enforced by design (Workstream G):
 * 1. Demo records (Sailboat) are excluded.
 * 2. Every record carries a deterministic `import_fingerprint` scoped to the
 *    local universe + record identity so re-importing never duplicates data.
 * 3. Every record carries `original_recorded_at` separate from server time.
 * 4. Conception notes are omitted unless `includePrivateNotes === true`, and
 *    when included are ALWAYS locked to `visibility: "private"` (never auto-published).
 * 5. Historical local pioneer flags are intentionally NOT elevated to verified
 *    universe-first pioneer claims.
 */
export function buildLocalMigrationPayload(
  state: LocalUniverseState,
  options: LocalMigrationOptions
): LocalMigrationPayload {
  const universeScope = state.universeId;
  const eligibleAmalgamations = state.amalgamations.filter((a) => !a.isDemo);
  const eligibleAmalgIds = new Set(eligibleAmalgamations.map((a) => a.id));

  const eligibleVersions = state.versions
    .filter((v) => eligibleAmalgIds.has(v.amalgamationId))
    .sort((a, b) => a.versionNumber - b.versionNumber);

  const versionById = new Map(eligibleVersions.map((v) => [v.id, v]));

  const amalgamations = eligibleAmalgamations.map((a) => {
    const rootVer = versionById.get(a.rootVersionId);
    const rootCanonicalKey = rootVer
      ? computeSharedCanonicalKey(rootVer.constituents.map((c) => c.conceptId))
      : computeSharedCanonicalKey([]);
    return {
      local_id: a.id,
      root_canonical_key: rootCanonicalKey,
      mode: a.mode,
      focus_discipline_id: a.focusDiscipline ?? null,
      import_fingerprint: computeImportFingerprint([
        "amalg",
        universeScope,
        a.id,
        rootCanonicalKey,
        a.createdAt,
      ]),
      original_recorded_at: a.createdAt,
    };
  });

  const versions = eligibleVersions.map((v) => {
    const constituentKeys = v.constituents.map((c) => c.conceptId);
    const sharedCanonicalKey = computeSharedCanonicalKey(constituentKeys);
    return {
      local_id: v.id,
      local_amalgamation_id: v.amalgamationId,
      local_parent_version_id: v.parentVersionId ?? null,
      version_number: v.versionNumber,
      canonical_concept_key: sharedCanonicalKey,
      constituent_keys: constituentKeys,
      accretion_reason: v.accretionReason ?? null,
      import_fingerprint: computeImportFingerprint([
        "ver",
        universeScope,
        v.id,
        sharedCanonicalKey,
        v.versionNumber,
      ]),
      original_recorded_at: v.createdAt,
    };
  });

  const evaluations = state.evaluations
    .filter((e) => versionById.has(e.versionId))
    .map((e) => {
      const ver = versionById.get(e.versionId)!;
      const sharedCanonicalKey = computeSharedCanonicalKey(
        ver.constituents.map((c) => c.conceptId)
      );
      return {
        local_amalgamation_id: e.amalgamationId,
        local_version_id: e.versionId,
        canonical_concept_key: sharedCanonicalKey,
        assessment: e.classification,
        next_direction: e.proposedAction ?? null,
        confidence: e.confidence ?? null,
        rationale: e.rationale ? e.rationale.slice(0, 280) : null,
        import_fingerprint: computeImportFingerprint([
          "eval",
          universeScope,
          e.id,
          e.versionId,
          e.createdAt,
        ]),
        original_recorded_at: e.createdAt,
      };
    });

  const conception_notes = options.includePrivateNotes
    ? (state.conceptionNotes ?? [])
        .filter((n) => versionById.has(n.versionId))
        .map((n) => {
          const ver = versionById.get(n.versionId)!;
          const sharedCanonicalKey = computeSharedCanonicalKey(
            ver.constituents.map((c) => c.conceptId)
          );
          return {
            local_amalgamation_id: n.amalgamationId,
            local_version_id: n.versionId,
            canonical_concept_key: sharedCanonicalKey,
            note_kind: n.isInitialObservation
              ? ("initial_observation" as const)
              : ("follow_up" as const),
            body: n.content,
            visibility: "private" as const,
            import_fingerprint: computeImportFingerprint([
              "note",
              universeScope,
              n.id,
              n.versionId,
              n.createdAt,
            ]),
            original_recorded_at: n.createdAt,
          };
        })
    : [];

  return {
    amalgamations,
    versions,
    evaluations,
    conception_notes,
  };
}
