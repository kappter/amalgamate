import { generateStableId } from "../lineage";
import type { Concept, DifficultyTier } from "../types";
import { computeTextSha256Hex } from "./csvParser";
import type {
  BankCoverageSummary,
  BranchBadgeConfig,
  BranchCoverageRow,
  BranchTargetOption,
  EvaluatedBranchBadge,
  ImportedBankNode,
  ImportedConceptBankRecord,
  SeedImportPreview,
  SeedTreeNode,
} from "./types";
import { normalizeCanonicalConceptName, sanitizeBankSlug } from "./validator";

const LOCAL_IMPORTED_BANKS_KEY = "amalgamator.seedEngine.banks.v1";
const LOCAL_IMPORTED_CONCEPTS_KEY = "amalgamator.seedEngine.concepts.v1";
const LOCAL_BRANCH_BADGES_KEY = "amalgamator.seedEngine.branchBadges.v1";

export interface LocalSeedEngineState {
  banks: ImportedConceptBankRecord[];
  /** Canonical concepts created via CSV imports (never overwriting existing concepts) */
  importedConcepts: Concept[];
  branchBadges: BranchBadgeConfig[];
}

export function loadLocalSeedEngineState(): LocalSeedEngineState {
  if (typeof window === "undefined") {
    return { banks: [], importedConcepts: [], branchBadges: [] };
  }
  try {
    const rawBanks = window.localStorage.getItem(LOCAL_IMPORTED_BANKS_KEY);
    const rawConcepts = window.localStorage.getItem(LOCAL_IMPORTED_CONCEPTS_KEY);
    const rawBadges = window.localStorage.getItem(LOCAL_BRANCH_BADGES_KEY);
    return {
      banks: rawBanks ? (JSON.parse(rawBanks) as ImportedConceptBankRecord[]) : [],
      importedConcepts: rawConcepts ? (JSON.parse(rawConcepts) as Concept[]) : [],
      branchBadges: rawBadges
        ? (JSON.parse(rawBadges) as BranchBadgeConfig[])
        : [],
    };
  } catch {
    return { banks: [], importedConcepts: [], branchBadges: [] };
  }
}

export function saveLocalSeedEngineState(state: LocalSeedEngineState): {
  ok: boolean;
  warning: string | null;
} {
  if (typeof window === "undefined") return { ok: true, warning: null };
  try {
    window.localStorage.setItem(
      LOCAL_IMPORTED_BANKS_KEY,
      JSON.stringify(state.banks)
    );
    window.localStorage.setItem(
      LOCAL_IMPORTED_CONCEPTS_KEY,
      JSON.stringify(state.importedConcepts)
    );
    window.localStorage.setItem(
      LOCAL_BRANCH_BADGES_KEY,
      JSON.stringify(state.branchBadges)
    );
    return { ok: true, warning: null };
  } catch {
    return {
      ok: false,
      warning:
        "Browser storage quota was reached while saving imported concept banks. Reversing older bank versions or switching to a shared universe will free local storage.",
    };
  }
}

/**
 * Transactionally constructs a versioned local ImportedConceptBankRecord and any
 * brand-new canonical concepts WITHOUT ever overwriting existing canonical concepts.
 */
