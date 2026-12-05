import React from "react";
import {
  Award,
  BookOpen,
  Compass,
  FolderTree,
  GitBranch,
  Globe2,
  Layers,
  Orbit,
  Plus,
  RefreshCw,
  RotateCw,
  Scale,
  Sparkles,
  Telescope,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import { evaluateParticipationBadges } from "@/modules/badges";
import { EVALUATION_CLASSIFICATIONS } from "@/modules/evaluations";
import type { DisciplineId } from "@/modules/types";

interface PassportViewProps {
  onFocusDiscipline: (discipline: DisciplineId) => void;
  onTargetBranchAndExplore?: (
    side: "left" | "right" | "both",
    targetKey: string,
    branchLabel: string
  ) => void;
}

function renderBadgeEmblem(
  emblem: "spark" | "compass" | "orbit" | "telescope" | "constellation",
  className: string
) {
  switch (emblem) {
    case "spark":
      return <Sparkles className={className} />;
    case "compass":
      return <Compass className={className} />;
    case "orbit":
      return <Orbit className={className} />;
    case "telescope":
      return <Telescope className={className} />;
    case "constellation":
      return <Award className={className} />;
  }
}

export function PassportView({
  onFocusDiscipline,
  onTargetBranchAndExplore,
}: PassportViewProps) {
  const {
    metrics,
    badgeProgress,
    state,
    branchCoverageSummaries,
    canImportConceptBanks,
    saveBranchBadgeConfig,
    targetOrbWithBranch,
  } = useAmalgamator();
  const { activeUniverse, universePassport } = useAuthUniverse();
  const [badgeFormBranch, setBadgeFormBranch] = React.useState<{
    bankImportId: string;
    branchNodeKey: string;
    branchName: string;
  } | null>(null);
  const [badgeNameDraft, setBadgeNameDraft] = React.useState("");
  const [badgeMinCountDraft, setBadgeMinCountDraft] = React.useState("3");
  const [badgeDescDraft, setBadgeDescDraft] = React.useState("");
  const [savingBadge, setSavingBadge] = React.useState(false);

  const handleSaveBranchBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!badgeFormBranch || !badgeNameDraft.trim()) return;
    setSavingBadge(true);
    try {
      const minCount = Math.max(1, parseInt(badgeMinCountDraft, 10) || 1);
      await saveBranchBadgeConfig({
        bankImportId: badgeFormBranch.bankImportId,
        branchNodeKey: badgeFormBranch.branchNodeKey,
        badgeSlug: badgeNameDraft.trim(),
        badgeName: badgeNameDraft.trim(),
        badgeDescription:
          badgeDescDraft.trim() ||
          `Explore ${minCount} distinct concepts in ${badgeFormBranch.branchName}.`,
        minDistinctConcepts: minCount,
      });
      toast.success(
        `Configured branch exploration badge "${badgeNameDraft.trim()}" for ${badgeFormBranch.branchName}.`
      );
      setBadgeFormBranch(null);
      setBadgeNameDraft("");
      setBadgeDescDraft("");
      setBadgeMinCountDraft("3");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save branch badge."
      );
    } finally {
      setSavingBadge(false);
    }
  };

  const totalLatestEvaluated = Object.values(
    metrics.latestClassificationBreakdown
  ).reduce((sum, n) => sum + n, 0);

  const sharedBadgeProgress = React.useMemo(() => {
    if (!universePassport) return null;
    const timestamps: Record<string, string> = {};
    for (const b of universePassport.earnedBadges) {
      timestamps[b.badgeId] = b.awardedAt;
    }
    return evaluateParticipationBadges(
      universePassport.distinctConfigurationsEvaluated,
      { awardedTimestampsByBadgeId: timestamps }
    );
  }, [universePassport]);

  const activeBadgeProgress =
    activeUniverse && sharedBadgeProgress ? sharedBadgeProgress : badgeProgress;
  const isShowingSharedBadges = Boolean(activeUniverse && sharedBadgeProgress);

  const counterCards = [
    {
      label: "Total Encounters",
      value: metrics.totalEncounters,
      detail: `${metrics.uniqueConfigurationsEncountered} unique canonical ${metrics.uniqueConfigurationsEncountered === 1 ? "configuration" : "configurations"} encountered`,
      icon: Compass,
      accent: "#60a5fa",
    },
    {
      label: "Revisits",
      value: metrics.revisitCount,
      detail:
        metrics.revisitedConfigurationsCount > 0
          ? `Returned across ${metrics.revisitedConfigurationsCount} distinct ${metrics.revisitedConfigurationsCount === 1 ? "configuration" : "configurations"} (order-independent)`
          : "Returning to an already-encountered pair is tracked separately from evaluations",
      icon: RotateCw,
      accent: "#38bdf8",
    },
    {
      label: "Distinct Configurations Evaluated",
      value: metrics.distinctConfigurationsEvaluated,
      detail: `${metrics.lifetimeEvaluationCount} raw ${metrics.lifetimeEvaluationCount === 1 ? "evaluation" : "evaluations"} across ${metrics.distinctVersionsEvaluated} evaluated ${metrics.distinctVersionsEvaluated === 1 ? "version" : "versions"}`,
      icon: Layers,
      accent: "#e5b567",
    },
    {
      label: "Pioneer Proposals (Local)",
      value: metrics.pioneerProposalsLocal,
      detail: `Explicit first-recorded novel proposals in your local universe · ${metrics.conceptionNotesCount} conception ${metrics.conceptionNotesCount === 1 ? "note" : "notes"}`,
      icon: Sparkles,
      accent: "#fbbf24",
    },
    {
      label: "Position Changes",
      value: metrics.positionChanges,
      detail: `${metrics.reasonedPositionChanges} accompanied by written rationale`,
      icon: RefreshCw,
      accent: "#2dd4bf",
    },
    {
      label: "Accretion Contributions",
      value: metrics.accretionContributions,
      detail: `${metrics.customConceptsProposed} user-proposed ${metrics.customConceptsProposed === 1 ? "concept" : "concepts"} introduced`,
      icon: GitBranch,
      accent: "#a78bfa",
    },
    {
      label: "Concepts Investigated",
      value: `${metrics.seedConceptsInvestigatedCount} / ${metrics.totalSeedConceptsCount}`,
      detail: `${metrics.seedDisciplinesInvestigatedCount} of ${metrics.totalSeedDisciplinesCount} seed disciplines (bank v${metrics.seedBankVersion})${metrics.conceptsInvestigatedCount > metrics.seedConceptsInvestigatedCount ? ` · +${metrics.conceptsInvestigatedCount - metrics.seedConceptsInvestigatedCount} custom` : ""}`,
      icon: BookOpen,
      accent: "#34d399",
    },
    {
      label: "Lifetime Evaluations (Raw)",
      value: metrics.lifetimeEvaluationCount,
      detail: `${metrics.distinctAmalgamationsEvaluated} distinct encounter ${metrics.distinctAmalgamationsEvaluated === 1 ? "lineage" : "lineages"} evaluated`,
      icon: Scale,
      accent: "#f472b6",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Passport Philosophy Header */}
      <section className="celestial-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-amber-300" />
              <span className="font-mono-meta text-xs font-semibold tracking-wider text-amber-200 uppercase">
                Intellectual Passport ·{" "}
                {activeUniverse ? activeUniverse.name : state.universeName}
              </span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-medium text-slate-50 sm:text-3xl">
              Your Inquiry Trajectory
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              This passport derives factual participation counters and milestone
              badges directly from genuine activity. It intentionally omits any
              universal reputation score, majority-agreement reward, or
              intelligence ranking—skepticism, revisiting, and lateral leaps are
              equally valuable.
            </p>
          </div>
          <div className="rounded-xl border border-slate-400/16 bg-slate-950/60 px-3.5 py-2.5 text-right">
            <div className="font-mono-meta text-[11px] text-slate-400">
              Universe Identifier
            </div>
            <div className="font-mono-meta mt-0.5 text-xs text-slate-200">
              {activeUniverse ? activeUniverse.id : state.universeId}
            </div>
            <div className="font-mono-meta mt-1 text-[10px] text-slate-500">
              Schema v{state.schemaVersion} · Seed Bank v{metrics.seedBankVersion}
            </div>
          </div>
        </div>

        {/* Shared Universe Server-Derived Summary (when authenticated in a shared universe) */}
        {activeUniverse && universePassport && (
          <div className="mt-5 rounded-xl border border-sky-400/30 bg-sky-500/[0.08] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
                <Globe2 className="h-4 w-4 text-sky-300" />
                <span>Shared Universe Ledger: {activeUniverse.name}</span>
              </div>
              <span className="font-mono-meta text-[11px] text-sky-200/80">
                Server-derived · RLS isolated
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-slate-950/60 px-3 py-2 border border-slate-800">
                <div className="text-slate-400 text-[11px]">Shared Encounters</div>
                <div className="font-mono-meta text-lg font-semibold text-slate-100">
                  {universePassport.totalEncounters}
                </div>
                <div className="text-[10px] text-slate-500">
                  {universePassport.uniqueConfigurationsEncountered} unique
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/60 px-3 py-2 border border-slate-800">
                <div className="text-slate-400 text-[11px]">Shared Revisits</div>
                <div className="font-mono-meta text-lg font-semibold text-sky-200">
                  {universePassport.revisitCount}
                </div>
                <div className="text-[10px] text-slate-500">
                  canonical returns
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/60 px-3 py-2 border border-slate-800">
                <div className="text-slate-400 text-[11px]">Distinct Evaluated</div>
                <div className="font-mono-meta text-lg font-semibold text-amber-200">
                  {universePassport.distinctConfigurationsEvaluated}
                </div>
                <div className="text-[10px] text-slate-500">
                  {universePassport.lifetimeEvaluations} raw judgments
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/60 px-3 py-2 border border-slate-800">
                <div className="text-slate-400 text-[11px]">Verified Pioneers</div>
                <div className="font-mono-meta text-lg font-semibold text-emerald-200">
                  {universePassport.verifiedPioneerCount}
                </div>
                <div className="text-[10px] text-slate-500">
                  {universePassport.positionChanges} revisions ·{" "}
                  {universePassport.accretionContributions} accretions
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Participation Badges Progression (E03) */}
        <div
          data-testid="participation-badges-section"
          className="mt-6 rounded-2xl border border-amber-400/20 bg-slate-950/65 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-300" />
                <h2 className="font-display text-lg font-medium text-slate-50">
                  Participation Badges
                </h2>
                <span className="font-mono-meta rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300">
                  {isShowingSharedBadges ? "Shared Universe" : "Local Universe"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Earned strictly from distinct conceptual configurations
                evaluated independently. Repeated votes on the same pair never
                inflate progress, and badges never measure intelligence, mastery,
                or agreement with others.
              </p>
            </div>
            <div className="text-right">
              <div className="font-mono-meta text-sm font-semibold text-amber-200">
                {activeBadgeProgress.earnedBadges.length} /{" "}
                {activeBadgeProgress.badges.length} earned
              </div>
              <div className="font-mono-meta text-[11px] text-slate-400">
                {activeBadgeProgress.qualifyingDistinctConfigurations} distinct{" "}
                {activeBadgeProgress.qualifyingDistinctConfigurations === 1
                  ? "configuration"
                  : "configurations"}
              </div>
            </div>
          </div>

          {/* Inviting Opening-Ten Arc Progress Banner */}
          {activeBadgeProgress.nextBadge && (
            <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.05] px-3.5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-100 font-medium">
                  {activeBadgeProgress.isOpeningTenArc
                    ? `Opening Constellation: ${activeBadgeProgress.qualifyingDistinctConfigurations} / ${activeBadgeProgress.nextBadge.definition.threshold} toward ${activeBadgeProgress.nextBadge.definition.name}`
                    : `Next Milestone: ${activeBadgeProgress.nextBadge.definition.name} (${activeBadgeProgress.qualifyingDistinctConfigurations.toLocaleString()} / ${activeBadgeProgress.nextBadge.definition.threshold.toLocaleString()})`}
                </span>
                <span className="font-mono-meta text-[11px] text-amber-200/80">
                  {activeBadgeProgress.nextBadge.remaining.toLocaleString()}{" "}
                  {activeBadgeProgress.nextBadge.remaining === 1
                    ? "distinct configuration"
                    : "distinct configurations"}{" "}
                  remaining
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.max(
                      activeBadgeProgress.qualifyingDistinctConfigurations > 0
                        ? 4
                        : 0,
                      Math.round(
                        activeBadgeProgress.nextBadge.progressRatio * 100
                      )
                    )}%`,
                    backgroundColor:
                      activeBadgeProgress.nextBadge.definition.accentHex,
                  }}
                />
              </div>
            </div>
          )}

          {/* Five Configurable Milestone Badges */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {activeBadgeProgress.badges.map((entry) => {
              const { definition, earned, progressRatio, awardedAt } = entry;
              const pct = Math.round(progressRatio * 100);
              return (
                <div
                  key={definition.id}
                  data-testid={`badge-${definition.id}`}
                  data-earned={earned ? "true" : "false"}
                  className={`rounded-xl border p-3.5 transition-all ${
                    earned
                      ? "border-amber-300/40 bg-slate-900/90 shadow-[0_0_24px_-10px_rgba(229,181,103,0.45)]"
                      : "border-slate-800/90 bg-slate-950/60 opacity-80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border"
                      style={{
                        borderColor: earned
                          ? `${definition.accentHex}70`
                          : "rgba(148,163,184,0.2)",
                        backgroundColor: earned
                          ? `${definition.accentHex}1c`
                          : "rgba(15,23,42,0.7)",
                        color: earned ? definition.accentHex : "#64748b",
                      }}
                    >
                      {renderBadgeEmblem(definition.emblem, "h-4 w-4")}
                    </span>
                    <span
                      className={`font-mono-meta rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        earned
                          ? "bg-emerald-400/15 text-emerald-200 border border-emerald-400/30"
                          : "bg-slate-900 text-slate-400 border border-slate-800"
                      }`}
                    >
                      {earned ? "Earned" : `${definition.threshold.toLocaleString()}`}
                    </span>
                  </div>
                  <div className="mt-2.5 text-sm font-semibold text-slate-100">
                    {definition.name}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                    {definition.tagline}
                  </p>
                  <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: earned
                          ? definition.accentHex
                          : "#475569",
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono-meta text-[10px] text-slate-500">
                    <span>
                      {Math.min(
                        activeBadgeProgress.qualifyingDistinctConfigurations,
                        definition.threshold
                      ).toLocaleString()}{" "}
                      / {definition.threshold.toLocaleString()}
                    </span>
                    {awardedAt && (
                      <span>
                        {new Date(awardedAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Distinct Derived Counters (E05 clearly separates Encounters, Revisits, Evaluations, Revisions, Pioneers, Accretions) */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {counterCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-xl border border-slate-400/14 bg-slate-950/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400">
                    {card.label}
                  </span>
                  <Icon
                    className="h-4 w-4 shrink-0"
                    style={{ color: card.accent }}
                  />
                </div>
                <div className="font-mono-meta mt-2 text-2xl font-semibold text-slate-50">
                  {card.value}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {card.detail}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Discipline Coverage & Evaluation Balance */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Per-Discipline Coverage against Versioned Bank Denominator */}
        <section className="celestial-panel rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-medium text-slate-50">
                Disciplinary Exploration Coverage
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Exposure is not mastery—these counts track concepts you have
                inspected against Seed Bank v{metrics.seedBankVersion}.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {metrics.disciplineCoverage.map((row) => {
              const pct = Math.round(row.coverageRatio * 100);
              return (
                <div
                  key={row.discipline}
                  className="rounded-xl border border-slate-400/12 bg-slate-950/55 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: row.accentHex }}
                      />
                      <span className="text-sm font-medium text-slate-100">
                        {row.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono-meta text-xs text-slate-300">
                        {row.investigatedCount} / {row.totalSeedCount} ({pct}%)
                      </span>
                      <button
                        type="button"
                        onClick={() => onFocusDiscipline(row.discipline)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-400/20 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-amber-300/45 hover:text-amber-200 cursor-pointer"
                      >
                        <Compass className="h-3 w-3" />
                        Target
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: row.accentHex,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Classification Distribution */}
        <section className="celestial-panel rounded-2xl p-5 lg:col-span-5">
          <h2 className="font-display text-xl font-medium text-slate-50">
            Judgment Profile (Latest per Configuration)
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            Tracks the balance of your current conclusions across distinct
            evaluated configurations. Healthy inquiry naturally includes
            rejections, established links, and open uncertainty.
          </p>

          <div className="mt-4 space-y-3">
            {EVALUATION_CLASSIFICATIONS.map((item) => {
              const count = metrics.latestClassificationBreakdown[item.id];
              const pct =
                totalLatestEvaluated > 0
                  ? Math.round((count / totalLatestEvaluated) * 100)
                  : 0;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-400/12 bg-slate-950/55 p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200">
                      {item.label}
                    </span>
                    <span className="font-mono-meta text-slate-300">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: item.accentHex,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 rounded-xl border border-amber-300/20 bg-amber-300/6 p-3.5 text-xs leading-relaxed text-slate-300">
            <strong className="text-amber-200">Why no score?</strong> Per{" "}
            <span className="font-mono-meta text-slate-200">
              docs/REPUTATION.md
            </span>
            , collapsing curiosity, careful skepticism, and lateral leaps into a
            single leaderboard number encourages gaming rather than honest
            inquiry.
          </div>
        </section>
      </div>

      {/* Milestone 1.3: Imported Concept-Bank & Hierarchical Branch Exposure */}
      <section
        data-testid="passport-branch-coverage"
        className="celestial-panel rounded-2xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-emerald-300" />
              <span className="font-mono-meta text-xs font-semibold tracking-wider text-emerald-200 uppercase">
                Seed Engine · Versioned Branch Exposure
              </span>
            </div>
            <h2 className="font-display mt-1 text-xl font-medium text-slate-50">
              Imported Concept Bank &amp; Branch Coverage
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Tracks distinct concept exposure within each imported concept bank
              and hierarchical branch against versioned concept counts.{" "}
              <strong className="text-slate-200">
                Exposure is explicitly not mastery
              </strong>
              —encountering or inspecting a concept records exploration breadth,
              never expertise or correctness.
            </p>
          </div>
        </div>

        {branchCoverageSummaries.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-5 text-xs text-slate-400">
            No imported hierarchical concept banks are active in this universe
            yet. Import any CSV hierarchy (including{" "}
            <strong>The Roget Garden</strong>) from the Concept Bank tab to track
            versioned branch exposure and configurable branch exploration badges.
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            {branchCoverageSummaries.map((bank) => {
              const bankPct = Math.round(bank.coverageRatio * 100);
              return (
                <div
                  key={bank.bankImportId}
                  data-testid={`passport-bank-${bank.bankSlug}`}
                  className="rounded-xl border border-slate-700/75 bg-slate-950/65 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg font-medium text-slate-100">
                          {bank.bankName}
                        </h3>
                        <span className="font-mono-meta rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-200">
                          {bank.versionLabel}
                        </span>
                      </div>
                      <div className="font-mono-meta text-[11px] text-slate-400 mt-0.5">
                        {bank.exposedDistinctConcepts} / {bank.versionedTotalConcepts}{" "}
                        distinct concepts exposed ({bankPct}%)
                      </div>
                    </div>
                    <div className="w-36">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-all"
                          style={{ width: `${bankPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {bank.branches.slice(0, 40).map((branch) => {
                      const pct = Math.round(branch.coverageRatio * 100);
                      const targetKey = `${bank.bankImportId}::${branch.branchNodeKey}`;
                      return (
                        <div
                          key={`${bank.bankImportId}:${branch.branchNodeKey}`}
                          data-testid={`passport-branch-${branch.branchNodeKey}`}
                          className="rounded-xl border border-slate-800 bg-slate-900/55 p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">
                                {branch.branchName}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {branch.pathLabel}
                              </div>
                            </div>
                            <span className="font-mono-meta text-[11px] text-slate-300 shrink-0">
                              {branch.exposedDistinctConcepts} /{" "}
                              {branch.versionedTotalConcepts} ({pct}%)
                            </span>
                          </div>

                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-amber-300 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          {/* Configurable Branch-Specific Exploration Badges */}
                          {branch.badges.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {branch.badges.map((b) => (
                                <span
                                  key={b.config.id}
                                  data-testid={`branch-badge-${b.config.badgeSlug}`}
                                  data-earned={b.earned ? "true" : "false"}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                    b.earned
                                      ? "border-amber-300/50 bg-amber-300/18 text-amber-100"
                                      : "border-slate-700 bg-slate-950/70 text-slate-400"
                                  }`}
                                  title={`${b.config.badgeDescription} (Exposure milestone: ${b.exposedCount}/${b.config.minDistinctConcepts} distinct concepts — not mastery)`}
                                >
                                  <Award className="h-3 w-3" />
                                  <span>{b.config.badgeName}</span>
                                  <span className="font-mono-meta">
                                    {b.earned
                                      ? "Earned"
                                      : `${b.exposedCount}/${b.config.minDistinctConcepts}`}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                const label = `${bank.bankName}: ${branch.branchName}`;
                                if (onTargetBranchAndExplore) {
                                  onTargetBranchAndExplore(
                                    branch.versionedTotalConcepts >= 2
                                      ? "both"
                                      : "left",
                                    targetKey,
                                    label
                                  );
                                } else {
                                  targetOrbWithBranch("left", targetKey, label);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-300 hover:border-amber-300/45 hover:text-amber-200 cursor-pointer"
                            >
                              <Compass className="h-3 w-3" />
                              Explore Branch
                            </button>

                            {canImportConceptBanks && (
                              <button
                                type="button"
                                onClick={() =>
                                  setBadgeFormBranch({
                                    bankImportId: bank.bankImportId,
                                    branchNodeKey: branch.branchNodeKey,
                                    branchName: branch.branchName,
                                  })
                                }
                                data-testid={`configure-badge-${branch.branchNodeKey}`}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 px-2 py-0.5 text-[10px] text-slate-400 hover:border-emerald-400/40 hover:text-emerald-200 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                Add Branch Badge
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {bank.branches.length > 40 && (
                    <div className="text-[11px] text-slate-500">
                      Showing top 40 hierarchical branches of {bank.branches.length}{" "}
                      total in {bank.bankName} ({bank.versionLabel}).
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Inline Configurable Branch Exploration Badge Form */}
        {badgeFormBranch && (
          <form
            onSubmit={handleSaveBranchBadge}
            data-testid="branch-badge-form"
            className="mt-4 rounded-xl border border-amber-300/35 bg-amber-300/[0.06] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-amber-100">
                Configure Exploration Badge for &ldquo;{badgeFormBranch.branchName}
                &rdquo;
              </div>
              <button
                type="button"
                onClick={() => setBadgeFormBranch(null)}
                className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Badge Name *</span>
                <input
                  type="text"
                  required
                  value={badgeNameDraft}
                  onChange={(e) => setBadgeNameDraft(e.target.value)}
                  placeholder="e.g., Space Wanderer"
                  data-testid="branch-badge-name-input"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-300/60 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">
                  Distinct Concepts Threshold *
                </span>
                <input
                  type="number"
                  min={1}
                  required
                  value={badgeMinCountDraft}
                  onChange={(e) => setBadgeMinCountDraft(e.target.value)}
                  data-testid="branch-badge-threshold-input"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-300/60 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Description</span>
                <input
                  type="text"
                  value={badgeDescDraft}
                  onChange={(e) => setBadgeDescDraft(e.target.value)}
                  placeholder="Exploration milestone (not mastery)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-300/60 focus:outline-none"
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingBadge}
                data-testid="branch-badge-save-button"
                className="rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-45 cursor-pointer"
              >
                {savingBadge ? "Saving..." : "Save Branch Badge"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
