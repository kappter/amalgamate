import type { DifficultyTier } from "../types";

export const SEED_ENGINE_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024, // 5 MB UTF-8 CSV cap
  maxRows: 10_000, // Safe operational row limit
  maxDepth: 64, // Unlimited logical depth up to safe operational limit
  maxNameLength: 180,
  maxDefinitionLength: 2_000,
  maxSourceRefLength: 280,
  maxRightsLength: 400,
} as const;

export const REQUIRED_CSV_COLUMNS = [
  "node_id",
  "parent_id",
  "name",
  "type",
] as const;

export const OPTIONAL_CSV_COLUMNS = [
  "definition",
  "source_url",
  "rights",
  "difficulty",
  "source_ref",
] as const;

export const ALL_CSV_COLUMNS = [
  ...REQUIRED_CSV_COLUMNS,
  ...OPTIONAL_CSV_COLUMNS,
] as const;

export type SeedNodeType = "category" | "concept";

export interface SeedCsvNodeRow {
  /** 1-based physical line/record number in CSV (header is 1, first data row is 2) */
  rowNumber: number;
  nodeId: string;
  parentId: string;
  name: string;
  type: SeedNodeType;
  definition: string;
  sourceUrl: string;
  rights: string;
  difficulty: DifficultyTier | "";
  sourceRef: string;
}

export type SeedValidationCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "CSV_SYNTAX_ERROR"
  | "MISSING_REQUIRED_COLUMN"
  | "MAX_ROWS_EXCEEDED"
  | "MALFORMED_ROW"
  | "MISSING_NODE_ID"
  | "INVALID_NODE_ID"
  | "MISSING_NAME"
  | "NAME_TOO_LONG"
  | "INVALID_TYPE"
  | "DUPLICATE_NODE_ID"
  | "MISSING_PARENT"
  | "CIRCULAR_REFERENCE"
  | "MAX_DEPTH_EXCEEDED"
  | "INVALID_SOURCE_URL"
  | "INVALID_DIFFICULTY"
  | "DEFINITION_TOO_LONG"
  | "NO_CONCEPTS"
  | "UNAUTHORIZED_IMPORT"
  | "CONCEPT_AS_PARENT_NOTICE"
  | "UNKNOWN_EXTRA_COLUMNS";

export interface SeedValidationIssue {
  severity: "error" | "warning";
  code: SeedValidationCode;
  rowNumber?: number;
  nodeId?: string;
  field?: string;
  message: string;
}

export type SeedDuplicateKind =
  | "duplicate_node_id"
  | "duplicate_name_in_csv"
  | "existing_canonical_reuse";

export interface SeedDuplicateRecord {
  kind: SeedDuplicateKind;
  blocking: boolean;
  rowNumber: number;
  firstRowNumber?: number;
  nodeId: string;
  name: string;
  existingConceptId?: string;
  existingBankId?: string;
  message: string;
}

export interface SeedTreeNode {
  row: SeedCsvNodeRow;
  depth: number;
  pathNodeIds: string[];
  pathLabels: string[];
  children: SeedTreeNode[];
  descendantCategoryCount: number;
  descendantConceptCount: number;
  /** Matched existing canonical concept ID when type === 'concept' (non-overwriting reuse) */
  existingCanonicalConceptId?: string;
}

export interface SeedImportStats {
  totalRows: number;
  categoryCount: number;
  conceptCount: number;
  rootCount: number;
  maxDepth: number;
  existingCanonicalMatches: number;
  newCanonicalConcepts: number;
}

export interface SeedImportPreview {
  valid: boolean;
  headers: string[];
  rows: SeedCsvNodeRow[];
  roots: SeedTreeNode[];
  errors: SeedValidationIssue[];
  warnings: SeedValidationIssue[];
  duplicates: SeedDuplicateRecord[];
  stats: SeedImportStats;
}

export type ImportedBankStatus = "active" | "superseded" | "reversed";

export interface ImportedBankNode {
  /** Stable database or local node UUID/key */
  id: string;
  nodeKey: string;
  parentNodeKey: string | null;
  nodeType: SeedNodeType;
  name: string;
  definition: string;
  sourceUrl: string | null;
  rights: string | null;
  difficulty: DifficultyTier | null;
  sourceRef: string | null;
  depth: number;
  sortOrder: number;
  /** Canonical concept stable key / ID shared across banks without duplication */
  canonicalConceptId: string | null;
  /** Precomputed distinct canonical concepts in this branch for THIS bank version */
  versionedDescendantConceptCount: number;
  /** Materialized ancestor-to-self labels for readable path breadcrumbs */
  pathLabels: string[];
}

export interface ImportedConceptBankRecord {
  id: string;
  universeId: string;
  bankSlug: string;
  bankName: string;
  bankDescription: string;
  versionNumber: number;
  versionLabel: string;
  status: ImportedBankStatus;
  sourceFilename: string;
  sourceSha256: string;
  sourceAttribution: string;
  rightsSummary: string;
  nodeCount: number;
  categoryCount: number;
  conceptCount: number;
  reusedCanonicalConceptsCount: number;
  createdCanonicalConceptsCount: number;
  maxDepth: number;
  importedByLabel: string;
  importedAt: string;
  reversedAt: string | null;
  reversalReason: string | null;
  nodes: ImportedBankNode[];
  /**
   * Maps every branch nodeKey (and "__bank_root__" for the whole bank)
   * to the deduplicated list of canonical concept IDs belonging to that branch.
   */
  branchConceptIdsByNodeKey: Record<string, string[]>;
}

export interface BranchBadgeConfig {
  id: string;
  universeId: string;
  bankImportId: string;
  bankSlug: string;
  branchNodeKey: string;
  branchName: string;
  badgeSlug: string;
  badgeName: string;
  badgeDescription: string;
  minDistinctConcepts: number;
  minCoverageRatio: number | null;
  accentHex: string;
  isActive: boolean;
  createdAt: string;
}

export interface EvaluatedBranchBadge {
  config: BranchBadgeConfig;
  exposedCount: number;
  versionedTotal: number;
  coverageRatio: number;
  earned: boolean;
  remainingConcepts: number;
}

export interface BranchCoverageRow {
  bankImportId: string;
  bankSlug: string;
  bankName: string;
  versionLabel: string;
  branchNodeKey: string;
  branchName: string;
  pathLabel: string;
  depth: number;
  exposedDistinctConcepts: number;
  versionedTotalConcepts: number;
  coverageRatio: number;
  badges: EvaluatedBranchBadge[];
}

export interface BankCoverageSummary {
  bankImportId: string;
  bankSlug: string;
  bankName: string;
  versionLabel: string;
  versionNumber: number;
  status: ImportedBankStatus;
  exposedDistinctConcepts: number;
  versionedTotalConcepts: number;
  coverageRatio: number;
  branches: BranchCoverageRow[];
}

export interface BranchTargetOption {
  /** Composite selector value: "<bankImportId>::<branchNodeKey>" (or "<bankImportId>::__all__") */
  targetKey: string;
  bankImportId: string;
  bankSlug: string;
  bankName: string;
  versionLabel: string;
  branchNodeKey: string;
  branchName: string;
  pathLabel: string;
  depth: number;
  conceptCount: number;
}
