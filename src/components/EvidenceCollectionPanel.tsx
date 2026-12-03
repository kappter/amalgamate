import React, { useState } from "react";
import {
  AlertTriangle,
  BookOpenCheck,
  Clock,
  ExternalLink,
  Flag,
  Globe,
  Lock,
  Plus,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";
import {
  EVIDENCE_REPORT_REASONS,
  validateExternalHttpsUrl,
} from "@/modules/evidence";
import type {
  EvidenceDraftInput,
  EvidencePreviewMetadata,
  EvidenceReportReason,
  EvidenceVerificationStatus,
  ExistenceEvidence,
} from "@/modules/types";
import type {
  SharedEvidenceCollection,
  SharedExistenceEvidence,
} from "@/modules/supabase/types";
import { cn } from "@/lib/utils";
import { EvidenceSubmissionForm } from "./EvidenceSubmissionForm";

interface NormalizedEvidenceItem {
  id: string;
  artifactName: string;
  sourceUrl: string;
  sourceDomain: string;
  thumbnailUrl: string | null;
  explanation: string;
  contributorName: string;
  attributionLabel: string | null;
  previewMetadata: EvidencePreviewMetadata;
  verificationStatus: EvidenceVerificationStatus;
  verificationNote: string | null;
  timestamp: string;
  isServerTimestamp: boolean;
  reportCount: number;
  reportReasons: EvidenceReportReason[];
}

interface EvidenceCollectionPanelProps {
  /** Epistemic independence gate: must be true ONLY after participant has evaluated this canonical configuration */
  unlocked: boolean;
  localEvidence: readonly ExistenceEvidence[];
  sharedEvidence: SharedEvidenceCollection | null;
  sharedUniverseName: string | null;
  onAddEvidence: (draft: EvidenceDraftInput) => Promise<void> | void;
  onReportEvidence: (input: {
    evidenceId: string;
    reason: EvidenceReportReason;
    details?: string;
    isShared: boolean;
  }) => Promise<void> | void;
  onOpenEvaluation?: () => void;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function VerificationBadge({ status }: { status: EvidenceVerificationStatus }) {
  if (status === "independently_verified") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
        <ShieldCheck className="h-3 w-3" />
        Independently verified
      </span>
    );
  }
  if (status === "disputed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
        <AlertTriangle className="h-3 w-3" />
        Disputed source
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
      <ShieldQuestion className="h-3 w-3" />
      User-submitted · Unverified
    </span>
  );
}

