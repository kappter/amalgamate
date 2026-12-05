import type { AcousticCue } from "../audio/acousticSignatures";
import type { SharedActivityItem } from "../supabase/types";

export const HEARTBEAT_RECONCILE_INTERVAL_MS = 10_000;

const CUE_PRIORITY: Record<AcousticCue, number> = {
  silent: 0,
  recognition: 1,
  convergence: 2,
  birth: 3,
};

/**
 * Merges incoming Realtime or incremental-poll events into the current universe stream,
 * strictly deduplicating by event id and sorting newest first.
 */
export function mergeHeartbeatEvents(
  existing: readonly SharedActivityItem[],
  incoming: readonly SharedActivityItem[],
  maxItems = 80
): {
  merged: SharedActivityItem[];
  newlyAdded: SharedActivityItem[];
  latestServerTs: string | null;
} {
  const byId = new Map<string, SharedActivityItem>();
  for (const ev of existing) {
    byId.set(ev.id, ev);
  }

  const newlyAdded: SharedActivityItem[] = [];
  for (const ev of incoming) {
    const prev = byId.get(ev.id);
    if (!prev) {
      newlyAdded.push(ev);
    }
    byId.set(ev.id, prev ? { ...prev, ...ev, isRead: prev.isRead || ev.isRead } : ev);
  }

  const merged = Array.from(byId.values())
    .sort((a, b) => {
      const timeDiff =
        new Date(b.serverRecordedAt).getTime() -
        new Date(a.serverRecordedAt).getTime();
      if (timeDiff !== 0) return timeDiff;
      return b.id.localeCompare(a.id);
    })
    .slice(0, maxItems);

  const latestServerTs = merged.length > 0 ? merged[0].serverRecordedAt : null;
  return { merged, newlyAdded, latestServerTs };
}

/**
 * Selects at most ONE highest-priority acoustic cue for newly arrived peer events
 * so reconnect catch-ups never cause audio replay storms and participants never
 * receive self-notifications by default.
 */
export function pickNotificationSoundCue(
  newlyAdded: readonly SharedActivityItem[],
  currentUserId: string | null,
  alreadyNotifiedIds: ReadonlySet<string>
): { cue: AcousticCue; leadEvent: SharedActivityItem | null } {
  let bestCue: AcousticCue = "silent";
  let leadEvent: SharedActivityItem | null = null;

  for (const ev of newlyAdded) {
    if (alreadyNotifiedIds.has(ev.id)) continue;
    if (ev.isRead) continue;
    // Never self-notify on routine actions; conceptual birth is the sole shared milestone
    // that still marks the universe if triggered by another steward.
    if (currentUserId && ev.actorUserId === currentUserId) continue;

    const cue = deriveEventSoundCue(ev);
    if (CUE_PRIORITY[cue] > CUE_PRIORITY[bestCue]) {
      bestCue = cue;
      leadEvent = ev;
    } else if (!leadEvent && cue === "silent" && isMeaningfulEventType(ev.eventType)) {
      leadEvent = ev;
    }
  }

  return { cue: bestCue, leadEvent };
}

export function deriveEventSoundCue(ev: Pick<SharedActivityItem, "eventType" | "soundCue">): AcousticCue {
  if (ev.soundCue) return ev.soundCue;
  switch (ev.eventType) {
    case "conceptual_birth":
      return "birth";
    case "convergence_reached":
      return "convergence";
    case "recognition_recorded":
    case "pioneer_proposal_recorded":
      return "recognition";
    default:
      return "silent";
  }
}

export function isMeaningfulEventType(eventType: string): boolean {
  return eventType !== "encounter_created";
}
