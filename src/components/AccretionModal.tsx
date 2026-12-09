import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, GitBranch, Plus, Search, Sparkles } from "lucide-react";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ALL_DISCIPLINES,
  DIFFICULTY_LABELS,
  getDisciplineMeta,
  getAllAvailableConcepts,
  SEED_DISCIPLINES,
} from "@/modules/concept-banks";
import { isEligibleAccretionCandidate, searchAccretionCandidates } from "@/components/accretionLibrary";
import { CONSTITUENT_ROLES } from "@/modules/lineage";
import type {
  AmalgamationVersion,
  Concept,
  ConstituentRole,
  DifficultyTier,
  DisciplineId,
} from "@/modules/types";
import { cn } from "@/lib/utils";

interface AccretionModalProps {
  open: boolean;
  onClose: () => void;
  activeVersion: AmalgamationVersion;
  customConcepts: readonly Concept[];
  eligibleLibraryConcepts?: readonly Concept[];
  librarySourceLabel?: string;
  libraryEmptyReason?: string | null;
  onAccreteExisting: (input: {
    conceptId: string;
    role?: ConstituentRole;
    rationale?: string;
  }) => void;
  onAccreteCustom: (input: {
    name: string;
    definition: string;
    discipline?: DisciplineId;
    subtopic?: string;
    difficulty?: DifficultyTier;
    role?: ConstituentRole;
    rationale?: string;
  }) => void;
}

