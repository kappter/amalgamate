import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  EyeOff,
  Flag,
  Lock,
  MessageSquare,
  RotateCcw,
  Shield,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import { ALL_DISCIPLINES } from "@/modules/concept-banks";
import {
  buildLocalConfigDeepLink,
  buildSharedAmalgamationDeepLink,
} from "@/modules/deeplinks";
import type {
  ContentReportReason,
  ModerationTargetType,
} from "@/modules/supabase/types";
import type { AmalgamationVersion } from "@/modules/types";
import { cn } from "@/lib/utils";

interface BuzzBirthPanelProps {
  version: AmalgamationVersion;
  localProposedName: { name: string; rationale: string; updatedAt: string } | null;
  onSaveLocalProposedName: (name: string, rationale: string) => void;
  onClearLocalProposedName: () => void;
}

const REPORT_REASONS: Array<{ id: ContentReportReason; label: string }> = [
  { id: "spam", label: "Spam / promotional noise" },
  { id: "harassment", label: "Harassment or personal attack" },
  { id: "vulgarity_abuse", label: "Abusive vulgarity (distinct from academic terms)" },
  { id: "off_topic_disruption", label: "Off-topic disruption" },
  { id: "other", label: "Other stewardship concern" },
];

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function BuzzBirthPanel({
  version,
  localProposedName,
  onSaveLocalProposedName,
  onClearLocalProposedName,
}: BuzzBirthPanelProps) {
  const {
    user,
    activeUniverse,
    activeSharedPointer,
    sharedBuzzDetail,
    moderationAuditLog,
    proposeNameInUniverse,
    withdrawNameInUniverse,
    postCommentInUniverse,
    approveBirthInUniverse,
    reportContentInUniverse,
    moderateContentInUniverse,
    refreshModerationAuditLog,
  } = useAuthUniverse();

  const [nameInput, setNameInput] = useState("");
  const [nameRationale, setNameRationale] = useState("");
  const [submittingName, setSubmittingName] = useState(false);

  const [commentInput, setCommentInput] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);

  const [birthOpen, setBirthOpen] = useState(false);
  const [birthNameId, setBirthNameId] = useState("");
  const [birthDefinition, setBirthDefinition] = useState("");
  const [birthDiscipline, setBirthDiscipline] = useState("custom");
  const [birthNote, setBirthNote] = useState("");
  const [submittingBirth, setSubmittingBirth] = useState(false);

  const [reportTarget, setReportTarget] = useState<{
    targetType: ModerationTargetType;
    targetId: string;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState<ContentReportReason>("spam");
  const [reportDetails, setReportDetails] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const [auditOpen, setAuditOpen] = useState(false);

  const isShared = Boolean(activeUniverse && activeSharedPointer);
  const isSteward =
    Boolean(sharedBuzzDetail?.canModerate) ||
    activeUniverse?.role === "owner" ||
    activeUniverse?.role === "administrator";
  const callerHasEvaluated = Boolean(sharedBuzzDetail?.unlocked);

  const displayedProposedNames = useMemo(() => {
    if (!sharedBuzzDetail) return [];
    return sharedBuzzDetail.unlocked
      ? sharedBuzzDetail.proposedNames
      : sharedBuzzDetail.myProposedNames;
  }, [sharedBuzzDetail]);

  const eligibleBirthNames = useMemo(
    () =>
      (sharedBuzzDetail?.proposedNames ?? []).filter(
        (n) =>
          (n.status === "proposed" || n.status === "accepted") &&
          n.moderationStatus === "visible"
      ),
    [sharedBuzzDetail?.proposedNames]
  );

  const handleCopyDeepLink = async () => {
    try {
      const baseHref = `${window.location.origin}${import.meta.env.BASE_URL || "/"}`;
      const url =
        activeUniverse && activeSharedPointer
          ? buildSharedAmalgamationDeepLink(
              baseHref,
              activeUniverse.id,
              activeSharedPointer.amalgamationId
            )
          : buildLocalConfigDeepLink(baseHref, version.canonicalConceptKey);
      await navigator.clipboard.writeText(url);
      toast.success(
        activeUniverse
          ? "Copied persistent universe amalgamation link."
          : "Copied shareable configuration link."
      );
    } catch {
      toast.error("Could not access clipboard in this browser.");
    }
  };

  const handleProposeName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed.length < 2) {
      toast.error("Enter a proposed name (at least 2 characters).");
      return;
    }

    if (!isShared || !activeSharedPointer) {
      onSaveLocalProposedName(trimmed, nameRationale.trim());
      setNameInput("");
      setNameRationale("");
      toast.success(
        `"${trimmed}" set as your proposed name. It appears subtly on the live canvas.`
      );
      return;
    }

    setSubmittingName(true);
    try {
      await proposeNameInUniverse({
        amalgamationId: activeSharedPointer.amalgamationId,
        proposedName: trimmed,
        rationale: nameRationale.trim() || undefined,
      });
      setNameInput("");
      setNameRationale("");
      toast.success(`Proposed name "${trimmed}" recorded.`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not record proposed name."
      );
    } finally {
      setSubmittingName(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSharedPointer) return;
    const trimmed = commentInput.trim();
    if (trimmed.length < 2) {
      toast.error("Enter a concise observation (at least 2 characters).");
      return;
    }
    setSubmittingComment(true);
    try {
      await postCommentInUniverse({
        amalgamationId: activeSharedPointer.amalgamationId,
        amalgamationVersionId: activeSharedPointer.versionId,
        body: trimmed,
      });
      setCommentInput("");
      toast.success("Comment appended to intellectual dialogue.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not post comment."
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleApproveBirth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSharedPointer) return;
    const selectedNameId = birthNameId || eligibleBirthNames[0]?.id;
    if (!selectedNameId) {
      toast.error("Select an accepted name before approving conceptual birth.");
      return;
    }
    if (birthDefinition.trim().length < 8) {
      toast.error(
        "Provide a clear definition (at least 8 characters) for the newly born concept."
      );
      return;
    }
    setSubmittingBirth(true);
    try {
      const res = await approveBirthInUniverse({
        amalgamationId: activeSharedPointer.amalgamationId,
        acceptedNameId: selectedNameId,
        definition: birthDefinition.trim(),
        disciplineId: birthDiscipline,
        governanceNote: birthNote.trim() || undefined,
      });
      setBirthOpen(false);
      setBirthDefinition("");
      setBirthNote("");
      toast.success(
        res.alreadyBorn
          ? `"${res.acceptedName}" was already born in this universe.`
          : `Conceptual birth complete: "${res.acceptedName}" is now reusable in future universe encounters.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not complete conceptual birth."
      );
    } finally {
      setSubmittingBirth(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    setSubmittingReport(true);
    try {
      await reportContentInUniverse({
        targetType: reportTarget.targetType,
        targetId: reportTarget.targetId,
        reason: reportReason,
        details: reportDetails.trim() || undefined,
      });
      setReportTarget(null);
      setReportDetails("");
      toast.success(
        "Report logged for universe stewards. No automatic deletion occurs."
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not submit report."
      );
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleModerate = async (
    targetType: ModerationTargetType,
    targetId: string,
    action: "quarantine" | "restore"
  ) => {
    try {
      await moderateContentInUniverse({
        targetType,
        targetId,
        action,
        reason:
          action === "quarantine"
            ? "Steward quarantine for review"
            : "Steward restoration after review",
      });
      toast.success(
        action === "quarantine"
          ? "Item quarantined and logged to audit trail."
          : "Item restored and logged to audit trail."
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Moderation action failed."
      );
    }
  };

  const convergence = sharedBuzzDetail?.convergence;
  const birth = sharedBuzzDetail?.birth;

  const convergenceStatusLabel = birth
    ? "born"
    : convergence?.reviewReady
      ? "review ready"
      : (convergence?.distinctPotentialRecognizers ?? 0) >= 2
        ? "convergent"
        : "emerging";

  return (
    <section
      aria-label="Naming, Dialogue, Convergence and Conceptual Birth"
      className="celestial-panel space-y-4 rounded-2xl border border-slate-400/18 p-4 sm:p-5"
    >
      {/* Header + Persistent Identity Deep Link (B01) */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-400/12 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-300" />
            <h3 className="font-display text-base font-semibold text-slate-50">
              Naming, Dialogue &amp; Conceptual Birth
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {isShared
              ? `Persistent universe identity · ${activeSharedPointer?.amalgamationId.slice(0, 8)}…`
              : "Local working name & shareable configuration link."}
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyDeepLink}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-slate-900/75 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-300/40 hover:text-amber-100"
        >
          <Copy className="h-3 w-3 text-amber-300" />
          <span>Copy link</span>
        </button>
      </div>

      {/* B07: Conceptual Birth Record (if already born) */}
      {birth && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>Concept Born: &ldquo;{birth.acceptedName}&rdquo;</span>
          </div>
          <p className="mt-1.5 text-slate-200">
            Steward-approved into a reusable concept within{" "}
            <span className="font-medium">{activeUniverse?.name}</span> (
            {formatShortTime(birth.birthRecordedAt)}). It now participates in
            future encounters without altering original concepts or the global
            seed bank.
          </p>
          {birth.governanceDecisionNote && (
            <p className="mt-1 text-[11px] text-emerald-200/85">
              Governance note: {birth.governanceDecisionNote}
            </p>
          )}
        </div>
      )}

      {/* B06: Independent Convergence Panel (Shared Universe Only) */}
      {isShared && (
        <div className="rounded-xl border border-slate-400/15 bg-slate-950/60 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">
              Independent Convergence
            </span>
            <span
              className={cn(
                "font-mono-meta rounded-full border px-2 py-0.5 text-[10px] uppercase",
                birth
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : convergence?.reviewReady
                    ? "border-amber-300/45 bg-amber-300/15 text-amber-100"
                    : "border-slate-400/20 bg-slate-900 text-slate-400"
              )}
            >
              {callerHasEvaluated ? convergenceStatusLabel : "blind"}
            </span>
          </div>

          {!callerHasEvaluated || !convergence ? (
            <div className="mt-2 flex items-start gap-2 text-slate-400">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
              <p>
                Convergence counts remain concealed until you record your own
                independent evaluation above. Agreement is an outcome, never an
                objective.
              </p>
            </div>
          ) : (
            <div className="mt-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-400/12 bg-slate-900/70 p-2">
                  <div className="font-mono-meta text-sm font-semibold text-slate-100">
                    {convergence.rawEncounters}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Raw encounters
                  </div>
                </div>
                <div className="rounded-lg border border-slate-400/12 bg-slate-900/70 p-2">
                  <div className="font-mono-meta text-sm font-semibold text-slate-100">
                    {convergence.distinctParticipants}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Distinct participants
                  </div>
                </div>
                <div className="rounded-lg border border-slate-400/12 bg-slate-900/70 p-2">
                  <div className="font-mono-meta text-sm font-semibold text-amber-200">
                    {convergence.distinctPotentialRecognizers}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Independent potential
                  </div>
                </div>
                <div className="rounded-lg border border-slate-400/12 bg-slate-900/70 p-2">
                  <div className="font-mono-meta text-sm font-semibold text-slate-200">
                    {convergence.initialIndependentEvaluations}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Initial judgments
                  </div>
                </div>
                <div className="rounded-lg border border-slate-400/12 bg-slate-900/70 p-2">
                  <div className="font-mono-meta text-sm font-semibold text-slate-200">
                    {convergence.subsequentRevisions}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Position changes
                  </div>
                </div>
                <div className="rounded-lg border border-slate-400/12 bg-slate-900/70 p-2">
                  <div className="font-mono-meta text-sm font-semibold text-sky-200">
                    {convergence.governanceConfig.minPotentialRecognizers}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Review target
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Repeat evaluations by the same participant never inflate
                convergence. Independent convergence signals shared curiosity,
                not empirical proof.
              </p>
            </div>
          )}
        </div>
      )}

      {/* B05: Proposed Names & Naming History */}
      <div className="space-y-2.5 rounded-xl border border-slate-400/15 bg-slate-950/60 p-3.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-200">
            <Tag className="h-3.5 w-3.5 text-amber-300" />
            <span>Proposed Names</span>
          </div>
          <span className="text-[10px] text-slate-400">
            Sole extra cue on live canvas
          </span>
        </div>

        {/* Local Mode Proposed Name */}
        {!isShared && localProposedName && (
          <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-300/30 bg-amber-300/8 p-2.5">
            <div>
              <div className="font-display text-sm font-medium text-amber-100">
                {localProposedName.name}
              </div>
              {localProposedName.rationale && (
                <p className="mt-0.5 text-[11px] text-slate-300">
                  {localProposedName.rationale}
                </p>
              )}
              <div className="mt-1 text-[10px] text-slate-400">
                Personal working name ·{" "}
                {formatShortTime(localProposedName.updatedAt)}
              </div>
            </div>
            <button
              type="button"
              onClick={onClearLocalProposedName}
              aria-label="Clear local proposed name"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Shared Mode Proposed Names List */}
        {isShared && (
          <div className="space-y-2">
            {!callerHasEvaluated && (
              <p className="rounded-lg border border-slate-400/14 bg-slate-900/65 px-2.5 py-2 text-[11px] text-slate-400">
                Peer name proposals stay hidden until you record your own
                independent evaluation. You may still propose your own name
                independently below.
              </p>
            )}
            {displayedProposedNames.length > 0 ? (
              <ul className="space-y-2">
                {displayedProposedNames.map((pn) => {
                  const isMine = pn.proposerUserId === user?.id;
                  const isQuarantined = pn.moderationStatus === "quarantined";
                  return (
                    <li
                      key={pn.id}
                      className={cn(
                        "rounded-lg border p-2.5",
                        pn.status === "accepted"
                          ? "border-emerald-400/40 bg-emerald-500/10"
                          : isQuarantined
                            ? "border-rose-400/30 bg-rose-500/8"
                            : "border-slate-400/15 bg-slate-900/70"
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-sm font-medium text-slate-100">
                              {isQuarantined && !isSteward
                                ? "[Quarantined by universe steward]"
                                : pn.proposedName}
                            </span>
                            <span className="font-mono-meta rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 uppercase">
                              {isQuarantined ? "quarantined" : pn.status}
                            </span>
                          </div>
                          {pn.rationale && (!isQuarantined || isSteward) && (
                            <p className="mt-0.5 text-[11px] text-slate-300">
                              {pn.rationale}
                            </p>
                          )}
                          <div className="mt-1 text-[10px] text-slate-500">
                            {pn.proposerDisplayName} ·{" "}
                            {formatShortTime(pn.serverRecordedAt)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {isMine &&
                            pn.status === "proposed" &&
                            !isQuarantined && (
                              <button
                                type="button"
                                onClick={() =>
                                  withdrawNameInUniverse(pn.id).catch((err) =>
                                    toast.error(
                                      err instanceof Error
                                        ? err.message
                                        : "Could not withdraw name."
                                    )
                                  )
                                }
                                className="rounded border border-slate-400/20 px-2 py-0.5 text-[10px] text-slate-300 hover:text-slate-100"
                              >
                                Withdraw
                              </button>
                            )}
                          {!isMine && !isQuarantined && (
                            <button
                              type="button"
                              onClick={() =>
                                setReportTarget({
                                  targetType: "proposed_name",
                                  targetId: pn.id,
                                  label: pn.proposedName,
                                })
                              }
                              title="Report this name proposal"
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-amber-200"
                            >
                              <Flag className="h-3 w-3" />
                            </button>
                          )}
                          {isSteward && !isQuarantined && (
                            <button
                              type="button"
                              onClick={() =>
                                handleModerate(
                                  "proposed_name",
                                  pn.id,
                                  "quarantine"
                                )
                              }
                              title="Quarantine name proposal"
                              className="rounded p-1 text-rose-300/80 hover:bg-rose-500/15 hover:text-rose-200"
                            >
                              <EyeOff className="h-3 w-3" />
                            </button>
                          )}
                          {isSteward && isQuarantined && (
                            <button
                              type="button"
                              onClick={() =>
                                handleModerate("proposed_name", pn.id, "restore")
                              }
                              title="Restore name proposal"
                              className="rounded p-1 text-emerald-300/80 hover:bg-emerald-500/15 hover:text-emerald-200"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[11px] text-slate-400">
                No names proposed yet. Naming never alters the amalgamation&apos;s
                persistent identity.
              </p>
            )}
          </div>
        )}

        {/* Propose a Name Form */}
        {!birth && (
          <form onSubmit={handleProposeName} className="space-y-2 pt-1">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              maxLength={120}
              placeholder="Propose a concise name for this amalgamation…"
              className="w-full rounded-lg border border-slate-400/20 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-300/50 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={nameRationale}
                onChange={(e) => setNameRationale(e.target.value)}
                maxLength={500}
                placeholder="Optional rationale for this name…"
                className="min-w-0 flex-1 rounded-lg border border-slate-400/15 bg-slate-900/65 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-300/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingName || nameInput.trim().length < 2}
                className="shrink-0 rounded-lg border border-amber-300/40 bg-amber-300/14 px-3 py-1.5 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-300/22 disabled:opacity-45"
              >
                {submittingName ? "Saving…" : "Propose name"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* B07: Steward Conceptual Birth Governance Action */}
      {isShared && !birth && callerHasEvaluated && (
        <div className="rounded-xl border border-slate-400/15 bg-slate-950/60 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-200">
                Conceptual Birth Governance
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {convergence?.reviewReady
                  ? "Review-ready based on independent recognition. Birth requires explicit steward approval (never automatic)."
                  : `Currently ${convergence?.distinctPotentialRecognizers ?? 0} of ${convergence?.governanceConfig.minPotentialRecognizers ?? 2} independent potential recognitions for review readiness.`}
              </p>
            </div>

            {(sharedBuzzDetail?.canApproveBirth || isSteward) &&
              eligibleBirthNames.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBirthNameId((prev) => prev || eligibleBirthNames[0].id);
                    setBirthOpen((prev) => !prev);
                  }}
                  className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25"
                >
                  {birthOpen ? "Cancel birth" : "Approve Conceptual Birth"}
                </button>
              )}
          </div>

          {(sharedBuzzDetail?.canApproveBirth || isSteward) && birthOpen && (
            <form
              onSubmit={handleApproveBirth}
              className="mt-3 space-y-2.5 border-t border-slate-400/12 pt-3"
            >
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                  Accepted Name
                </label>
                <select
                  value={birthNameId || eligibleBirthNames[0]?.id || ""}
                  onChange={(e) => setBirthNameId(e.target.value)}
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  {eligibleBirthNames.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.proposedName} (by {n.proposerDisplayName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                  Concept Definition (reusable in future universe encounters)
                </label>
                <textarea
                  value={birthDefinition}
                  onChange={(e) => setBirthDefinition(e.target.value)}
                  rows={2}
                  maxLength={1000}
                  placeholder="State clearly what this newly born concept means within this universe…"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Primary Discipline
                  </label>
                  <select
                    value={birthDiscipline}
                    onChange={(e) => setBirthDiscipline(e.target.value)}
                    className="w-full rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {ALL_DISCIPLINES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Governance Note (optional)
                  </label>
                  <input
                    type="text"
                    value={birthNote}
                    onChange={(e) => setBirthNote(e.target.value)}
                    maxLength={400}
                    placeholder="Steward decision rationale…"
                    className="w-full rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submittingBirth}
                className="w-full rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {submittingBirth
                  ? "Recording conceptual birth…"
                  : "Confirm Transactional Conceptual Birth"}
              </button>
            </form>
          )}
        </div>
      )}

      {/* B04: Intellectual Dialogue (Shared Universe Comments — Hidden Until Evaluated) */}
      {isShared && (
        <div className="space-y-2.5 rounded-xl border border-slate-400/15 bg-slate-950/60 p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-200">
              <MessageSquare className="h-3.5 w-3.5 text-sky-300" />
              <span>Intellectual Dialogue</span>
            </div>
            <span className="font-mono-meta text-[10px] text-slate-400">
              {callerHasEvaluated
                ? `${sharedBuzzDetail?.comments.length ?? 0} notes`
                : "Blind until evaluated"}
            </span>
          </div>

          {!callerHasEvaluated ? (
            <div className="flex items-start gap-2 rounded-lg border border-slate-400/14 bg-slate-900/65 p-2.5 text-[11px] text-slate-400">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>
                Universe dialogue stays hidden until you record your own
                independent evaluation above, preserving uninfluenced judgment.
              </span>
            </div>
          ) : (
            <>
              {(sharedBuzzDetail?.comments ?? []).length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  No dialogue recorded on this amalgamation yet. Start a
                  thoughtful, concise exchange below.
                </p>
              ) : (
                <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {(sharedBuzzDetail?.comments ?? []).map((c) => {
                    const isQuarantined = c.moderationStatus === "quarantined";
                    const isMine = c.authorUserId === user?.id;
                    return (
                      <li
                        key={c.id}
                        className={cn(
                          "rounded-lg border p-2.5",
                          isQuarantined
                            ? "border-rose-400/30 bg-rose-500/8"
                            : "border-slate-400/14 bg-slate-900/75"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-[11px] font-medium text-slate-300">
                            {c.authorDisplayName}{" "}
                            <span className="font-mono-meta font-normal text-slate-500">
                              · {formatShortTime(c.serverRecordedAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {!isMine && !isQuarantined && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReportTarget({
                                    targetType: "comment",
                                    targetId: c.id,
                                    label: c.body.slice(0, 48),
                                  })
                                }
                                title="Report comment"
                                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-amber-200"
                              >
                                <Flag className="h-3 w-3" />
                              </button>
                            )}
                            {isSteward && !isQuarantined && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleModerate("comment", c.id, "quarantine")
                                }
                                title="Quarantine comment"
                                className="rounded p-1 text-rose-300/80 hover:bg-rose-500/15 hover:text-rose-200"
                              >
                                <EyeOff className="h-3 w-3" />
                              </button>
                            )}
                            {isSteward && isQuarantined && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleModerate("comment", c.id, "restore")
                                }
                                title="Restore comment"
                                className="rounded p-1 text-emerald-300/80 hover:bg-emerald-500/15 hover:text-emerald-200"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-200">
                          {isQuarantined && !isSteward
                            ? "[Quarantined by universe steward pending review]"
                            : c.body}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}

              <form onSubmit={handlePostComment} className="space-y-2 pt-1">
                <textarea
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  rows={2}
                  maxLength={1500}
                  placeholder="Share a calm, substantive observation about this amalgamation…"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-meta text-[10px] text-slate-500">
                    {commentInput.length}/1500 · Plain text only
                  </span>
                  <button
                    type="submit"
                    disabled={submittingComment || commentInput.trim().length < 2}
                    className="rounded-lg border border-sky-400/40 bg-sky-400/14 px-3 py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-400/22 disabled:opacity-45"
                  >
                    {submittingComment ? "Posting…" : "Post observation"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      )}

      {/* B08: Inline Content Report Form */}
      {reportTarget && (
        <form
          onSubmit={handleSubmitReport}
          className="space-y-2 rounded-xl border border-amber-300/35 bg-amber-500/8 p-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-100">
              Report {reportTarget.targetType.replace(/_/g, " ")}: &ldquo;
              {reportTarget.label}&rdquo;
            </span>
            <button
              type="button"
              onClick={() => setReportTarget(null)}
              className="text-[11px] text-slate-400 hover:text-slate-100"
            >
              Cancel
            </button>
          </div>
          <p className="text-[11px] text-slate-300">
            Stewardship distinguishes legitimate academic terminology from
            harassment or spam. Nothing is deleted automatically.
          </p>
          <select
            value={reportReason}
            onChange={(e) =>
              setReportReason(e.target.value as ContentReportReason)
            }
            className="w-full rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
          >
            {REPORT_REASONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            maxLength={400}
            placeholder="Optional context for universe stewards…"
            className="w-full rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={submittingReport}
            className="rounded-lg border border-amber-300/45 bg-amber-300/18 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-300/25"
          >
            {submittingReport ? "Submitting…" : "Submit stewardship report"}
          </button>
        </form>
      )}

      {/* B08: Steward Audit Log Drawer (Owner/Admin Only) */}
      {isShared && isSteward && (
        <div className="rounded-xl border border-slate-400/14 bg-slate-950/50 p-3 text-xs">
          <button
            type="button"
            onClick={() => {
              const next = !auditOpen;
              setAuditOpen(next);
              if (next) {
                refreshModerationAuditLog().catch(() => {});
              }
            }}
            className="flex w-full items-center justify-between text-left font-medium text-slate-300 hover:text-slate-100"
          >
            <span className="inline-flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-amber-300" />
              <span>Stewardship Audit Log</span>
            </span>
            <span className="text-[10px] text-slate-500">
              {auditOpen ? "Hide" : "Inspect"}
            </span>
          </button>

          {auditOpen && (
            <div className="mt-2.5 space-y-1.5 border-t border-slate-400/12 pt-2.5">
              {moderationAuditLog.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No moderation actions recorded in this universe.
                </p>
              ) : (
                moderationAuditLog.slice(0, 10).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-1 rounded border border-slate-400/12 bg-slate-900/60 px-2 py-1.5 text-[11px]"
                  >
                    <div>
                      <span className="font-semibold text-slate-200 uppercase">
                        {entry.action}
                      </span>{" "}
                      <span className="text-slate-400">
                        {entry.targetType.replace(/_/g, " ")} by{" "}
                        {entry.actorDisplayName}
                      </span>
                      {entry.reason && (
                        <span className="text-slate-500">
                          {" "}
                          — {entry.reason}
                        </span>
                      )}
                    </div>
                    <time className="font-mono-meta text-[10px] text-slate-500">
                      {formatShortTime(entry.serverRecordedAt)}
                    </time>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
