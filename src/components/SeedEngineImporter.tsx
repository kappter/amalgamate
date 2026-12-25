import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  FileSpreadsheet,
  FolderTree,
  GitMerge,
  History,
  Info,
  Layers,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import {
  generateStarterCsvTemplate,
  SEED_ENGINE_LIMITS,
  validateAndPreviewSeedCsv,
  type ImportedBankNode,
  type ImportedConceptBankRecord,
  type SeedImportPreview,
  type SeedTreeNode,
} from "@/modules/seed-engine";
import { cn } from "@/lib/utils";
import { CURATED_CONCEPT_BANKS, type CuratedConceptBank } from "@/modules/seed-engine/curatedBanks";

interface SeedEngineImporterProps {
  onTargetBranchAndExplore: (
    side: "left" | "right" | "both",
    targetKey: string,
    branchLabel: string
  ) => void;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface PreviewTreeItemProps {
  node: SeedTreeNode;
  expandedIds: ReadonlySet<string>;
  onToggle: (nodeId: string) => void;
  searchFilter: string;
}

function nodeMatchesSearch(node: SeedTreeNode, q: string): boolean {
  if (!q) return true;
  if (
    node.row.name.toLowerCase().includes(q) ||
    node.row.nodeId.toLowerCase().includes(q) ||
    node.row.sourceRef.toLowerCase().includes(q)
  ) {
    return true;
  }
  return node.children.some((c) => nodeMatchesSearch(c, q));
}

const PreviewTreeItem: React.FC<PreviewTreeItemProps> = ({
  node,
  expandedIds,
  onToggle,
  searchFilter,
}) => {
  if (searchFilter && !nodeMatchesSearch(node, searchFilter)) return null;
  const hasChildren = node.children.length > 0;
  const isExpanded = searchFilter ? true : expandedIds.has(node.row.nodeId);

  return (
    <div className="select-none">
      <div
        className={cn(
          "flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-slate-800/60",
          node.row.type === "category" ? "text-slate-100" : "text-slate-300"
        )}
        style={{ paddingLeft: `${Math.min(node.depth, 10) * 16 + 8}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(node.row.nodeId)}
            aria-label={isExpanded ? "Collapse branch" : "Expand branch"}
            className="p-0.5 text-slate-400 hover:text-amber-200 cursor-pointer"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        ) : (
          <span className="inline-block w-4 shrink-0 text-center text-[10px] text-slate-600">
            •
          </span>
        )}

        <span
          className={cn(
            "font-mono-meta rounded px-1.5 py-0.2 text-[10px]",
            node.row.type === "category"
              ? "bg-amber-400/15 text-amber-200 border border-amber-400/25"
              : "bg-sky-400/15 text-sky-200 border border-sky-400/25"
          )}
        >
          {node.row.type === "category" ? "CAT" : "CONCEPT"}
        </span>

        <span className="font-medium truncate">{node.row.name}</span>

        {node.row.sourceRef && (
          <span className="font-mono-meta text-[10px] text-slate-500 shrink-0">
            [{node.row.sourceRef}]
          </span>
        )}

        {node.row.type === "category" && (
          <span className="ml-auto font-mono-meta text-[10px] text-slate-400 shrink-0">
            {node.descendantConceptCount}{" "}
            {node.descendantConceptCount === 1 ? "concept" : "concepts"}
          </span>
        )}
      </div>

      {hasChildren && isExpanded && (
        <div>
          {node.children.map((child) => (
            <PreviewTreeItem
              key={child.row.nodeId}
              node={child}
              expandedIds={expandedIds}
              onToggle={onToggle}
              searchFilter={searchFilter}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface ImportedBankTreeProps {
  bank: ImportedConceptBankRecord;
  onTarget: (
    side: "left" | "right" | "both",
    targetKey: string,
    branchLabel: string
  ) => void;
}

const ImportedBankHierarchyExplorer: React.FC<ImportedBankTreeProps> = ({
  bank,
  onTarget,
}) => {
  const { channelPalette } = useAmalgamator();
  const [branchSearch, setBranchSearch] = useState("");
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const n of bank.nodes) {
      if (n.depth <= 1 && n.nodeType === "category") {
        initial.add(n.nodeKey);
      }
    }
    return initial;
  });

  const childrenByParent = useMemo(() => {
    const map = new Map<string, ImportedBankNode[]>();
    for (const n of bank.nodes) {
      const parent = n.parentNodeKey ?? "__root__";
      const list = map.get(parent) ?? [];
      list.push(n);
      map.set(parent, list);
    }
    for (const list of Array.from(map.values())) {
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return map;
  }, [bank.nodes]);

  const toggleKey = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const q = branchSearch.trim().toLowerCase();

  const matchingCategories = useMemo(() => {
    if (!q) return null;
    return bank.nodes.filter(
      (n) =>
        n.nodeType === "category" &&
        n.versionedDescendantConceptCount > 0 &&
        (n.name.toLowerCase().includes(q) ||
          (n.sourceRef ?? "").toLowerCase().includes(q) ||
          n.pathLabels.join(" ").toLowerCase().includes(q))
    );
  }, [bank.nodes, q]);

  const renderNode = (node: ImportedBankNode) => {
    if (node.nodeType !== "category") return null;
    const childCategories = (childrenByParent.get(node.nodeKey) ?? []).filter(
      (c) => c.nodeType === "category"
    );
    const hasChildCats = childCategories.length > 0;
    const isExpanded = expandedKeys.has(node.nodeKey);
    const targetKey = `${bank.id}::${node.nodeKey}`;
    const shortLabel = `${bank.bankName}: ${node.name}`;

    return (
      <div key={node.nodeKey} className="space-y-0.5">
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-transparent px-2 py-1.5 hover:border-slate-800 hover:bg-slate-900/70"
          style={{ paddingLeft: `${Math.min(node.depth, 8) * 14 + 8}px` }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {hasChildCats ? (
              <button
                type="button"
                onClick={() => toggleKey(node.nodeKey)}
                className="p-0.5 text-slate-400 hover:text-amber-200 cursor-pointer"
                aria-label={isExpanded ? "Collapse branch" : "Expand branch"}
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4 inline-block text-center text-[10px] text-slate-600">
                └
              </span>
            )}
            <span className="text-xs font-medium text-slate-100 truncate">
              {node.name}
            </span>
            {node.sourceRef && (
              <span className="font-mono-meta text-[10px] text-slate-500">
                {node.sourceRef}
              </span>
            )}
            <span className="font-mono-meta rounded bg-slate-900 px-1.5 py-0.2 text-[10px] text-slate-400 border border-slate-800">
              {node.versionedDescendantConceptCount}
            </span>
          </div>

          {node.versionedDescendantConceptCount > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onTarget("left", targetKey, shortLabel)}
                style={{ "--channel-accent": channelPalette.A } as React.CSSProperties}
                className="channel-action rounded-lg border bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                title="Set Channel A source to this branch"
              >
                Channel A
              </button>
              <button
                type="button"
                onClick={() => onTarget("right", targetKey, shortLabel)}
                style={{ "--channel-accent": channelPalette.B } as React.CSSProperties}
                className="channel-action rounded-lg border bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                title="Set Channel B source to this branch"
              >
                Channel B
              </button>
              {node.versionedDescendantConceptCount >= 2 && (
                <button
                  type="button"
                  onClick={() => onTarget("both", targetKey, shortLabel)}
                  className="rounded border border-amber-400/35 bg-amber-400/12 px-1.5 py-0.5 text-[10px] font-medium text-amber-100 hover:bg-amber-400/25 cursor-pointer"
                  title="Explore within this branch (both channels)"
                >
                  Within Branch
                </button>
              )}
            </div>
          )}
        </div>

        {hasChildCats && isExpanded && (
          <div>{childCategories.map((c) => renderNode(c))}</div>
        )}
      </div>
    );
  };

  const roots = childrenByParent.get("__root__") ?? [];

  return (
    <div className="mt-3 space-y-2.5 border-t border-slate-800/80 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={branchSearch}
            onChange={(e) => setBranchSearch(e.target.value)}
            placeholder={`Filter branches inside ${bank.bankName}...`}
            className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-300/50 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onTarget("left", `${bank.id}::__all__`, `${bank.bankName} (All)`)
            }
            style={{ "--channel-accent": channelPalette.A } as React.CSSProperties}
                className="channel-action rounded-lg border bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
          >
            All → Channel A
          </button>
          <button
            type="button"
            onClick={() =>
              onTarget("right", `${bank.id}::__all__`, `${bank.bankName} (All)`)
            }
            style={{ "--channel-accent": channelPalette.B } as React.CSSProperties}
                className="channel-action rounded-lg border bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
          >
            All → Channel B
          </button>
          {bank.conceptCount >= 2 && (
            <button
              type="button"
              onClick={() =>
                onTarget("both", `${bank.id}::__all__`, `${bank.bankName} (All)`)
              }
              className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-400/25 cursor-pointer"
            >
              Explore Entire Bank
            </button>
          )}
        </div>
      </div>

      <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-800/80 bg-slate-950/60 p-2">
        {matchingCategories ? (
          matchingCategories.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              No matching branches in {bank.bankName}.
            </div>
          ) : (
            <div className="space-y-1">
              {matchingCategories.slice(0, 80).map((node) => {
                const targetKey = `${bank.id}::${node.nodeKey}`;
                const shortLabel = `${bank.bankName}: ${node.name}`;
                return (
                  <div
                    key={node.nodeKey}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/70 bg-slate-900/50 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100">
                        {node.name}{" "}
                        <span className="font-mono-meta text-[10px] text-slate-400">
                          ({node.versionedDescendantConceptCount})
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {node.pathLabels.join(" › ")}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTarget("left", targetKey, shortLabel)}
                        style={{ "--channel-accent": channelPalette.A } as React.CSSProperties}
                className="channel-action rounded-lg border bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                      >
                        Channel A
                      </button>
                      <button
                        type="button"
                        onClick={() => onTarget("right", targetKey, shortLabel)}
                        style={{ "--channel-accent": channelPalette.B } as React.CSSProperties}
                className="channel-action rounded-lg border bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                      >
                        Channel B
                      </button>
                      {node.versionedDescendantConceptCount >= 2 && (
                        <button
                          type="button"
                          onClick={() => onTarget("both", targetKey, shortLabel)}
                          className="rounded border border-amber-400/35 bg-amber-400/12 px-1.5 py-0.5 text-[10px] text-amber-100 hover:bg-amber-400/25 cursor-pointer"
                        >
                          Within
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          roots.map((r) => renderNode(r))
        )}
      </div>
    </div>
  );
};

export function SeedEngineImporter({
  onTargetBranchAndExplore,
}: SeedEngineImporterProps) {
  const {
    allConcepts,
    importedConceptBanks,
    canImportConceptBanks,
    importConceptBankAuthorizationReason,
    commitSeedBankImport,
    reverseConceptBankImport,
  } = useAmalgamator();
  const { activeUniverse } = useAuthUniverse();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadRequestRef = useRef(0);
  const [loadingCuratedBank, setLoadingCuratedBank] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string>("");
  const [sourceFilename, setSourceFilename] = useState<string>("");
  const [bankName, setBankName] = useState<string>("");
  const [bankDescription, setBankDescription] = useState<string>("");
  const [sourceAttribution, setSourceAttribution] = useState<string>("");
  const [rightsSummary, setRightsSummary] = useState<string>("");
  const [preview, setPreview] = useState<SeedImportPreview | null>(null);
  const [previewSearch, setPreviewSearch] = useState<string>("");
  const [expandedPreviewIds, setExpandedPreviewIds] = useState<Set<string>>(
    new Set()
  );
  const [isImporting, setIsImporting] = useState(false);
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [expandedBankId, setExpandedBankId] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);

  const templateBase = `${import.meta.env.BASE_URL}templates/`;

  const runValidation = (
    rawCsv: string,
    filename: string,
    byteSize?: number
  ) => {
    const result = validateAndPreviewSeedCsv(rawCsv, {
      maxFileBytes:
        byteSize && byteSize > SEED_ENGINE_LIMITS.maxFileBytes
          ? SEED_ENGINE_LIMITS.maxFileBytes
          : undefined,
      existingConcepts: allConcepts,
      isAuthorized: canImportConceptBanks,
    });
    setCsvText(rawCsv);
    setSourceFilename(filename);
    setPreview(result);

    // Derive sensible default metadata from root node / filename
    const defaultName =
      result.roots[0]?.row.name ||
      filename.replace(/\.csv$/i, "").replace(/[-_]+/g, " ");
    setBankName(defaultName);
    setBankDescription("");
    const firstRights = result.rows.find((r) => r.rights)?.rights ?? "";
    const firstSource = result.rows.find((r) => r.sourceUrl)?.sourceUrl ?? "";
    setRightsSummary(firstRights);
    setSourceAttribution(firstSource);

    // Auto-expand roots and depth 1 for immediate hierarchy inspection
    const autoExpand = new Set<string>();
    const collectTop = (nodes: readonly SeedTreeNode[]) => {
      for (const n of nodes) {
        if (n.depth <= 1) autoExpand.add(n.row.nodeId);
        if (n.depth < 1) collectTop(n.children);
      }
    };
    collectTop(result.roots);
    setExpandedPreviewIds(autoExpand);
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    const request = ++loadRequestRef.current;
    setLoadingCuratedBank(null);
    setShowPasteBox(false);
    if (file.size > SEED_ENGINE_LIMITS.maxFileBytes) {
      runValidation("", file.name, file.size);
      toast.error(
        `CSV file exceeds the ${Math.round(SEED_ENGINE_LIMITS.maxFileBytes / (1024 * 1024))} MB operational limit.`
      );
      return;
    }
    const text = await file.text();
    if (request === loadRequestRef.current) runValidation(text, file.name, file.size);
  };

  const handleCuratedBankSelected = async (bank: CuratedConceptBank) => {
    const request = ++loadRequestRef.current;
    setLoadingCuratedBank(bank.id);
    setShowPasteBox(false);
    try {
      const response = await fetch(`${templateBase}${bank.filename}`);
      if (!response.ok) throw new Error(`Could not load the set (HTTP ${response.status}).`);
      const file = await response.blob();
      if (file.size > SEED_ENGINE_LIMITS.maxFileBytes) {
        throw new Error("The curated CSV exceeds the Seed Engine file-size limit.");
      }
      const rawCsv = await file.text();
      if (request !== loadRequestRef.current) return;
      runValidation(rawCsv, bank.filename, file.size);
      setBankName(bank.name);
      setBankDescription(bank.description);
      setSourceAttribution(bank.attribution);
      setRightsSummary(bank.rights);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      if (request === loadRequestRef.current) {
        toast.error(err instanceof Error ? err.message : "Unable to load the curated set.");
      }
    } finally {
      if (request === loadRequestRef.current) setLoadingCuratedBank(null);
    }
  };

  const handleTogglePreviewNode = (nodeId: string) => {
    setExpandedPreviewIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const expandAllPreview = () => {
    if (!preview) return;
    const allCats = new Set<string>();
    for (const r of preview.rows) {
      if (r.type === "category") allCats.add(r.nodeId);
    }
    setExpandedPreviewIds(allCats);
  };

  const collapseAllPreview = () => {
    setExpandedPreviewIds(new Set());
  };

  const handleConfirmImport = async () => {
    if (!preview || !preview.valid) return;
    if (!bankName.trim()) {
      toast.error("Please provide a concept bank name before importing.");
      return;
    }
    setIsImporting(true);
    try {
      const receipt = await commitSeedBankImport({
        bankName: bankName.trim(),
        bankDescription: bankDescription.trim(),
        sourceFilename: sourceFilename || "uploaded-bank.csv",
        csvText,
        sourceAttribution: sourceAttribution.trim(),
        rightsSummary: rightsSummary.trim(),
        preview,
      });
      toast.success(
        `Imported "${receipt.bankName}" (${receipt.versionLabel}) with ${receipt.conceptCount} distinct concepts — ready for orbital exploration.`
      );
      setCsvText("");
      setSourceFilename("");
      setPreview(null);
      setShowPasteBox(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Transactional import failed."
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleReverseImport = async (bank: ImportedConceptBankRecord) => {
    setReversingId(bank.id);
    try {
      await reverseConceptBankImport(
        bank.id,
        `Reversed ${bank.bankName} ${bank.versionLabel} from Seed Engine`
      );
      toast.success(
        `Reversed "${bank.bankName}" (${bank.versionLabel}). Existing conceptual lineage and amalgamations remain intact.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to reverse bank import."
      );
    } finally {
      setReversingId(null);
    }
  };

  const activeBanks = useMemo(
    () => importedConceptBanks.filter((b) => b.status === "active"),
    [importedConceptBanks]
  );
  const historicalBanks = useMemo(
    () => importedConceptBanks.filter((b) => b.status !== "active"),
    [importedConceptBanks]
  );

  return (
    <div className="space-y-5" data-testid="seed-engine-importer">
      {/* Header & 7-Step Overview */}
      <section className="celestial-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-amber-300" />
              <span className="font-mono-meta text-xs font-semibold tracking-wider text-amber-200 uppercase">
                Milestone 1.3 · The Seed Engine
              </span>
              <span className="font-mono-meta rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300">
                {activeUniverse
                  ? `Shared Universe: ${activeUniverse.name}`
                  : "Local Browser Universe"}
              </span>
            </div>
            <h2 className="font-display mt-1 text-2xl font-medium text-slate-50">
              Universal Hierarchical Concept-Bank Importer
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Author any intellectual hierarchy in Google Sheets, export it as
              UTF-8 CSV (
              <code className="text-slate-300">
                node_id, parent_id, name, type
              </code>{" "}
              plus optional metadata), validate structure, preview the full tree,
              and commit a versioned, reversible import without ever overwriting
              existing canonical concepts.
            </p>
          </div>
          <div className="rounded-xl border border-slate-400/18 bg-slate-950/65 px-3.5 py-2 text-right text-[11px] text-slate-400">
            <div className="font-mono-meta text-slate-200 font-semibold">
              {activeBanks.length} active imported{" "}
              {activeBanks.length === 1 ? "bank" : "banks"}
            </div>
            <div className="font-mono-meta text-[10px] text-slate-500">
              Max {SEED_ENGINE_LIMITS.maxRows.toLocaleString()} rows ·{" "}
              {Math.round(SEED_ENGINE_LIMITS.maxFileBytes / (1024 * 1024))} MB ·
              depth {SEED_ENGINE_LIMITS.maxDepth}
            </div>
          </div>
        </div>

        {/* Authorization Notice when in a shared universe as a non-administrator */}
        {!canImportConceptBanks && (
          <div
            role="alert"
            data-testid="seed-auth-warning"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3.5 text-xs text-rose-100"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <div>
              <div className="font-semibold">Administrator Authorization Required</div>
              <p className="mt-0.5 text-rose-200/90">
                {importConceptBankAuthorizationReason} You may still validate and
                preview CSV files below, or explore already-imported banks in this
                universe.
              </p>
            </div>
          </div>
        )}

        {/* Step 1: Curated sets and editable templates */}
        <div className="mt-5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-400/20 font-mono-meta text-[11px] text-amber-200">1</span>
            <Sparkles className="h-4 w-4" />
            <h3 className="text-sm">Choose a Curated Concept Set</h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Explore discipline-specific knowledge collections. Preview a set's hierarchy,
            then confirm its import into your universe, or download the CSV to extend it.
          </p>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            {CURATED_CONCEPT_BANKS.map((bank) => {
              const imported = activeBanks.find(
                (active) => active.sourceFilename === bank.filename
              );
              return (
                <article
                  key={bank.id}
                  data-testid={`curated-bank-${bank.id}`}
                  className={cn("flex flex-col rounded-xl border p-4", bank.accent)}
                >
                  <div className="flex flex-wrap items-start justify-between gap-1">
                    <h4 className="font-display text-lg font-medium text-slate-100">{bank.name}</h4>
                    {imported && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Imported
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{bank.description}</p>
                  <p className="mt-3 font-mono-meta text-[11px] text-slate-400">
                    {bank.concepts.toLocaleString()} concepts · {bank.categories.toLocaleString()} categories
                  </p>
                  <div className="mt-auto pt-3 space-y-2">
                    {imported && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedBankId(imported.id);
                          document.getElementById("seed-imported-banks")?.scrollIntoView({ block: "start" });
                        }}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/22"
                      >
                        <Compass className="h-3.5 w-3.5" /> Explore imported set
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={loadingCuratedBank !== null || isImporting}
                      onClick={() => handleCuratedBankSelected(bank)}
                      data-testid={`preview-curated-${bank.id}`}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/12 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-300/22 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <FolderTree className="h-3.5 w-3.5" />
                      {loadingCuratedBank === bank.id ? "Loading set…" : imported ? "Preview source CSV" : "Preview set"}
                    </button>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <a
                        href={`${templateBase}${bank.filename}`}
                        download={bank.filename}
                        data-testid={bank.id === "roget" ? "download-roget-csv" : `download-${bank.id}-csv`}
                        className="inline-flex items-center gap-1 text-sky-200 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" /> Download CSV
                      </a>
                      <a
                        href={`${templateBase}${bank.provenanceFile}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-400 hover:text-slate-200 hover:underline"
                      >
                        Sources &amp; rights
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-400" aria-live="polite">
            {loadingCuratedBank ? "Loading and validating the selected set…" :
              CURATED_CONCEPT_BANKS.some((bank) => bank.filename === sourceFilename) && preview
                ? `${bankName} is loaded. Review its validation and hierarchy below.`
                : null}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => {
                downloadTextFile("concept-bank-template.csv", generateStarterCsvTemplate());
                toast.success("Downloaded starter Google Sheets CSV template.");
              }}
              data-testid="download-starter-template"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500"
            >
              <Download className="h-3.5 w-3.5" /> Starter Template (.csv)
            </button>
            <a
              href={`${templateBase}sample-interdisciplinary-hierarchy.csv`}
              download="sample-interdisciplinary-hierarchy.csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500"
            >
              <Download className="h-3.5 w-3.5 text-sky-300" /> Sample Multi-Depth CSV
            </a>
          </div>
        </div>

        {/* Step 2: Upload CSV */}
        <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-400/20 font-mono-meta text-[11px] text-amber-200">
                2
              </span>
              <span>Upload CSV for Validation &amp; Hierarchy Preview</span>
            </div>
            <button
              type="button"
              disabled={loadingCuratedBank !== null || isImporting}
              onClick={() => setShowPasteBox((v) => !v)}
              className="text-[11px] text-slate-400 underline-offset-2 hover:text-amber-200 hover:underline cursor-pointer"
            >
              {showPasteBox ? "Hide raw CSV paste" : "Or paste raw CSV text"}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              disabled={loadingCuratedBank !== null || isImporting}
              data-testid="seed-csv-file-input"
              onChange={(e) =>
                handleFileSelected(e.target.files?.[0] ?? null).catch(() => {})
              }
              className="hidden"
            />
            <button
              type="button"
              disabled={loadingCuratedBank !== null || isImporting}
              onClick={() => fileInputRef.current?.click()}
              data-testid="seed-csv-upload-button"
              className="inline-flex items-center gap-2 rounded-xl border border-dashed border-amber-300/45 bg-amber-300/[0.06] px-4 py-2.5 text-xs font-semibold text-amber-100 hover:bg-amber-300/15 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-amber-300" />
              {sourceFilename
                ? `Uploaded: ${sourceFilename} (choose another)`
                : "Choose CSV File from Computer / Google Sheets Export"}
            </button>
            <span className="text-[11px] text-slate-500">
              UTF-8 &amp; full Unicode · Quoted fields · Blank{" "}
              <code className="text-slate-400">parent_id</code> = root node
            </span>
          </div>

          {showPasteBox && (
            <div className="mt-3 space-y-2">
              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="node_id,parent_id,name,type,definition,source_url,rights,difficulty,source_ref"
                data-testid="seed-csv-paste-textarea"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-amber-300/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  ++loadRequestRef.current;
                  runValidation(csvText, "pasted-concept-bank.csv");
                }}
                disabled={loadingCuratedBank !== null || isImporting}
                data-testid="seed-csv-validate-paste-button"
                className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/25 cursor-pointer"
              >
                Validate &amp; Preview Pasted CSV
              </button>
            </div>
          )}
        </div>

        {/* Steps 3, 4, 5 & 6: Validation Results, Complete Hierarchy Preview, Errors/Duplicates & Confirm */}
        {preview && (
          <div
            data-testid="seed-validation-preview"
            className="mt-4 space-y-4 rounded-xl border border-slate-700/80 bg-slate-950/75 p-4"
          >
            {/* Step 3 Status Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                {preview.valid ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
                )}
                <div>
                  <div className="text-sm font-semibold text-slate-100">
                    {preview.valid
                      ? "Validation Passed — Ready to Confirm Transactional Import"
                      : `Validation Blocked — ${preview.errors.length} ${preview.errors.length === 1 ? "Error" : "Errors"} Found`}
                  </div>
                  <div className="font-mono-meta text-[11px] text-slate-400">
                    {preview.stats.totalRows.toLocaleString()} nodes (
                    {preview.stats.categoryCount} categories ·{" "}
                    {preview.stats.conceptCount} concepts) ·{" "}
                    {preview.stats.rootCount} root
                    {preview.stats.rootCount === 1 ? "" : "s"} · max depth{" "}
                    {preview.stats.maxDepth}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono-meta text-[11px]">
                <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-200">
                  +{preview.stats.newCanonicalConcepts} new concepts
                </span>
                <span className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-sky-200">
                  {preview.stats.existingCanonicalMatches} reused canonical
                </span>
              </div>
            </div>

            {/* Step 5A: Validation Errors */}
            {preview.errors.length > 0 && (
              <div
                data-testid="seed-validation-errors"
                className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-3.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-200">
                  <AlertTriangle className="h-4 w-4" />
                  <span>
                    Blocking Validation Errors ({preview.errors.length})
                  </span>
                </div>
                <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-xs text-rose-100">
                  {preview.errors.slice(0, 50).map((err, idx) => (
                    <li
                      key={`${err.code}-${err.rowNumber}-${idx}`}
                      className="rounded-lg border border-rose-400/20 bg-slate-950/60 px-2.5 py-1.5"
                    >
                      <span className="font-mono-meta mr-2 rounded bg-rose-500/25 px-1.5 py-0.2 text-[10px] text-rose-200">
                        {err.code}
                      </span>
                      {typeof err.rowNumber === "number" && err.rowNumber > 0 && (
                        <span className="font-mono-meta mr-2 text-[11px] text-rose-300">
                          Row {err.rowNumber}
                        </span>
                      )}
                      {err.nodeId && (
                        <span className="font-mono-meta mr-2 text-[11px] text-slate-300">
                          [{err.nodeId}]
                        </span>
                      )}
                      <span>{err.message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Step 5B: Duplicate / Canonical Reuse Notice (Never Silently Overwrites) */}
            {preview.duplicates.length > 0 && (
              <div
                data-testid="seed-duplicate-records"
                className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
                  <GitMerge className="h-4 w-4" />
                  <span>
                    Duplicate &amp; Cross-Bank Canonical Reconciliation (
                    {preview.duplicates.length})
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-sky-100/80">
                  Existing canonical concepts are never silently overwritten.
                  Matching concepts below will participate in this bank while
                  preserving their original canonical definitions and identities.
                </p>
                <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-sky-100">
                  {preview.duplicates.slice(0, 40).map((dup, idx) => (
                    <li
                      key={`${dup.kind}-${dup.rowNumber}-${idx}`}
                      className="rounded-lg border border-sky-400/20 bg-slate-950/60 px-2.5 py-1 text-[11px]"
                    >
                      <span className="font-mono-meta mr-2 text-sky-300">
                        Row {dup.rowNumber}
                      </span>
                      <strong>{dup.name}</strong> — {dup.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Step 4: Interactive Complete Hierarchy Preview */}
            {preview.roots.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                    <FolderTree className="h-4 w-4" />
                    <span>Complete Hierarchy Preview</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="search"
                      value={previewSearch}
                      onChange={(e) => setPreviewSearch(e.target.value)}
                      placeholder="Filter preview tree..."
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:border-amber-300/50 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={expandAllPreview}
                      className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Expand All
                    </button>
                    <button
                      type="button"
                      onClick={collapseAllPreview}
                      className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Collapse
                    </button>
                  </div>
                </div>

                <div
                  data-testid="seed-hierarchy-tree-preview"
                  className="max-h-72 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/80 p-2"
                >
                  {preview.roots.map((root) => (
                    <PreviewTreeItem
                      key={root.row.nodeId}
                      node={root}
                      expandedIds={expandedPreviewIds}
                      onToggle={handleTogglePreviewNode}
                      searchFilter={previewSearch.trim().toLowerCase()}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Step 6: Metadata & Confirm Transactional Import */}
            {preview.valid && (
              <div className="space-y-3 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Confirm Transactional Versioned Import</span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">
                      Bank Name *
                    </span>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      data-testid="seed-bank-name-input"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-amber-300/60 focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">
                      Rights / License Summary
                    </span>
                    <input
                      type="text"
                      value={rightsSummary}
                      onChange={(e) => setRightsSummary(e.target.value)}
                      placeholder="e.g., Public Domain (1911)"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-amber-300/60 focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">
                      Source Attribution
                    </span>
                    <input
                      type="text"
                      value={sourceAttribution}
                      onChange={(e) => setSourceAttribution(e.target.value)}
                      placeholder="Edition, publisher, or source URL"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-amber-300/60 focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">
                      Description (optional)
                    </span>
                    <input
                      type="text"
                      value={bankDescription}
                      onChange={(e) => setBankDescription(e.target.value)}
                      placeholder="Purpose or domain scope of this bank"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-amber-300/60 focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-400">
                    Transactional commit · SHA-256 provenance recorded · Fully
                    reversible without harming existing lineage.
                  </span>
                  <button
                    type="button"
                    disabled={isImporting || loadingCuratedBank !== null || !canImportConceptBanks}
                    onClick={() => handleConfirmImport().catch(() => {})}
                    data-testid="seed-confirm-import-button"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-45 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isImporting ? "Importing..." : "Confirm & Import Bank"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Step 7: Active Imported Concept Banks & Branch Targeting */}
      <section
        className="celestial-panel rounded-2xl p-5"
        id="seed-imported-banks"
        data-testid="imported-banks-list"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-amber-300" />
              <h3 className="font-display text-xl font-medium text-slate-50">
                Imported Concept Banks ({activeBanks.length})
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Target any hierarchical branch as the source of Channel A, Channel B,
              or both channels to explore within branches, across branches, or
              across separate banks.
            </p>
          </div>
        </div>

        {activeBanks.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
            <Info className="mx-auto mb-2 h-5 w-5 text-slate-500" />
            No hierarchical concept banks imported yet. Choose a curated set above, preview its hierarchy, and confirm the import to begin branch-targeted exploration.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {activeBanks.map((bank) => {
              const isExpanded = expandedBankId === bank.id;
              return (
                <div
                  key={bank.id}
                  data-testid={`imported-bank-${bank.bankSlug}`}
                  className="rounded-xl border border-slate-700/75 bg-slate-950/65 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display text-lg font-medium text-slate-50">
                          {bank.bankName}
                        </h4>
                        <span className="font-mono-meta rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] text-emerald-200">
                          {bank.versionLabel} · active
                        </span>
                        <span className="font-mono-meta text-[11px] text-slate-400">
                          {bank.conceptCount} concepts · {bank.categoryCount}{" "}
                          branches · depth {bank.maxDepth}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                        <span>File: {bank.sourceFilename}</span>
                        <span>Rights: {bank.rightsSummary}</span>
                        {bank.reusedCanonicalConceptsCount > 0 && (
                          <span className="text-sky-300">
                            {bank.reusedCanonicalConceptsCount} canonical concepts
                            reused across banks
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBankId(isExpanded ? null : bank.id)
                        }
                        data-testid={`toggle-bank-branches-${bank.bankSlug}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/12 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-300/22 cursor-pointer"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        {isExpanded ? "Hide Branches" : "Browse & Target Branches"}
                      </button>

                      {canImportConceptBanks && (
                        <button
                          type="button"
                          disabled={reversingId === bank.id}
                          onClick={() => handleReverseImport(bank).catch(() => {})}
                          data-testid={`reverse-bank-${bank.bankSlug}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-500/20 disabled:opacity-45 cursor-pointer"
                          title="Reversibly deactivate this import record without deleting canonical concepts used in amalgamations"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {reversingId === bank.id ? "Reversing..." : "Reverse"}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <ImportedBankHierarchyExplorer
                      bank={bank}
                      onTarget={onTargetBranchAndExplore}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Reversible Import History (Superseded / Reversed versions) */}
        {historicalBanks.length > 0 && (
          <div className="mt-5 border-t border-slate-800/80 pt-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <History className="h-3.5 w-3.5" />
              <span>Import Version &amp; Reversal Audit History</span>
            </div>
            <div className="mt-2 space-y-1.5">
              {historicalBanks.map((b) => (
                <div
                  key={b.id}
                  data-testid={`historical-bank-${b.bankSlug}-${b.versionLabel}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-xs text-slate-400"
                >
                  <div>
                    <span className="font-medium text-slate-300">
                      {b.bankName}
                    </span>{" "}
                    <span className="font-mono-meta text-[11px]">
                      ({b.versionLabel})
                    </span>{" "}
                    · {b.sourceFilename}
                    {b.reversalReason && (
                      <span className="ml-2 text-slate-500">
                        — {b.reversalReason}
                      </span>
                    )}
                  </div>
                  <span
                    className={cn(
                      "font-mono-meta rounded-full px-2 py-0.5 text-[10px] uppercase",
                      b.status === "reversed"
                        ? "border border-rose-400/30 bg-rose-500/10 text-rose-300"
                        : "border border-slate-700 bg-slate-900 text-slate-400"
                    )}
                  >
                    {b.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