export async function buildLocalBankImportTransaction(input: {
  universeId: string;
  bankName: string;
  bankSlug?: string;
  bankDescription?: string;
  sourceFilename: string;
  csvText: string;
  sourceAttribution?: string;
  rightsSummary?: string;
  preview: SeedImportPreview;
  existingCatalog: readonly Concept[];
  priorBanks: readonly ImportedConceptBankRecord[];
  importedByLabel?: string;
}): Promise<{
  nextBanks: ImportedConceptBankRecord[];
  newCanonicalConcepts: Concept[];
  createdBank: ImportedConceptBankRecord;
}> {
  if (!input.preview.valid) {
    throw new Error(
      "Cannot commit an invalid CSV preview. Resolve all validation errors first."
    );
  }

  const bankSlug = sanitizeBankSlug(input.bankSlug || input.bankName || input.sourceFilename);
  const sameSlugBanks = input.priorBanks.filter(
    (b) => b.universeId === input.universeId && b.bankSlug === bankSlug
  );
  const nextVersionNumber =
    sameSlugBanks.reduce((max, b) => Math.max(max, b.versionNumber), 0) + 1;
  const versionLabel = `v${nextVersionNumber}`;
  const bankImportId = generateStableId("bankimp");
  const now = new Date().toISOString();
  const sha256 = await computeTextSha256Hex(input.csvText);

  // Build canonical lookup (never mutates existing concepts)
  const canonicalById = new Map<string, Concept>();
  const canonicalByNormName = new Map<string, Concept>();
  for (const c of input.existingCatalog) {
    canonicalById.set(c.id, c);
    const norm = normalizeCanonicalConceptName(c.name);
    if (norm && !canonicalByNormName.has(norm)) {
      canonicalByNormName.set(norm, c);
    }
  }

  const newCanonicalConcepts: Concept[] = [];
  const reusedCanonicalIds = new Set<string>();
  const createdCanonicalIds = new Set<string>();
  const resolvedCanonicalByNodeKey = new Map<string, string>();

  // First pass: resolve canonical concept IDs for every concept node
  for (const row of input.preview.rows) {
    if (row.type !== "concept") continue;
    const norm = normalizeCanonicalConceptName(row.name);
    const existing =
      canonicalById.get(row.nodeId) ?? canonicalByNormName.get(norm);

    if (existing) {
      resolvedCanonicalByNodeKey.set(row.nodeId, existing.id);
      if (!createdCanonicalIds.has(existing.id)) {
        reusedCanonicalIds.add(existing.id);
      }
      continue;
    }

    // Create a brand-new canonical concept (never overwrites existing)
    const slugPart = row.nodeId
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .slice(0, 48);
    const canonicalId = `concept_imp_${bankSlug.replace(/-/g, "_").slice(0, 20)}_${slugPart}`;
    const finalId = canonicalById.has(canonicalId)
      ? generateStableId("concept_imp")
      : canonicalId;

    const created: Concept = {
      id: finalId,
      name: row.name,
      definition:
        row.definition ||
        `${row.name} (imported via ${input.bankName}${row.sourceRef ? ` · ${row.sourceRef}` : ""}).`,
      discipline: "custom",
      subtopic: row.sourceRef || input.bankName,
      difficulty: (row.difficulty || "intermediate") as DifficultyTier,
      source: "seed",
      bankId: bankSlug,
      bankVersion: versionLabel,
      version: 1,
      createdAt: now,
    };

    canonicalById.set(created.id, created);
    canonicalByNormName.set(norm, created);
    newCanonicalConcepts.push(created);
    createdCanonicalIds.add(created.id);
    resolvedCanonicalByNodeKey.set(row.nodeId, created.id);
  }

  // Second pass: walk preview tree to compute exact versioned distinct descendant concept sets
  const nodes: ImportedBankNode[] = [];
  const branchConceptIdsByNodeKey: Record<string, string[]> = {};
  const allBankConceptIds = new Set<string>();
  let sortCounter = 0;

  const walk = (treeNode: SeedTreeNode): Set<string> => {
    const currentOrder = sortCounter++;
    const canonicalId =
      treeNode.row.type === "concept"
        ? (resolvedCanonicalByNodeKey.get(treeNode.row.nodeId) ?? null)
        : null;

    const distinctSet = new Set<string>();
    if (canonicalId) {
      distinctSet.add(canonicalId);
      allBankConceptIds.add(canonicalId);
    }

    const nodeRecord: ImportedBankNode = {
      id: `${bankImportId}:${treeNode.row.nodeId}`,
      nodeKey: treeNode.row.nodeId,
      parentNodeKey: treeNode.row.parentId || null,
      nodeType: treeNode.row.type,
      name: treeNode.row.name,
      definition: treeNode.row.definition,
      sourceUrl: treeNode.row.sourceUrl || null,
      rights: treeNode.row.rights || null,
      difficulty: treeNode.row.difficulty ? (treeNode.row.difficulty as DifficultyTier) : null,
      sourceRef: treeNode.row.sourceRef || null,
      depth: treeNode.depth,
      sortOrder: currentOrder,
      canonicalConceptId: canonicalId,
      versionedDescendantConceptCount: 0,
      pathLabels: treeNode.pathLabels,
    };
    nodes.push(nodeRecord);

    for (const child of treeNode.children) {
      const childSet = walk(child);
      childSet.forEach((cid) => distinctSet.add(cid));
    }

    nodeRecord.versionedDescendantConceptCount = distinctSet.size;
    if (treeNode.row.type === "category" || distinctSet.size > 1) {
      branchConceptIdsByNodeKey[treeNode.row.nodeId] = Array.from(distinctSet);
    }
    return distinctSet;
  };

  for (const root of input.preview.roots) {
    walk(root);
  }
  branchConceptIdsByNodeKey["__all__"] = Array.from(allBankConceptIds);

  // Infer rights/attribution from CSV rows if not explicitly provided
  const firstRights =
    input.rightsSummary?.trim() ||
    input.preview.rows.find((r) => r.rights)?.rights ||
    "User-curated CSV import";
  const firstAttribution =
    input.sourceAttribution?.trim() ||
    input.preview.rows.find((r) => r.sourceUrl)?.sourceUrl ||
    input.sourceFilename;

  const createdBank: ImportedConceptBankRecord = {
    id: bankImportId,
    universeId: input.universeId,
    bankSlug,
    bankName: input.bankName.trim() || bankSlug,
    bankDescription: input.bankDescription?.trim() || "",
    versionNumber: nextVersionNumber,
    versionLabel,
    status: "active",
    sourceFilename: input.sourceFilename,
    sourceSha256: sha256,
    sourceAttribution: firstAttribution,
    rightsSummary: firstRights,
    nodeCount: input.preview.stats.totalRows,
    categoryCount: input.preview.stats.categoryCount,
    conceptCount: allBankConceptIds.size,
    reusedCanonicalConceptsCount: reusedCanonicalIds.size,
    createdCanonicalConceptsCount: createdCanonicalIds.size,
    maxDepth: input.preview.stats.maxDepth,
    importedByLabel: input.importedByLabel || "Local Explorer",
    importedAt: now,
    reversedAt: null,
    reversalReason: null,
    nodes,
    branchConceptIdsByNodeKey,
  };

  // Supersede any previously active version of the same bankSlug (preserving full history!)
  const nextBanks: ImportedConceptBankRecord[] = [
    createdBank,
    ...input.priorBanks.map((b) =>
      b.universeId === input.universeId &&
      b.bankSlug === bankSlug &&
      b.status === "active"
        ? { ...b, status: "superseded" as const }
        : b
    ),
  ];

  return { nextBanks, newCanonicalConcepts, createdBank };
}

