import type { Concept, DifficultyTier } from "../types";
import { parseCsvText } from "./csvParser";
import {
  ALL_CSV_COLUMNS,
  REQUIRED_CSV_COLUMNS,
  SEED_ENGINE_LIMITS,
  type SeedCsvNodeRow,
  type SeedDuplicateRecord,
  type SeedImportPreview,
  type SeedNodeType,
  type SeedTreeNode,
  type SeedValidationIssue,
} from "./types";

const VALID_DIFFICULTIES = new Set<DifficultyTier>([
  "foundational",
  "intermediate",
  "advanced",
  "graduate",
  "specialized",
]);

const KNOWN_COLUMNS = new Set<string>(ALL_CSV_COLUMNS);

/**
 * Normalizes a concept display name for non-overwriting canonical identity matching
 * across banks (case-insensitive, collapsed whitespace).
 */
export function normalizeCanonicalConceptName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function sanitizeBankSlug(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/\.csv$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 64) || "concept-bank";
}

export interface ValidateCsvOptions {
  /** Existing canonical concepts in the active universe (seed + user + prior imports) */
  existingConcepts?: readonly Pick<Concept, "id" | "name" | "bankId">[];
  /** Override safety limits for tests */
  maxRows?: number;
  maxDepth?: number;
  maxFileBytes?: number;
  /** Optional authorization gate check (UI surfaces clear error if false) */
  isAuthorized?: boolean;
}