function EvidenceItemCard({
  item,
  isShared,
  onReport,
}: {
  item: NormalizedEvidenceItem;
  isShared: boolean;
  onReport: (input: {
    evidenceId: string;
    reason: EvidenceReportReason;
    details?: string;
    isShared: boolean;
  }) => Promise<void> | void;
}) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] =
    useState<EvidenceReportReason>("broken_link");
  const [reportDetails, setReportDetails] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const safeHrefCheck = validateExternalHttpsUrl(
    item.sourceUrl,
    "Supporting source URL"
  );
  const safeThumbCheck = item.thumbnailUrl
    ? validateExternalHttpsUrl(item.thumbnailUrl, "Thumbnail URL")
    : null;

  const handleSubmitReport = async () => {
    setReportError(null);
    setReporting(true);
    try {
      await onReport({
        evidenceId: item.id,
        reason: reportReason,
        details: reportDetails.trim() || undefined,
        isShared,
      });
      setReportOpen(false);
      setReportDetails("");
    } catch (err) {
      setReportError(
        err instanceof Error ? err.message : "Could not submit report."
      );
    } finally {
      setReporting(false);
    }
  };

  return (
    <article
      data-testid={`evidence-card-${item.id}`}
      className="rounded-xl border border-slate-400/16 bg-slate-950/65 p-3 text-xs"
    >
      {/* Header: Artifact name + verification badge */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">
          {item.artifactName}
        </h3>
        <VerificationBadge status={item.verificationStatus} />
      </div>

      {/* External Thumbnail (rendered directly, never cached/stored) + Safe Preview Card */}
      <div className="mt-2.5 flex flex-col gap-2.5 rounded-lg border border-slate-400/14 bg-slate-900/65 p-2.5 sm:flex-row">
        {safeThumbCheck?.ok && !thumbFailed ? (
          <img
            src={safeThumbCheck.normalizedUrl}
            alt={`External thumbnail for ${item.artifactName}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setThumbFailed(true)}
            className="h-20 w-full shrink-0 rounded-md object-cover sm:w-28"
          />
        ) : (
          <div className="flex h-16 w-full shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-400/14 bg-slate-950/80 px-2 text-slate-400 sm:h-20 sm:w-28 sm:flex-col">
            <Globe className="h-4 w-4 text-sky-300/80" />
            <span className="truncate text-[10px] font-medium text-slate-400">
              {item.previewMetadata.sourceKind || "External Link"}
            </span>
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
            <span className="font-mono-meta rounded bg-slate-800/90 px-1.5 py-0.5 text-sky-200">
              {item.previewMetadata.sourceKind || "Web Source"}
            </span>
            <span className="truncate">{item.sourceDomain}</span>
          </div>

          {item.previewMetadata.pageTitle && (
            <div className="truncate font-medium text-slate-200">
              {item.previewMetadata.pageTitle}
            </div>
          )}

          {item.previewMetadata.description ? (
            <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-400">
              {item.previewMetadata.description}
            </p>
          ) : (
            item.previewMetadata.pathSummary && (
              <p className="truncate text-[11px] text-slate-500">
                {item.previewMetadata.pathSummary}
              </p>
            )
          )}

          {safeHrefCheck.ok ? (
            <a
              href={safeHrefCheck.normalizedUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-medium text-sky-300 hover:text-sky-200 hover:underline"
            >
              <span>Open supporting source</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <span className="text-[11px] text-rose-300">
              Source URL blocked by safety filter
            </span>
          )}
        </div>
      </div>

      {/* Explanation connecting the evidence to the amalgamation */}
      <p className="mt-2.5 leading-relaxed text-slate-300">
        {item.explanation}
      </p>

      {item.verificationNote && (
        <p className="mt-2 rounded-lg border border-emerald-400/20 bg-emerald-500/8 px-2.5 py-1.5 text-[11px] text-emerald-200">
          Review note: {item.verificationNote}
        </p>
      )}

      {/* Attribution, Server Timestamp & Report Controls */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/12 pt-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            Submitted by{" "}
            <strong className="font-medium text-slate-200">
              {item.contributorName}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 font-mono-meta text-[10px] text-slate-500">
            <Clock className="h-3 w-3" />
            {formatTimestamp(item.timestamp)}
            {item.isServerTimestamp ? " (server)" : " (local)"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {item.reportCount > 0 && (
            <span
              title={`Reported reasons: ${item.reportReasons.join(", ")}`}
              className="inline-flex items-center gap-1 rounded-full border border-rose-400/35 bg-rose-500/12 px-2 py-0.5 text-[10px] font-medium text-rose-200"
            >
              <Flag className="h-2.5 w-2.5" />
              {item.reportCount} {item.reportCount === 1 ? "report" : "reports"}
            </span>
          )}
          <button
            type="button"
            onClick={() => setReportOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 transition-colors hover:bg-slate-800 hover:text-rose-200"
          >
            <Flag className="h-3 w-3" />
            <span>Report</span>
          </button>
        </div>
      </div>

      {/* Inline Report Form */}
      {reportOpen && (
        <div className="mt-2.5 space-y-2 rounded-lg border border-rose-400/25 bg-rose-500/8 p-2.5">
          <div className="text-[11px] font-semibold text-rose-200">
            Report broken, irrelevant, or misleading source
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {EVIDENCE_REPORT_REASONS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setReportReason(r.id)}
                className={cn(
                  "rounded-md border px-2 py-1 text-left text-[11px] transition-colors",
                  reportReason === r.id
                    ? "border-rose-300/60 bg-rose-500/20 text-rose-100"
                    : "border-slate-400/15 bg-slate-950/60 text-slate-300 hover:border-slate-300/30"
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            maxLength={1000}
            placeholder="Optional context (e.g., 404 dead link, unrelated topic)..."
            className="w-full rounded-md border border-slate-400/20 bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-rose-400/50 focus:outline-none"
          />
          {reportError && (
            <p className="text-[11px] text-rose-300">{reportError}</p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="rounded-md px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={reporting}
              onClick={handleSubmitReport}
              className="rounded-md border border-rose-400/45 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30 disabled:opacity-50"
            >
              {reporting ? "Submitting..." : "Submit report"}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function mapSharedToItem(ev: SharedExistenceEvidence): NormalizedEvidenceItem {
  return {
    id: ev.id,
    artifactName: ev.artifactName,
    sourceUrl: ev.sourceUrl,
    sourceDomain: ev.sourceDomain,
    thumbnailUrl: ev.thumbnailUrl,
    explanation: ev.explanation,
    contributorName: ev.contributorDisplayName,
    attributionLabel: ev.attributionLabel,
    previewMetadata: ev.previewMetadata,
    verificationStatus: ev.verificationStatus,
    verificationNote: ev.verificationNote,
    timestamp: ev.serverRecordedAt,
    isServerTimestamp: true,
    reportCount: ev.reportCount,
    reportReasons: ev.reportReasons,
  };
}

function mapLocalToItem(ev: ExistenceEvidence): NormalizedEvidenceItem {
  return {
    id: ev.id,
    artifactName: ev.artifactName,
    sourceUrl: ev.sourceUrl,
    sourceDomain: ev.sourceDomain,
    thumbnailUrl: ev.thumbnailUrl ?? null,
    explanation: ev.explanation,
    contributorName: ev.contributorLabel,
    attributionLabel: ev.attributionLabel ?? null,
    previewMetadata: ev.previewMetadata,
    verificationStatus: ev.verificationStatus,
    verificationNote: ev.verificationNote ?? null,
    timestamp: ev.createdAt,
    isServerTimestamp: false,
    reportCount: ev.reports.length,
    reportReasons: ev.reports.map((r) => r.reason),
  };
}

export function EvidenceCollectionPanel({
  unlocked,
  localEvidence,
  sharedEvidence,
  sharedUniverseName,
  onAddEvidence,
  onReportEvidence,
  onOpenEvaluation,
}: EvidenceCollectionPanelProps) {
  const [showAddForm, setShowAddForm] = useState(false);

  const isSharedMode = Boolean(sharedUniverseName && sharedEvidence);
  const effectivelyUnlocked = isSharedMode
    ? Boolean(sharedEvidence?.unlocked)
    : unlocked;

  const items: NormalizedEvidenceItem[] = effectivelyUnlocked
    ? isSharedMode
      ? (sharedEvidence?.evidence ?? []).map(mapSharedToItem)
      : localEvidence.map(mapLocalToItem)
    : [];

  return (
    <section
      aria-label="Evidence of Existence"
      data-testid="evidence-collection-panel"
      className="celestial-panel rounded-2xl p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpenCheck className="h-4 w-4 text-sky-300" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Evidence of Existence
          </h2>
          {effectivelyUnlocked && (
            <span className="font-mono-meta rounded-full bg-slate-800/90 px-2 py-0.5 text-[10px] text-slate-300">
              {items.length}
            </span>
          )}
        </div>

        {effectivelyUnlocked && (
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-400/12 px-2.5 py-1 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-400/20"
          >
            <Plus className="h-3 w-3" />
            <span>{showAddForm ? "Hide form" : "Add evidence"}</span>
          </button>
        )}
      </div>

      {/* Epistemic Independence Gate: Strictly sealed prior to independent evaluation */}
      {!effectivelyUnlocked ? (
        <div
          data-testid="evidence-sealed-notice"
          className="mt-3 rounded-xl border border-amber-300/22 bg-amber-300/6 p-3.5 text-xs"
        >
          <div className="flex items-center gap-2 font-semibold text-amber-200">
            <Lock className="h-3.5 w-3.5 text-amber-300" />
            <span>Collective evidence sealed until independent evaluation</span>
          </div>
          <p className="mt-1.5 leading-relaxed text-slate-300">
            To preserve epistemic independence, any supporting URLs or artifacts
            submitted for this configuration remain hidden until you record your
            own evaluation.
          </p>
          {onOpenEvaluation && (
            <button
              type="button"
              onClick={onOpenEvaluation}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/12 px-3 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-300/20"
            >
              Open Independent Evaluation
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {/* Epistemic Distinction Disclaimer */}
          <p className="rounded-lg border border-slate-400/14 bg-slate-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
            <strong className="text-slate-200">Epistemic notice:</strong>{" "}
            User-submitted evidence is explicitly distinguished from
            independently verified evidence. A submitted URL does not
            automatically establish the validity of an evaluation.
          </p>

          {/* Optional Add Evidence Form (allows multiple submissions per amalgamation) */}
          {showAddForm && (
            <EvidenceSubmissionForm
              compact
              submitLabel="Submit supporting evidence"
              onCancel={() => setShowAddForm(false)}
              onAddDraft={async (draft) => {
                await onAddEvidence(draft);
                setShowAddForm(false);
              }}
            />
          )}

          {/* Evidence Submission History List */}
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-400/18 bg-slate-950/40 p-4 text-center text-xs text-slate-400">
              No supporting evidence has been submitted for this configuration
              yet. If you know of an existing artifact or abstract concept that
              establishes this relationship, click{" "}
              <strong className="text-slate-200">Add evidence</strong> above.
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => (
                <EvidenceItemCard
                  key={item.id}
                  item={item}
                  isShared={isSharedMode}
                  onReport={onReportEvidence}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