/**
 * Reverses a bank import version cleanly without deleting canonical concepts
 * that may participate in existing amalgamations or other banks.
 * Automatically restores the most recent superseded version of the same bankSlug if present.
 */
export function reverseLocalBankImport(
  banks: readonly ImportedConceptBankRecord[],
  bankImportId: string,
  reason = "Reversed by authorized curator"
): ImportedConceptBankRecord[] {
  const target = banks.find((b) => b.id === bankImportId);
  if (!target || target.status === "reversed") return [...banks];

  const now = new Date().toISOString();
  const updated = banks.map((b) =>
    b.id === bankImportId
      ? {
          ...b,
          status: "reversed" as const,
          reversedAt: now,
          reversalReason: reason,
        }
      : b
  );

  // If the reversed import was active, restore the highest-version superseded version of the same slug
  if (target.status === "active") {
    const candidates = updated
      .filter(
        (b) =>
          b.universeId === target.universeId &&
          b.bankSlug === target.bankSlug &&
          b.status === "superseded"
      )
      .sort((a, b) => b.versionNumber - a.versionNumber);

    if (candidates.length > 0) {
      const restoreId = candidates[0].id;
      return updated.map((b) =>
        b.id === restoreId ? { ...b, status: "active" as const } : b
      );
    }
  }

  return updated;
}

/**
 * Builds selectable hierarchical branch target options for Exploration Compass
 * orb targeting (supports whole-bank and arbitrary-depth branch targeting).
 */
export function buildBranchTargetOptions(
  banks: readonly ImportedConceptBankRecord[]
): BranchTargetOption[] {
  const activeBanks = banks.filter((b) => b.status === "active");
  const options: BranchTargetOption[] = [];

  for (const bank of activeBanks) {
    options.push({
      targetKey: `${bank.id}::__all__`,
      bankImportId: bank.id,
      bankSlug: bank.bankSlug,
      bankName: bank.bankName,
      versionLabel: bank.versionLabel,
      branchNodeKey: "__all__",
      branchName: `${bank.bankName} (All Branches)`,
      pathLabel: `${bank.bankName} (${bank.versionLabel})`,
      depth: -1,
      conceptCount: bank.branchConceptIdsByNodeKey["__all__"]?.length ?? bank.conceptCount,
    });

    const categoryNodes = bank.nodes
      .filter(
        (n) =>
          n.nodeType === "category" && n.versionedDescendantConceptCount > 0
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);

    for (const node of categoryNodes) {
      options.push({
        targetKey: `${bank.id}::${node.nodeKey}`,
        bankImportId: bank.id,
        bankSlug: bank.bankSlug,
        bankName: bank.bankName,
        versionLabel: bank.versionLabel,
        branchNodeKey: node.nodeKey,
        branchName: node.name,
        pathLabel: node.pathLabels.join(" › "),
        depth: node.depth,
        conceptCount: node.versionedDescendantConceptCount,
      });
    }
  }

  return options;
}