export function validateAndPreviewSeedCsv(
  csvText: string,
  options: ValidateCsvOptions = {}
): SeedImportPreview {
  const maxRows = options.maxRows ?? SEED_ENGINE_LIMITS.maxRows;
  const maxDepth = options.maxDepth ?? SEED_ENGINE_LIMITS.maxDepth;
  const maxFileBytes = options.maxFileBytes ?? SEED_ENGINE_LIMITS.maxFileBytes;

  const errors: SeedValidationIssue[] = [];
  const warnings: SeedValidationIssue[] = [];
  const duplicates: SeedDuplicateRecord[] = [];

  if (options.isAuthorized === false) {
    errors.push({
      severity: "error",
      code: "UNAUTHORIZED_IMPORT",
      message:
        "Only universe owners and administrators are authorized to import concept banks into this shared universe.",
    });
  }

  const byteSize =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(csvText).byteLength
      : csvText.length;
  if (byteSize > maxFileBytes) {
    errors.push({
      severity: "error",
      code: "FILE_TOO_LARGE",
      message: `CSV exceeds the safe operational file size limit (${Math.round(maxFileBytes / (1024 * 1024))} MB).`,
    });
  }

  if (!csvText.trim()) {
    errors.push({
      severity: "error",
      code: "EMPTY_FILE",
      message: "The uploaded CSV file is empty.",
    });
    return emptyPreview([], errors, warnings, duplicates);
  }

  const parsed = parseCsvText(csvText);
  for (const syn of parsed.syntaxErrors) {
    errors.push({
      severity: "error",
      code: "CSV_SYNTAX_ERROR",
      rowNumber: syn.rowNumber,
      message: syn.message,
    });
  }

  if (parsed.headers.length === 0) {
    errors.push({
      severity: "error",
      code: "EMPTY_FILE",
      message: "No header row was found in the CSV file.",
    });
    return emptyPreview([], errors, warnings, duplicates);
  }

  // Check required columns
  const headerIndex = new Map<string, number>();
  parsed.headers.forEach((h, idx) => {
    if (!headerIndex.has(h)) {
      headerIndex.set(h, idx);
    }
  });

  const missingCols = REQUIRED_CSV_COLUMNS.filter((col) => !headerIndex.has(col));
  for (const col of missingCols) {
    errors.push({
      severity: "error",
      code: "MISSING_REQUIRED_COLUMN",
      rowNumber: 1,
      field: col,
      message: `Missing required CSV column "${col}". Required columns are: ${REQUIRED_CSV_COLUMNS.join(", ")}.`,
    });
  }

  const extraCols = parsed.headers.filter((h) => h && !KNOWN_COLUMNS.has(h));
  if (extraCols.length > 0) {
    warnings.push({
      severity: "warning",
      code: "UNKNOWN_EXTRA_COLUMNS",
      rowNumber: 1,
      message: `Ignoring unrecognized extra column(s): ${extraCols.join(", ")}.`,
    });
  }

  if (missingCols.length > 0) {
    return emptyPreview(parsed.headers, errors, warnings, duplicates);
  }

  if (parsed.records.length === 0) {
    errors.push({
      severity: "error",
      code: "EMPTY_FILE",
      message: "CSV contains a header row but zero data records.",
    });
    return emptyPreview(parsed.headers, errors, warnings, duplicates);
  }

  if (parsed.records.length > maxRows) {
    errors.push({
      severity: "error",
      code: "MAX_ROWS_EXCEEDED",
      message: `CSV has ${parsed.records.length.toLocaleString()} rows, exceeding the safe operational cap of ${maxRows.toLocaleString()} rows per import.`,
    });
  }

  // Build lookup of existing canonical concepts (by exact id and by normalized name)
  const existingById = new Map<string, Pick<Concept, "id" | "name" | "bankId">>();
  const existingByName = new Map<string, Pick<Concept, "id" | "name" | "bankId">>();
  for (const existing of options.existingConcepts ?? []) {
    existingById.set(existing.id, existing);
    const norm = normalizeCanonicalConceptName(existing.name);
    if (norm && !existingByName.has(norm)) {
      existingByName.set(norm, existing);
    }
  }

  const getCell = (fields: string[], col: string): string => {
    const idx = headerIndex.get(col);
    if (idx === undefined || idx >= fields.length) return "";
    return fields[idx].trim();
  };

  const rows: SeedCsvNodeRow[] = [];
  const rowByNodeId = new Map<string, SeedCsvNodeRow>();
  const firstSeenConceptName = new Map<string, SeedCsvNodeRow>();
  const matchedExistingByNodeId = new Map<string, string>();
  const expectedColCount = parsed.headers.length;

  for (const rec of parsed.records) {
    if (rec.fields.length !== expectedColCount) {
      errors.push({
        severity: "error",
        code: "MALFORMED_ROW",
        rowNumber: rec.rowNumber,
        message: `Row ${rec.rowNumber} has ${rec.fields.length} column(s), expected ${expectedColCount}. Check for unescaped commas or mismatched quotes.`,
      });
      continue;
    }

    const nodeId = getCell(rec.fields, "node_id");
    const parentId = getCell(rec.fields, "parent_id");
    const name = getCell(rec.fields, "name");
    const rawType = getCell(rec.fields, "type").toLowerCase();
    const definition = getCell(rec.fields, "definition");
    const sourceUrl = getCell(rec.fields, "source_url");
    const rights = getCell(rec.fields, "rights");
    const rawDifficulty = getCell(rec.fields, "difficulty").toLowerCase();
    const sourceRef = getCell(rec.fields, "source_ref");

    let rowHasBlockingError = false;

    if (!nodeId) {
      errors.push({
        severity: "error",
        code: "MISSING_NODE_ID",
        rowNumber: rec.rowNumber,
        field: "node_id",
        message: `Row ${rec.rowNumber} is missing a required "node_id".`,
      });
      rowHasBlockingError = true;
    } else if (/[\x00-\x1f\s]/.test(nodeId) || nodeId.length > 120) {
      errors.push({
        severity: "error",
        code: "INVALID_NODE_ID",
        rowNumber: rec.rowNumber,
        nodeId,
        field: "node_id",
        message: `Row ${rec.rowNumber}: node_id "${nodeId}" must be 1–120 characters without whitespace or control characters.`,
      });
      rowHasBlockingError = true;
    }

    if (!name) {
      errors.push({
        severity: "error",
        code: "MISSING_NAME",
        rowNumber: rec.rowNumber,
        nodeId: nodeId || undefined,
        field: "name",
        message: `Row ${rec.rowNumber} (${nodeId || "unnamed"}) is missing a required "name".`,
      });
      rowHasBlockingError = true;
    } else if (name.length > SEED_ENGINE_LIMITS.maxNameLength) {
      errors.push({
        severity: "error",
        code: "NAME_TOO_LONG",
        rowNumber: rec.rowNumber,
        nodeId: nodeId || undefined,
        field: "name",
        message: `Row ${rec.rowNumber}: name exceeds ${SEED_ENGINE_LIMITS.maxNameLength} characters.`,
      });
      rowHasBlockingError = true;
    }

    if (rawType !== "category" && rawType !== "concept") {
      errors.push({
        severity: "error",
        code: "INVALID_TYPE",
        rowNumber: rec.rowNumber,
        nodeId: nodeId || undefined,
        field: "type",
        message: `Row ${rec.rowNumber}: type "${rawType || "(empty)"}" is invalid. Supported node types are "category" and "concept".`,
      });
      rowHasBlockingError = true;
    }

    if (definition.length > SEED_ENGINE_LIMITS.maxDefinitionLength) {
      errors.push({
        severity: "error",
        code: "DEFINITION_TOO_LONG",
        rowNumber: rec.rowNumber,
        nodeId: nodeId || undefined,
        field: "definition",
        message: `Row ${rec.rowNumber}: definition exceeds ${SEED_ENGINE_LIMITS.maxDefinitionLength} characters.`,
      });
      rowHasBlockingError = true;
    }

    if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
      errors.push({
        severity: "error",
        code: "INVALID_SOURCE_URL",
        rowNumber: rec.rowNumber,
        nodeId: nodeId || undefined,
        field: "source_url",
        message: `Row ${rec.rowNumber}: source_url "${sourceUrl}" must use http:// or https://.`,
      });
      rowHasBlockingError = true;
    }

    let difficulty: DifficultyTier | "" = "";
    if (rawDifficulty) {
      if (VALID_DIFFICULTIES.has(rawDifficulty as DifficultyTier)) {
        difficulty = rawDifficulty as DifficultyTier;
      } else {
        errors.push({
          severity: "error",
          code: "INVALID_DIFFICULTY",
          rowNumber: rec.rowNumber,
          nodeId: nodeId || undefined,
          field: "difficulty",
          message: `Row ${rec.rowNumber}: difficulty "${rawDifficulty}" must be one of foundational, intermediate, advanced, graduate, specialized.`,
        });
        rowHasBlockingError = true;
      }
    }

    if (nodeId && rowByNodeId.has(nodeId)) {
      const prior = rowByNodeId.get(nodeId)!;
      const msg = `Duplicate node_id "${nodeId}" on row ${rec.rowNumber} (first defined on row ${prior.rowNumber}).`;
      errors.push({
        severity: "error",
        code: "DUPLICATE_NODE_ID",
        rowNumber: rec.rowNumber,
        nodeId,
        field: "node_id",
        message: msg,
      });
      duplicates.push({
        kind: "duplicate_node_id",
        blocking: true,
        rowNumber: rec.rowNumber,
        firstRowNumber: prior.rowNumber,
        nodeId,
        name: name || prior.name,
        message: msg,
      });
      continue;
    }

    if (rowHasBlockingError && (!nodeId || (rawType !== "category" && rawType !== "concept"))) {
      continue;
    }

    const row: SeedCsvNodeRow = {
      rowNumber: rec.rowNumber,
      nodeId,
      parentId,
      name,
      type: rawType as SeedNodeType,
      definition,
      sourceUrl,
      rights: rights.slice(0, SEED_ENGINE_LIMITS.maxRightsLength),
      difficulty,
      sourceRef: sourceRef.slice(0, SEED_ENGINE_LIMITS.maxSourceRefLength),
    };

    rows.push(row);
    rowByNodeId.set(nodeId, row);

    // Track non-blocking duplicate checks for concepts
    if (row.type === "concept") {
      const norm = normalizeCanonicalConceptName(row.name);
      const priorInCsv = firstSeenConceptName.get(norm);
      if (priorInCsv) {
        duplicates.push({
          kind: "duplicate_name_in_csv",
          blocking: false,
          rowNumber: row.rowNumber,
          firstRowNumber: priorInCsv.rowNumber,
          nodeId: row.nodeId,
          name: row.name,
          message: `Concept name "${row.name}" also appears at row ${priorInCsv.rowNumber} (${priorInCsv.nodeId}); both branches will share one canonical concept identity.`,
        });
      } else {
        firstSeenConceptName.set(norm, row);
      }

      const existing = existingById.get(row.nodeId) ?? existingByName.get(norm);
      if (existing) {
        matchedExistingByNodeId.set(row.nodeId, existing.id);
        duplicates.push({
          kind: "existing_canonical_reuse",
          blocking: false,
          rowNumber: row.rowNumber,
          nodeId: row.nodeId,
          name: row.name,
          existingConceptId: existing.id,
          existingBankId: existing.bankId,
          message: `Matches existing canonical concept "${existing.name}" (${existing.id}). Will link into this bank without overwriting or duplicating its canonical identity.`,
        });
      }
    }
  }

  // Validate parent references
  const childrenByParent = new Map<string, SeedCsvNodeRow[]>();
  const rootRows: SeedCsvNodeRow[] = [];
  let conceptParentNoticed = false;

  for (const row of rows) {
    if (!row.parentId) {
      rootRows.push(row);
      continue;
    }
    if (row.parentId === row.nodeId) {
      errors.push({
        severity: "error",
        code: "CIRCULAR_REFERENCE",
        rowNumber: row.rowNumber,
        nodeId: row.nodeId,
        field: "parent_id",
        message: `Row ${row.rowNumber}: node "${row.nodeId}" cannot be its own parent (self-referential cycle).`,
      });
      continue;
    }
    const parent = rowByNodeId.get(row.parentId);
    if (!parent) {
      errors.push({
        severity: "error",
        code: "MISSING_PARENT",
        rowNumber: row.rowNumber,
        nodeId: row.nodeId,
        field: "parent_id",
        message: `Row ${row.rowNumber}: node "${row.nodeId}" references missing parent_id "${row.parentId}".`,
      });
      continue;
    }
    if (parent.type === "concept" && !conceptParentNoticed) {
      conceptParentNoticed = true;
      warnings.push({
        severity: "warning",
        code: "CONCEPT_AS_PARENT_NOTICE",
        rowNumber: row.rowNumber,
        nodeId: row.nodeId,
        message: `One or more nodes use a "concept" node (e.g., "${parent.nodeId}") as a parent; nested concepts will still be preserved and traversable.`,
      });
    }
    const list = childrenByParent.get(row.parentId) ?? [];
    list.push(row);
    childrenByParent.set(row.parentId, list);
  }

  // Detect multi-node circular references via parent-pointer walking
  const visitState = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  const reportedCycles = new Set<string>();

  for (const row of rows) {
    if (visitState.get(row.nodeId) === 2) continue;
    const chain: SeedCsvNodeRow[] = [];
    const indexInChain = new Map<string, number>();
    let cur: SeedCsvNodeRow | undefined = row;

    while (cur && cur.parentId && cur.parentId !== cur.nodeId) {
      const state = visitState.get(cur.nodeId) ?? 0;
      if (state === 2) break;
      if (indexInChain.has(cur.nodeId)) {
        const startIdx = indexInChain.get(cur.nodeId)!;
        const cycleNodes = chain.slice(startIdx);
        const canonicalCycleKey = [...cycleNodes.map((n) => n.nodeId)]
          .sort()
          .join("->");
        if (!reportedCycles.has(canonicalCycleKey)) {
          reportedCycles.add(canonicalCycleKey);
          const loopLabel = [
            ...cycleNodes.map((n) => n.nodeId),
            cycleNodes[0].nodeId,
          ].join(" -> ");
          errors.push({
            severity: "error",
            code: "CIRCULAR_REFERENCE",
            rowNumber: cycleNodes[0].rowNumber,
            nodeId: cycleNodes[0].nodeId,
            field: "parent_id",
            message: `Circular parent reference detected: ${loopLabel}.`,
          });
        }
        break;
      }
      visitState.set(cur.nodeId, 1);
      indexInChain.set(cur.nodeId, chain.length);
      chain.push(cur);
      cur = rowByNodeId.get(cur.parentId);
    }

    for (const item of chain) {
      visitState.set(item.nodeId, 2);
    }
  }

  // Build hierarchical preview tree from rootRows with depth enforcement
  let computedMaxDepth = 0;
  let depthExceededReported = false;
  const visitedInTree = new Set<string>();

  const buildNode = (
    row: SeedCsvNodeRow,
    depth: number,
    pathIds: string[],
    pathLabels: string[]
  ): SeedTreeNode => {
    visitedInTree.add(row.nodeId);
    computedMaxDepth = Math.max(computedMaxDepth, depth);
    if (depth > maxDepth && !depthExceededReported) {
      depthExceededReported = true;
      errors.push({
        severity: "error",
        code: "MAX_DEPTH_EXCEEDED",
        rowNumber: row.rowNumber,
        nodeId: row.nodeId,
        message: `Hierarchy depth ${depth} exceeds the safe operational depth limit of ${maxDepth}.`,
      });
    }

    const nextIds = [...pathIds, row.nodeId];
    const nextLabels = [...pathLabels, row.name];
    const rawChildren =
      depth <= maxDepth ? (childrenByParent.get(row.nodeId) ?? []) : [];

    const childNodes: SeedTreeNode[] = [];
    let descCats = 0;
    let descConcepts = row.type === "concept" ? 1 : 0;

    for (const child of rawChildren) {
      if (visitedInTree.has(child.nodeId)) continue;
      const built = buildNode(child, depth + 1, nextIds, nextLabels);
      childNodes.push(built);
      descCats +=
        built.descendantCategoryCount + (child.type === "category" ? 1 : 0);
      descConcepts += built.descendantConceptCount;
    }

    return {
      row,
      depth,
      pathNodeIds: nextIds,
      pathLabels: nextLabels,
      children: childNodes,
      descendantCategoryCount: descCats,
      descendantConceptCount: descConcepts,
      existingCanonicalConceptId: matchedExistingByNodeId.get(row.nodeId),
    };
  };

  const roots = rootRows.map((r) => buildNode(r, 0, [], []));

  const categoryCount = rows.filter((r) => r.type === "category").length;
  const conceptRows = rows.filter((r) => r.type === "concept");
  const conceptCount = conceptRows.length;

  if (conceptCount === 0 && errors.length === 0) {
    errors.push({
      severity: "error",
      code: "NO_CONCEPTS",
      message:
        'A concept bank must include at least one row with type="concept" so participants can explore it.',
    });
  }

  const existingCanonicalMatches = conceptRows.filter((r) =>
    matchedExistingByNodeId.has(r.nodeId)
  ).length;
  const distinctNewNames = new Set(
    conceptRows
      .filter((r) => !matchedExistingByNodeId.has(r.nodeId))
      .map((r) => normalizeCanonicalConceptName(r.name))
  );

  return {
    valid: errors.length === 0,
    headers: parsed.headers,
    rows,
    roots,
    errors,
    warnings,
    duplicates,
    stats: {
      totalRows: rows.length,
      categoryCount,
      conceptCount,
      rootCount: roots.length,
      maxDepth: computedMaxDepth,
      existingCanonicalMatches,
      newCanonicalConcepts: distinctNewNames.size,
    },
  };
}

function emptyPreview(
  headers: string[],
  errors: SeedValidationIssue[],
  warnings: SeedValidationIssue[],
  duplicates: SeedDuplicateRecord[]
): SeedImportPreview {
  return {
    valid: false,
    headers,
    rows: [],
    roots: [],
    errors,
    warnings,
    duplicates,
    stats: {
      totalRows: 0,
      categoryCount: 0,
      conceptCount: 0,
      rootCount: 0,
      maxDepth: 0,
      existingCanonicalMatches: 0,
      newCanonicalConcepts: 0,
    },
  };
}
