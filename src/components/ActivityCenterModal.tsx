import React, { useState } from "react";
import {
  Bell,
  CheckCheck,
  GitBranch,
  Orbit,
  RefreshCw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import {
  ACOUSTIC_CUE_DESCRIPTORS,
  playAcousticSignature,
  type AcousticCue,
} from "@/modules/audio/acousticSignatures";
import type { SharedActivityItem } from "@/modules/supabase/types";
import type { Concept } from "@/modules/types";
import { cn } from "@/lib/utils";

interface ActivityCenterModalProps {
  open: boolean;
  onClose: () => void;
  catalog: Map<string, Concept>;
  onEncounterConcepts: (conceptIds: string[]) => void;
  onOpenActivityEvent?: (event: SharedActivityItem) => void;
}

function formatDateTime(iso: string): string {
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

export function ActivityCenterModal({
  open,
  onClose,
  catalog,
  onEncounterConcepts,
  onOpenActivityEvent,
}: ActivityCenterModalProps) {
  const {
    user,
    activeUniverse,
    activityEvents,
    unreadActivityCount,
    sharedLineage,
    heartbeatStatus,
    audioEnabled,
    toggleAudioEnabled,
    refreshActivityAndLineage,
    markEventsRead,
    markAllActivityRead,
  } = useAuthUniverse();

  const [tab, setTab] = useState<"notifications" | "lineage">("notifications");
  const [refreshing, setRefreshing] = useState(false);

  if (!open) return null;

  const formatCanonicalTitle = (canonicalKey: string | null) => {
    if (!canonicalKey) return "Universe activity";
    const keys = canonicalKey.split("::").filter(Boolean);
    const names = keys.map((k) => catalog.get(k)?.name ?? k);
    return names.join(" × ");
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshActivityAndLineage();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not refresh activity."
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenConfiguration = (canonicalKey: string | null, eventId?: string) => {
    if (!canonicalKey) return;
    const keys = canonicalKey.split("::").filter((k) => catalog.has(k));
    if (keys.length < 2) {
      toast.info(
        "This configuration includes custom concepts not yet loaded in your local bank."
      );
      return;
    }
    if (eventId) {
      markEventsRead([eventId]).catch(() => {});
    }
    onEncounterConcepts(keys);
    onClose();
  };

  const handlePreviewTone = async (cue: Exclude<AcousticCue, "silent">) => {
    const played = await playAcousticSignature(cue, {
      enabled: true,
      forcePreview: true,
    });
    if (!played) {
      toast.info(
        "Web Audio synthesis is unavailable in this browser; visual cues remain active."
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-center-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="celestial-panel relative flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-400/20 bg-[#0b1220] p-5 shadow-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close activity center"
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-300/10">
              <Bell className="h-4.5 w-4.5 text-amber-300" />
            </div>
            <div>
              <h2
                id="activity-center-title"
                className="font-display text-lg font-semibold text-slate-50"
              >
                The Buzz · Activity Center
              </h2>
              <p className="text-xs text-slate-400">
                {activeUniverse
                  ? `Genuine shared activity in "${activeUniverse.name}" (${heartbeatStatus === "live" ? "Realtime live" : "10s heartbeat"}). Judgments stay hidden until you evaluate independently.`
                  : "Enter a shared universe to see genuine collaborator activity, or configure optional acoustic cues below."}
              </p>
            </div>
          </div>

          {activeUniverse && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-400/20 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:text-slate-100"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
                />
                <span>Refresh</span>
              </button>
              {unreadActivityCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllActivityRead().catch(() => {})}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-300/12 px-2.5 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-300/20"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark all read ({unreadActivityCount})</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sub-tabs */}
        {/* Workstream B03: Acoustic Signatures Strip (Default OFF, Visual Equivalents Always Active) */}
        <div className="mt-3 rounded-xl border border-slate-400/14 bg-slate-950/65 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {audioEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span className="font-medium text-slate-200">
                Acoustic Discovery Signatures
              </span>
              <span className="font-mono-meta rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400">
                {audioEnabled ? "ON" : "OFF (default)"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                toggleAudioEnabled().catch(() => {});
              }}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                audioEnabled
                  ? "border-amber-300/45 bg-amber-300/14 text-amber-100"
                  : "border-slate-400/20 bg-slate-900 text-slate-300 hover:text-slate-100"
              )}
            >
              {audioEnabled ? "Mute audio" : "Enable subtle tones"}
            </button>
          </div>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
            {(["recognition", "convergence", "birth"] as const).map((cue) => (
              <button
                key={cue}
                type="button"
                onClick={() => handlePreviewTone(cue)}
                className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-400/14 bg-slate-900/70 px-2.5 py-1.5 text-left transition-colors hover:border-amber-300/35 hover:bg-slate-900"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-slate-200">
                    {ACOUSTIC_CUE_DESCRIPTORS[cue].label}
                  </span>
                  <span className="block truncate text-[10px] text-slate-400">
                    {ACOUSTIC_CUE_DESCRIPTORS[cue].visualBadgeText}
                  </span>
                </span>
                <span className="font-mono-meta shrink-0 text-[10px] text-amber-200">
                  Preview
                </span>
              </button>
            ))}
          </div>
        </div>

        {activeUniverse && (
          <div className="mt-4 flex gap-1.5 rounded-xl border border-slate-400/15 bg-slate-950/75 p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab("notifications")}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition-colors",
                tab === "notifications"
                  ? "bg-amber-300/15 text-amber-100"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Activity Stream ({activityEvents.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("lineage")}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition-colors",
                tab === "lineage"
                  ? "bg-sky-400/15 text-sky-100"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>Shared Configurations ({sharedLineage.length})</span>
            </button>
          </div>
        )}

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {!activeUniverse ? (
            <div className="rounded-xl border border-slate-400/15 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              You are currently exploring your Personal Local Universe. Join or
              create a Shared Universe to view genuine multi-user activity.
            </div>
          ) : tab === "notifications" ? (
            activityEvents.length === 0 ? (
              <div className="rounded-xl border border-slate-400/15 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                No shared activity recorded in this universe yet. No synthetic
                activity is ever generated.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {activityEvents.map((ev) => {
                  const isUnreadForMe =
                    !ev.isRead && ev.actorUserId !== user?.id;
                  const isTargeted = ev.targetUserId === user?.id;
                  return (
                    <li
                      key={ev.id}
                      className={cn(
                        "rounded-xl border p-3.5 text-xs transition-colors",
                        isUnreadForMe
                          ? "border-amber-300/40 bg-amber-300/8"
                          : "border-slate-400/14 bg-slate-950/60"
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {isUnreadForMe && (
                              <span
                                className="h-2 w-2 rounded-full bg-amber-300"
                                title="Unread"
                              />
                            )}
                            <span className="font-semibold text-slate-100">
                              {ev.summary || ev.eventType.replace(/_/g, " ")}
                            </span>
                            {isTargeted && (
                              <span className="rounded-full border border-amber-300/35 bg-amber-300/12 px-2 py-0.2 text-[10px] font-medium text-amber-200">
                                On your proposal
                              </span>
                            )}
                            {ev.isImported && (
                              <span className="rounded-full border border-slate-400/25 bg-slate-800 px-2 py-0.2 text-[10px] text-slate-300">
                                Imported history
                              </span>
                            )}
                            {ev.eventType === "conceptual_birth" && (
                              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.2 text-[10px] font-medium text-emerald-200">
                                Conceptual Birth
                              </span>
                            )}
                            {ev.eventType === "convergence_reached" && (
                              <span className="rounded-full border border-sky-400/40 bg-sky-400/15 px-2 py-0.2 text-[10px] font-medium text-sky-200">
                                Independent Convergence
                              </span>
                            )}
                            {ev.targetMasked && (
                              <span className="rounded-full border border-slate-400/25 bg-slate-900/90 px-2 py-0.2 text-[10px] text-slate-400">
                                Target concealed until evaluated
                              </span>
                            )}
                          </div>
                          {ev.canonicalConceptKey && (
                            <div className="text-slate-300">
                              {formatCanonicalTitle(ev.canonicalConceptKey)}
                            </div>
                          )}
                        </div>
                        <time className="font-mono-meta text-[11px] text-slate-500">
                          {formatDateTime(ev.serverRecordedAt)}
                        </time>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {(ev.amalgamationId || ev.canonicalConceptKey) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenActivityEvent) {
                                markEventsRead([ev.id]).catch(() => {});
                                onOpenActivityEvent(ev);
                                onClose();
                                return;
                              }
                              handleOpenConfiguration(
                                ev.canonicalConceptKey,
                                ev.id
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-400/12 px-2.5 py-1 text-[11px] font-medium text-sky-100 hover:bg-sky-400/22"
                          >
                            <Orbit className="h-3 w-3" />
                            <span>Encounter independently</span>
                          </button>
                        )}
                        {isUnreadForMe && (
                          <button
                            type="button"
                            onClick={() => markEventsRead([ev.id]).catch(() => {})}
                            className="rounded-lg border border-slate-400/20 px-2.5 py-1 text-[11px] text-slate-300 hover:text-slate-100"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          ) : sharedLineage.length === 0 ? (
            <div className="rounded-xl border border-slate-400/15 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              No configurations have been recorded in this universe yet.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {sharedLineage.map((ver) => (
                <li
                  key={ver.id}
                  className="rounded-xl border border-slate-400/14 bg-slate-950/60 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-meta rounded bg-violet-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                        v{ver.versionNumber}
                      </span>
                      <span className="font-semibold text-slate-100">
                        {formatCanonicalTitle(ver.canonicalConceptKey)}
                      </span>
                      {ver.isImported && (
                        <span className="rounded-full border border-slate-400/25 bg-slate-800 px-2 py-0.2 text-[10px] text-slate-300">
                          Imported
                        </span>
                      )}
                    </div>
                    <time className="font-mono-meta text-[11px] text-slate-500">
                      {formatDateTime(ver.serverRecordedAt)}
                    </time>
                  </div>
                  {ver.accretionReason && (
                    <p className="mt-1.5 text-slate-400">
                      Accretion note: {ver.accretionReason}
                    </p>
                  )}
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {ver.constituentKeys.length} concepts
                      {ver.originalRecordedAt
                        ? ` · Local timestamp ${formatDateTime(ver.originalRecordedAt)}`
                        : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenConfiguration(ver.canonicalConceptKey)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-300/12 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-300/22"
                    >
                      <Orbit className="h-3 w-3" />
                      <span>Open on stage</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
