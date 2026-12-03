import React from "react";
import {
  BookOpen,
  Compass,
  GitBranch,
  Layers,
  RefreshCw,
  Scale,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { EVALUATION_CLASSIFICATIONS } from "@/modules/evaluations";
import type { DisciplineId } from "@/modules/types";

interface PassportViewProps {
  onFocusDiscipline: (discipline: DisciplineId) => void;
}

export function PassportView({ onFocusDiscipline }: PassportViewProps) {
  const { metrics, state } = useAmalgamator();

  const totalLatestEvaluated = Object.values(
    metrics.latestClassificationBreakdown
  ).reduce((sum, n) => sum + n, 0);

  const counterCards = [
    {
      label: "Lifetime Evaluations",
      value: metrics.lifetimeEvaluationCount,
      detail: "All recorded positions across encounters and revisions",
      icon: Scale,
      accent: "#e5b567",
    },
    {
      label: "Distinct Amalgamations Evaluated",
      value: metrics.distinctAmalgamationsEvaluated,
      detail: `${metrics.distinctConfigurationsEvaluated} unique canonical ${metrics.distinctConfigurationsEvaluated === 1 ? "configuration" : "configurations"} (${metrics.distinctVersionsEvaluated} evaluated ${metrics.distinctVersionsEvaluated === 1 ? "version" : "versions"})`,
      icon: Layers,
      accent: "#38bdf8",
    },
    {
      label: "Pioneer Proposals (Local)",
      value: metrics.pioneerProposalsLocal,
      detail:
        `Explicit first-recorded novel proposals in your local universe · ${metrics.conceptionNotesCount} conception ${metrics.conceptionNotesCount === 1 ? "note" : "notes"}`,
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
                Local Intellectual Passport · {state.universeName}
              </span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-medium text-slate-50 sm:text-3xl">
              Your Inquiry Trajectory
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              This passport derives factual participation counters directly from
              your local event history. It intentionally omits any universal
              reputation score or ranking—depth in a single discipline and
              wandering across ten are equally valuable.
            </p>
          </div>
          <div className="rounded-xl border border-slate-400/16 bg-slate-950/60 px-3.5 py-2.5 text-right">
            <div className="font-mono-meta text-[11px] text-slate-400">
              Universe Identifier
            </div>
            <div className="font-mono-meta mt-0.5 text-xs text-slate-200">
              {state.universeId}
            </div>
            <div className="font-mono-meta mt-1 text-[10px] text-slate-500">
              Schema v{state.schemaVersion} · Seed Bank v{metrics.seedBankVersion}
            </div>
          </div>
        </div>

        {/* Six Derived Counters */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                        className="inline-flex items-center gap-1 rounded-md border border-slate-400/20 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-amber-300/45 hover:text-amber-200"
                      >
                        <Compass className="h-3 w-3" />
                        Focus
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
    </div>
  );
}