export function resolveBranchConceptIdSet(
  banks: readonly ImportedConceptBankRecord[],
  targetKey: string | null | undefined
): ReadonlySet<string> | null {
  if (!targetKey) return null;
  const sepIdx = targetKey.indexOf("::");
  if (sepIdx === -1) return null;
  const bankImportId = targetKey.slice(0, sepIdx);
  const branchNodeKey = targetKey.slice(sepIdx + 2);
  const bank = banks.find((b) => b.id === bankImportId && b.status === "active");
  if (!bank) return new Set();
  const list = bank.branchConceptIdsByNodeKey[branchNodeKey] ?? [];
  return new Set(list);
}

/**
 * Evaluates a configurable branch-specific exploration badge strictly on
 * distinct concept exposure against versioned branch counts (never mastery).
 */
export function evaluateBranchBadge(
  config: BranchBadgeConfig,
  exposedDistinctCount: number,
  versionedTotal: number
): EvaluatedBranchBadge {
  const safeTotal = Math.max(0, versionedTotal);
  const ratio = safeTotal > 0 ? Math.min(1, exposedDistinctCount / safeTotal) : 0;
  const meetsMinCount = exposedDistinctCount >= config.minDistinctConcepts;
  const meetsMinRatio =
    config.minCoverageRatio === null || ratio >= config.minCoverageRatio;
  const targetForRatio =
    config.minCoverageRatio !== null && safeTotal > 0
      ? Math.ceil(config.minCoverageRatio * safeTotal)
      : 0;
  const effectiveTarget = Math.max(config.minDistinctConcepts, targetForRatio);

  return {
    config,
    exposedCount: exposedDistinctCount,
    versionedTotal: safeTotal,
    coverageRatio: ratio,
    earned: config.isActive && safeTotal > 0 && meetsMinCount && meetsMinRatio,
    remainingConcepts: Math.max(0, effectiveTarget - exposedDistinctCount),
  };
}

/**
 * Computes versioned distinct concept exposure per bank and hierarchical branch
 * for Intellectual Passport. Exposure is explicitly distinct from mastery.
 */
export function computeBankBranchCoverageSummaries(
  banks: readonly ImportedConceptBankRecord[],
  exposedConceptIds: ReadonlySet<string>,
  branchBadgeConfigs: readonly BranchBadgeConfig[] = []
): BankCoverageSummary[] {
  const activeBanks = banks.filter((b) => b.status === "active");

  return activeBanks.map((bank) => {
    const bankIds = bank.branchConceptIdsByNodeKey["__all__"] ?? [];
    let bankExposed = 0;
    for (const cid of bankIds) {
      if (exposedConceptIds.has(cid)) bankExposed += 1;
    }
    const bankTotal = bankIds.length;

    const categoryNodes = bank.nodes
      .filter(
        (n) =>
          n.nodeType === "category" && n.versionedDescendantConceptCount > 0
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const branches: BranchCoverageRow[] = categoryNodes.map((node) => {
      const ids = bank.branchConceptIdsByNodeKey[node.nodeKey] ?? [];
      let exposed = 0;
      for (const cid of ids) {
        if (exposedConceptIds.has(cid)) exposed += 1;
      }
      const total = node.versionedDescendantConceptCount;
      const ratio = total > 0 ? Math.min(1, exposed / total) : 0;

      const matchingBadges = branchBadgeConfigs
        .filter(
          (cfg) =>
            cfg.isActive &&
            cfg.bankImportId === bank.id &&
            cfg.branchNodeKey === node.nodeKey
        )
        .map((cfg) => evaluateBranchBadge(cfg, exposed, total));

      return {
        bankImportId: bank.id,
        bankSlug: bank.bankSlug,
        bankName: bank.bankName,
        versionLabel: bank.versionLabel,
        branchNodeKey: node.nodeKey,
        branchName: node.name,
        pathLabel: node.pathLabels.join(" › "),
        depth: node.depth,
        exposedDistinctConcepts: exposed,
        versionedTotalConcepts: total,
        coverageRatio: ratio,
        badges: matchingBadges,
      };
    });

    return {
      bankImportId: bank.id,
      bankSlug: bank.bankSlug,
      bankName: bank.bankName,
      versionLabel: bank.versionLabel,
      versionNumber: bank.versionNumber,
      status: bank.status,
      exposedDistinctConcepts: bankExposed,
      versionedTotalConcepts: bankTotal,
      coverageRatio: bankTotal > 0 ? Math.min(1, bankExposed / bankTotal) : 0,
      branches,
    };
  });
}