export function AccretionModal({
  open,
  onClose,
  activeVersion,
  customConcepts,
  eligibleLibraryConcepts,
  librarySourceLabel = "All available concepts",
  libraryEmptyReason,
  onAccreteExisting,
  onAccreteCustom,
}: AccretionModalProps) {
  const { channelPalette } = useAmalgamator();
  const [sourceMode, setSourceMode] = useState<"library" | "custom">("library");
  const [query, setQuery] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState<
    DisciplineId | "all"
  >("all");
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(
    null
  );

  // Custom concept fields
  const [customName, setCustomName] = useState("");
  const [customDefinition, setCustomDefinition] = useState("");
  const [customDiscipline, setCustomDiscipline] =
    useState<DisciplineId>("custom");
  const [customSubtopic, setCustomSubtopic] = useState("");

  // Shared accretion metadata
  const [role, setRole] = useState<ConstituentRole | "">("");
  const [rationale, setRationale] = useState("");
  const [error, setError] = useState<string | null>(null);

  const resetDraft = () => {
    setSourceMode("library");
    setQuery("");
    setDisciplineFilter("all");
    setSelectedConceptId(null);
    setCustomName("");
    setCustomDefinition("");
    setCustomDiscipline("custom");
    setCustomSubtopic("");
    setRole("");
    setRationale("");
    setError(null);
  };

  // Clear draft whenever dialog closes or the underlying parent version changes
  useEffect(() => {
    if (!open) {
      resetDraft();
    }
  }, [open]);

  useEffect(() => {
    resetDraft();
  }, [activeVersion.id]);

  const existingIds = useMemo(
    () => activeVersion.constituents.map((c) => c.conceptId),
    [activeVersion.constituents]
  );

  const libraryConcepts = useMemo(
    () => eligibleLibraryConcepts ?? getAllAvailableConcepts(customConcepts),
    [eligibleLibraryConcepts, customConcepts]
  );
  const existingIdSet = useMemo(() => new Set(existingIds), [existingIds]);
  const filteredConcepts = useMemo(
    () => searchAccretionCandidates(libraryConcepts, query, disciplineFilter, existingIdSet),
    [libraryConcepts, query, disciplineFilter, existingIdSet]
  );

  useEffect(() => {
    if (selectedConceptId && !isEligibleAccretionCandidate(selectedConceptId, libraryConcepts, existingIdSet)) {
      setSelectedConceptId(null);
      setError("The Channel A source changed or this entity is already present. Choose an eligible entity from the current source.");
    }
  }, [selectedConceptId, libraryConcepts, existingIdSet]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetDraft();
      onClose();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      if (sourceMode === "library") {
        if (!selectedConceptId) {
          setError("Select a concept from the library to introduce.");
          return;
        }
        if (!isEligibleAccretionCandidate(selectedConceptId, libraryConcepts, existingIdSet)) {
          setError("This entity is no longer available in the current Channel A source, or is already in the amalgamation.");
          return;
        }
        onAccreteExisting({
          conceptId: selectedConceptId,
          role: role || undefined,
          rationale: rationale.trim() || undefined,
        });
      } else {
        if (!customName.trim()) {
          setError("Please enter a name for the proposed concept.");
          return;
        }
        if (!customDefinition.trim()) {
          setError(
            "Please provide a concise definition for the proposed concept."
          );
          return;
        }
        onAccreteCustom({
          name: customName.trim(),
          definition: customDefinition.trim(),
          discipline: customDiscipline,
          subtopic: customSubtopic.trim() || undefined,
          role: role || undefined,
          rationale: rationale.trim() || undefined,
        });
      }
      resetDraft();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not branch encounter."
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-testid="accretion-dialog" style={{ "--channel-accent": channelPalette.A } as React.CSSProperties} className="accretion-dialog celestial-panel flex max-h-[90vh] max-w-2xl flex-col overflow-hidden border-violet-400/35 bg-[#0d1527] p-0 text-slate-100 sm:max-w-2xl">
        <DialogHeader className="border-b border-slate-400/15 px-5 py-4 text-left">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-violet-300" />
            <DialogTitle className="font-display text-xl font-medium text-slate-50">
              Introduce a Concept (Accretion)
            </DialogTitle>
          </div>
          <DialogDescription className="mt-1 text-xs leading-relaxed text-slate-400">
            Branching from{" "}
            <span className="font-mono-meta text-amber-200">
              {activeVersion.label}
            </span>{" "}
            creates a new independent configuration. Your parent configuration
            and its evaluations remain completely intact.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4"
        >
          {/* Mode Switcher: Library vs Propose Custom Concept */}
          <div
            role="group"
            aria-label="Concept source"
            className="grid grid-cols-2 gap-2 rounded-xl border border-slate-400/15 bg-slate-950/65 p-1"
          >
            <button
              type="button"
              aria-pressed={sourceMode === "library"}
              onClick={() => {
                setSourceMode("library");
                setError(null);
              }}
              className={cn(
                "channel-action rounded-lg border px-3 py-2 text-xs font-semibold transition-colors",
                sourceMode === "library"
                  ? "bg-slate-900 text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              Select from Channel A Bank
            </button>
            <button
              type="button"
              aria-pressed={sourceMode === "custom"}
              onClick={() => {
                setSourceMode("custom");
                setError(null);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                sourceMode === "custom"
                  ? "bg-violet-500/20 text-violet-100"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Propose New Concept
            </button>
          </div>

          {sourceMode === "library" ? (
            <div className="space-y-3">
              <div data-testid="accretion-source" className="channel-target-card rounded-lg border bg-slate-950/60 p-3 text-xs text-slate-100">
                <p className="channel-source-label font-medium break-words">{librarySourceLabel}</p>
                <p className="mt-1 text-slate-400">Add one entity while retaining every current constituent. Existing entities are excluded; individual locks never prevent adding.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search this source by name, subtopic, or definition..."
                    aria-label="Search concepts"
                    className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
                  />
                </div>
                <select
                  value={disciplineFilter}
                  onChange={(e) =>
                    setDisciplineFilter(e.target.value as DisciplineId | "all")
                  }
                  aria-label="Filter by discipline"
                  className="rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 focus:border-violet-400/60 focus:outline-none"
                >
                  <option value="all">All disciplines</option>
                  {ALL_DISCIPLINES.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div data-testid="accretion-candidates" className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-slate-400/14 bg-slate-950/55 p-2">
                {filteredConcepts.length === 0 ? (
                  <div data-testid="accretion-empty-source" className="px-3 py-6 text-center text-xs text-slate-400">
                    <p>{libraryConcepts.length === 0
                      ? (libraryEmptyReason || "No additional entities are available in this Channel A source. Current entities cannot be duplicated.")
                      : "No source entities match this search or discipline filter."}</p>
                    <p className="mt-2">The source has not been broadened automatically. Adjust Target on the Compass, or explicitly choose to{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMode("custom");
                        setCustomName(query);
                      }}
                      className="font-semibold text-violet-300 underline"
                    >
                      Propose New Concept
                    </button>{" "}
                    as a separate alternative.</p>
                  </div>
                ) : (
                  filteredConcepts.map((concept) => {
                    const disc = getDisciplineMeta(concept.discipline);
                    const selected = selectedConceptId === concept.id;
                    return (
                      <button
                        key={concept.id}
                        type="button"
                        aria-pressed={selected}
                        data-testid="accretion-candidate"
                        data-concept-id={concept.id}
                        aria-label={`Add ${concept.name}`}
                        onClick={() => setSelectedConceptId(concept.id)}
                        className={cn(
                          "flex w-full flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                          selected
                            ? "channel-target-card bg-slate-900 outline outline-1 outline-dashed outline-slate-100"
                            : "border-transparent hover:border-slate-400/20 hover:bg-slate-900/75"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-medium text-slate-100">
                            {concept.name}
                          </span>
                          <span className="flex items-center gap-1.5 text-[11px]">
                            <span style={{ color: disc.accentHex }}>
                              {disc.shortLabel}
                            </span>
                            <span className="font-mono-meta text-slate-500">
                              {DIFFICULTY_LABELS[concept.difficulty]}
                            </span>
                          </span>
                        </div>
                        <p className="line-clamp-2 text-xs text-slate-400">
                          {concept.definition}
                        </p>
                        {selected && <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-100"><CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />Selected</span>}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-400/14 bg-slate-950/55 p-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="custom-concept-name"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Concept name <span className="text-amber-300">*</span>
                  </label>
                  <input
                    id="custom-concept-name"
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g., Wind, Thermal Gradient, Friction"
                    className="mt-1 w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-concept-discipline"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Discipline
                  </label>
                  <select
                    id="custom-concept-discipline"
                    value={customDiscipline}
                    onChange={(e) =>
                      setCustomDiscipline(e.target.value as DisciplineId)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-3 py-2 text-sm text-slate-100 focus:border-violet-400/60 focus:outline-none"
                  >
                    <option value="custom">User-Proposed (Cross-domain)</option>
                    {SEED_DISCIPLINES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="custom-concept-definition"
                  className="block text-xs font-medium text-slate-300"
                >
                  Concise definition <span className="text-amber-300">*</span>
                </label>
                <textarea
                  id="custom-concept-definition"
                  rows={2}
                  value={customDefinition}
                  onChange={(e) => setCustomDefinition(e.target.value)}
                  placeholder="Describe this concept independently so it can stand on its own in future encounters..."
                  className="mt-1 w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-concept-subtopic"
                  className="block text-xs font-medium text-slate-300"
                >
                  Subtopic{" "}
                  <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="custom-concept-subtopic"
                  type="text"
                  value={customSubtopic}
                  onChange={(e) => setCustomSubtopic(e.target.value)}
                  placeholder="e.g., Atmospheric Dynamics"
                  className="mt-1 w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Contextual Role Selection (docs/CONCEPTUAL_MODEL.md) */}
          <div>
            <label
              htmlFor="accretion-role"
              className="block text-xs font-medium text-slate-300"
            >
              Contextual role in this configuration{" "}
              <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <select
              id="accretion-role"
              value={role}
              onChange={(e) => setRole(e.target.value as ConstituentRole | "")}
              className="mt-1.5 w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-violet-400/60 focus:outline-none"
            >
              <option value="">No specific role selected</option>
              {CONSTITUENT_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} — {r.description} (e.g., {r.sailboatExample})
                </option>
              ))}
            </select>
          </div>

          {/* Why is this concept relevant? */}
          <div>
            <label
              htmlFor="accretion-rationale"
              className="block text-xs font-medium text-slate-300"
            >
              Why is this additional concept relevant?
            </label>
            <textarea
              id="accretion-rationale"
              rows={2}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Explain what enabling condition, constraint, connector, or contradiction this concept supplies..."
              className="mt-1.5 w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </p>
          )}

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-400/15 pt-3">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="rounded-xl border border-slate-400/20 px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="accretion-submit"
              disabled={sourceMode === "library" && (!selectedConceptId || !isEligibleAccretionCandidate(selectedConceptId, libraryConcepts, existingIdSet))}
              className="disabled:opacity-40 inline-flex items-center gap-1.5 rounded-xl bg-violet-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-violet-300"
            >
              <Plus className="h-4 w-4" />
              <span>Branch Configuration</span>
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
