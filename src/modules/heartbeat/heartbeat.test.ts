import { describe, expect, it } from "vitest";
import type { SharedActivityItem } from "../supabase/types";
import { mergeHeartbeatEvents, pickNotificationSoundCue } from "./index";

function makeEvent(overrides: Partial<SharedActivityItem>): SharedActivityItem {
  return {
    id: overrides.id ?? "ev_1",
    universeId: "u_1",
    actorUserId:
      "actorUserId" in overrides ? (overrides.actorUserId ?? null) : "user_bob",
    actorDisplayName: overrides.actorDisplayName ?? "Bob",
    targetUserId: null,
    eventType: overrides.eventType ?? "recognition_recorded",
    amalgamationId:
      "amalgamationId" in overrides ? (overrides.amalgamationId ?? null) : "amalg_1",
    amalgamationVersionId:
      "amalgamationVersionId" in overrides
        ? (overrides.amalgamationVersionId ?? null)
        : "ver_1",
    canonicalConceptKey:
      "canonicalConceptKey" in overrides
        ? (overrides.canonicalConceptKey ?? null)
        : "concept_a::concept_b",
    summary: overrides.summary ?? "Independent inquiry recorded",
    soundCue: overrides.soundCue,
    callerHasEvaluated: overrides.callerHasEvaluated ?? false,
    targetMasked: overrides.targetMasked ?? false,
    serverRecordedAt: overrides.serverRecordedAt ?? "2026-12-05T12:00:00Z",
    isRead: overrides.isRead ?? false,
  };
}

describe("heartbeat (B02 & B03)", () => {
  it("deduplicates overlapping realtime and poll batches while preserving read state", () => {
    const existing = [
      makeEvent({ id: "ev_1", isRead: true, serverRecordedAt: "2026-12-05T12:00:00Z" }),
    ];
    const incoming = [
      makeEvent({ id: "ev_1", isRead: false, serverRecordedAt: "2026-12-05T12:00:00Z" }),
      makeEvent({ id: "ev_2", eventType: "convergence_reached", serverRecordedAt: "2026-12-05T12:00:10Z" }),
    ];

    const res = mergeHeartbeatEvents(existing, incoming);
    expect(res.merged).toHaveLength(2);
    expect(res.newlyAdded).toHaveLength(1);
    expect(res.newlyAdded[0].id).toBe("ev_2");
    expect(res.merged.find((e) => e.id === "ev_1")?.isRead).toBe(true);
    expect(res.latestServerTs).toBe("2026-12-05T12:00:10Z");
  });

  it("picks single highest-priority sound cue (birth > convergence > recognition) and suppresses self/already-seen events", () => {
    const selfEvent = makeEvent({
      id: "ev_self",
      actorUserId: "user_alice",
      eventType: "conceptual_birth",
    });
    const seenEvent = makeEvent({
      id: "ev_seen",
      actorUserId: "user_bob",
      eventType: "conceptual_birth",
    });
    const recogEvent = makeEvent({
      id: "ev_recog",
      actorUserId: "user_bob",
      eventType: "recognition_recorded",
    });
    const convEvent = makeEvent({
      id: "ev_conv",
      actorUserId: "user_bob",
      eventType: "convergence_reached",
    });

    const pick1 = pickNotificationSoundCue(
      [selfEvent, seenEvent, recogEvent, convEvent],
      "user_alice",
      new Set(["ev_seen"])
    );
    expect(pick1.cue).toBe("convergence");
    expect(pick1.leadEvent?.id).toBe("ev_conv");

    const birthEvent = makeEvent({
      id: "ev_birth",
      actorUserId: "user_bob",
      eventType: "conceptual_birth",
    });
    const pick2 = pickNotificationSoundCue(
      [recogEvent, convEvent, birthEvent],
      "user_alice",
      new Set()
    );
    expect(pick2.cue).toBe("birth");
    expect(pick2.leadEvent?.id).toBe("ev_birth");
  });

  it("preserves recognition and convergence acoustic cues on blind universe-level events with masked target/actor", () => {
    const blindRecognition = makeEvent({
      id: "ev_blind_recog",
      actorUserId: null,
      actorDisplayName: "A universe explorer",
      eventType: "recognition_recorded",
      amalgamationId: null,
      amalgamationVersionId: null,
      canonicalConceptKey: null,
      soundCue: "recognition",
      callerHasEvaluated: false,
      targetMasked: true,
      summary: "An independent recognition was recorded somewhere in this universe",
    });
    const blindConvergence = makeEvent({
      id: "ev_blind_conv",
      actorUserId: null,
      actorDisplayName: "A universe explorer",
      eventType: "convergence_reached",
      amalgamationId: null,
      amalgamationVersionId: null,
      canonicalConceptKey: null,
      soundCue: "convergence",
      callerHasEvaluated: false,
      targetMasked: true,
      summary: "Independent convergence emerged somewhere in this universe",
    });

    const pickRecog = pickNotificationSoundCue(
      [blindRecognition],
      "user_alice",
      new Set()
    );
    expect(pickRecog.cue).toBe("recognition");
    expect(pickRecog.leadEvent?.amalgamationId).toBeNull();
    expect(pickRecog.leadEvent?.canonicalConceptKey).toBeNull();

    const pickConv = pickNotificationSoundCue(
      [blindRecognition, blindConvergence],
      "user_alice",
      new Set()
    );
    expect(pickConv.cue).toBe("convergence");
    expect(pickConv.leadEvent?.id).toBe("ev_blind_conv");
    expect(pickConv.leadEvent?.targetMasked).toBe(true);
  });
});
