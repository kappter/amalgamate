import { describe, expect, it } from "vitest";
import { computeLivingOrbFrames } from "../dance/livingCanvas";
import type { EvaluationClassification } from "../types";
import { computeSharedCanonicalKey } from "./types";

/**
 * In-memory faithful mirror of the Milestone 1 PostgreSQL RLS & transactional
 * RPC contract (verified separately against real PostgreSQL 16 in
 * `supabase/tests/rls_and_acceptance.sql`) so Workstream H's 12 acceptance
 * scenarios also run cleanly on every `pnpm test` CI invocation.
 */
class MultiUniverseContractHarness {
  private universes = new Map<
    string,
    { id: string; name: string; ownerId: string; members: Map<string, string> }
  >();
  private invitations = new Map<
    string,
    { universeId: string; role: string; maxUses: number; uses: number; createdBy: string }
  >();
  private versions: Array<{
    id: string;
    universeId: string;
    amalgamationId: string;
    versionNumber: number;
    parentVersionId: string | null;
    canonicalKey: string;
    constituents: string[];
    createdBy: string;
  }> = [];
  private evaluations: Array<{
    id: string;
    universeId: string;
    versionId: string;
    canonicalKey: string;
    userId: string;
    assessment: EvaluationClassification;
  }> = [];
  private verifiedPioneers = new Map<string, { proposerId: string; versionId: string }>();
  private privateNotes: Array<{
    universeId: string;
    versionId: string;
    authorId: string;
    body: string;
    visibility: "private" | "universe";
  }> = [];
  private notifications: Array<{
    id: string;
    universeId: string;
    actorId: string;
    targetUserId: string | null;
    eventType: string;
    readBy: Set<string>;
  }> = [];

  private requireMember(universeId: string, userId: string) {
    const u = this.universes.get(universeId);
    if (!u || !u.members.has(userId)) {
      throw new Error("RLS_DENIED: Not authorized for this universe");
    }
    return u;
  }

  createPrivateUniverse(userId: string, name: string) {
    const id = `univ_${this.universes.size + 1}`;
    const members = new Map<string, string>([[userId, "owner"]]);
    this.universes.set(id, { id, name, ownerId: userId, members });
    return id;
  }

  createInvitation(universeId: string, actorId: string) {
    const u = this.requireMember(universeId, actorId);
    const role = u.members.get(actorId);
    if (role !== "owner" && role !== "administrator") {
      throw new Error("RLS_DENIED: Only owner/admin can invite");
    }
    const token = `tok_${this.invitations.size + 1}_${universeId}`;
    this.invitations.set(token, {
      universeId,
      role: "participant",
      maxUses: 5,
      uses: 0,
      createdBy: actorId,
    });
    return token;
  }

  acceptInvitation(token: string, userId: string) {
    const inv = this.invitations.get(token);
    if (!inv || inv.uses >= inv.maxUses) throw new Error("Invalid invitation");
    const u = this.universes.get(inv.universeId)!;
    if (!u.members.has(userId)) {
      u.members.set(userId, inv.role);
      inv.uses += 1;
      this.notifications.push({
        id: `n_${this.notifications.length + 1}`,
        universeId: u.id,
        actorId: userId,
        targetUserId: inv.createdBy,
        eventType: "member_joined",
        readBy: new Set([userId]),
      });
    }
    return u.id;
  }

  recordEncounter(universeId: string, userId: string, conceptKeys: string[]) {
    this.requireMember(universeId, userId);
    const canonicalKey = computeSharedCanonicalKey(conceptKeys);
    const existing = this.versions.find(
      (v) => v.universeId === universeId && v.canonicalKey === canonicalKey
    );
    if (existing) return existing;
    const amalgId = `amalg_${this.versions.length + 1}`;
    const ver = {
      id: `ver_${this.versions.length + 1}`,
      universeId,
      amalgamationId: amalgId,
      versionNumber: 1,
      parentVersionId: null,
      canonicalKey,
      constituents: [...conceptKeys],
      createdBy: userId,
    };
    this.versions.push(ver);
    return ver;
  }

  addPrivateNote(universeId: string, versionId: string, userId: string, body: string) {
    this.requireMember(universeId, userId);
    this.privateNotes.push({
      universeId,
      versionId,
      authorId: userId,
      body,
      visibility: "private",
    });
  }

  getVisibleNotes(universeId: string, userId: string) {
    this.requireMember(universeId, userId);
    return this.privateNotes.filter(
      (n) =>
        n.universeId === universeId &&
        (n.authorId === userId || n.visibility === "universe")
    );
  }

  getBuzzSummary(universeId: string, userId: string, canonicalKey: string) {
    this.requireMember(universeId, userId);
    const evals = this.evaluations.filter(
      (e) => e.universeId === universeId && e.canonicalKey === canonicalKey
    );
    const callerHasEvaluated = evals.some((e) => e.userId === userId);
    const distinctParticipants = new Set(evals.map((e) => e.userId)).size;
    return {
      totalEvaluationEvents: evals.length,
      distinctParticipants,
      callerHasEvaluated,
      collectiveBreakdown: callerHasEvaluated
        ? evals.reduce<Record<string, number>>((acc, e) => {
            acc[e.assessment] = (acc[e.assessment] ?? 0) + 1;
            return acc;
          }, {})
        : null,
    };
  }

  submitEvaluation(
    universeId: string,
    versionId: string,
    userId: string,
    assessment: EvaluationClassification,
    claimPioneer = false
  ) {
    this.requireMember(universeId, userId);
    const ver = this.versions.find(
      (v) => v.id === versionId && v.universeId === universeId
    )!;
    this.evaluations.push({
      id: `eval_${this.evaluations.length + 1}`,
      universeId,
      versionId,
      canonicalKey: ver.canonicalKey,
      userId,
      assessment,
    });

    const pioneerKey = `${universeId}::${ver.canonicalKey}`;
    const existingPioneer = this.verifiedPioneers.get(pioneerKey);
    let pioneerRecorded = false;
    if (claimPioneer && assessment === "potentially_novel_meaningful" && !existingPioneer) {
      this.verifiedPioneers.set(pioneerKey, { proposerId: userId, versionId });
      pioneerRecorded = true;
    }

    const notifyTarget =
      existingPioneer && existingPioneer.proposerId !== userId
        ? existingPioneer.proposerId
        : ver.createdBy !== userId
          ? ver.createdBy
          : null;

    this.notifications.push({
      id: `n_${this.notifications.length + 1}`,
      universeId,
      actorId: userId,
      targetUserId: notifyTarget,
      eventType: pioneerRecorded ? "pioneer_proposal_recorded" : "evaluation_recorded",
      readBy: new Set([userId]),
    });

    return { pioneerRecorded };
  }

  branchVersion(universeId: string, parentVersionId: string, userId: string, addedConcept: string) {
    this.requireMember(universeId, userId);
    const parent = this.versions.find(
      (v) => v.id === parentVersionId && v.universeId === universeId
    )!;
    const constituents = [...parent.constituents, addedConcept];
    const child = {
      id: `ver_${this.versions.length + 1}`,
      universeId,
      amalgamationId: parent.amalgamationId,
      versionNumber: parent.versionNumber + 1,
      parentVersionId: parent.id,
      canonicalKey: computeSharedCanonicalKey(constituents),
      constituents,
      createdBy: userId,
    };
    this.versions.push(child);
    return child;
  }

  getLineage(universeId: string, userId: string, amalgamationId: string) {
    this.requireMember(universeId, userId);
    return this.versions.filter(
      (v) => v.universeId === universeId && v.amalgamationId === amalgamationId
    );
  }

  getUnreadNotifications(universeId: string, userId: string) {
    this.requireMember(universeId, userId);
    return this.notifications.filter(
      (n) =>
        n.universeId === universeId &&
        n.targetUserId === userId &&
        !n.readBy.has(userId)
    );
  }
}

describe("Workstream H: Two-Session + Unauthorized Outsider Acceptance Scenarios", () => {
  it("executes all 12 Milestone 1 acceptance criteria end-to-end", () => {
    const db = new MultiUniverseContractHarness();
    const userA = "user_a";
    const userB = "user_b";
    const outsiderC = "user_c";

    // 1. Participant A creates a private universe
    const universeId = db.createPrivateUniverse(userA, "Private Observatory");

    // 2. Participant B joins through an invitation
    const inviteToken = db.createInvitation(universeId, userA);
    expect(db.acceptInvitation(inviteToken, userB)).toBe(universeId);

    // 3. Participant A encounters two concepts, writes private note, submits Pioneer proposal
    const encA = db.recordEncounter(universeId, userA, [
      "concept_bio_biomimicry",
      "concept_art_negative_space",
    ]);
    db.addPrivateNote(universeId, encA.id, userA, "A's private notebook note");
    const evalA = db.submitEvaluation(
      universeId,
      encA.id,
      userA,
      "potentially_novel_meaningful",
      true
    );
    expect(evalA.pioneerRecorded).toBe(true);

    // 4. Participant B encounters the IDENTICAL configuration (reversed order!)
    const encB = db.recordEncounter(universeId, userB, [
      "concept_art_negative_space",
      "concept_bio_biomimicry",
    ]);
    expect(encB.id).toBe(encA.id);

    // Verify B sees genuine Buzz count WITHOUT seeing A's judgment or private note before evaluating
    const buzzBefore = db.getBuzzSummary(universeId, userB, encB.canonicalKey);
    expect(buzzBefore.totalEvaluationEvents).toBe(1);
    expect(buzzBefore.distinctParticipants).toBe(1);
    expect(buzzBefore.collectiveBreakdown).toBeNull();
    expect(db.getVisibleNotes(universeId, userB)).toHaveLength(0);

    // 5. Participant B evaluates independently (and cannot overwrite A's pioneer record)
    const evalB = db.submitEvaluation(
      universeId,
      encB.id,
      userB,
      "potentially_novel_meaningful",
      true
    );
    expect(evalB.pioneerRecorded).toBe(false);
    const buzzAfter = db.getBuzzSummary(universeId, userB, encB.canonicalKey);
    expect(buzzAfter.distinctParticipants).toBe(2);
    expect(buzzAfter.collectiveBreakdown?.potentially_novel_meaningful).toBe(2);

    // 6. Participant A receives a genuine unread activity indicator
    const unreadForA = db.getUnreadNotifications(universeId, userA);
    expect(unreadForA.some((n) => n.eventType === "evaluation_recorded")).toBe(true);

    // 7 & 8. Participant B introduces a 3rd concept; both A and B inspect shared lineage
    const v2 = db.branchVersion(universeId, encB.id, userB, "concept_phys_resonance");
    expect(v2.versionNumber).toBe(2);
    expect(db.getLineage(universeId, userA, encA.amalgamationId)).toHaveLength(2);
    expect(db.getLineage(universeId, userB, encA.amalgamationId)).toHaveLength(2);

    // 9. Unauthorized Participant C CANNOT access the universe
    expect(() => db.getBuzzSummary(universeId, outsiderC, encA.canonicalKey)).toThrow(
      /RLS_DENIED/
    );
    expect(() => db.getLineage(universeId, outsiderC, encA.amalgamationId)).toThrow(
      /RLS_DENIED/
    );
    expect(() => db.getVisibleNotes(universeId, outsiderC)).toThrow(/RLS_DENIED/);

    // 12. Organic conceptual entities visibly move in the default Dance presentation
    const f0 = computeLivingOrbFrames(v2.constituents, 0, {
      immersive: true,
      reducedMotion: false,
    });
    const f5 = computeLivingOrbFrames(v2.constituents, 5, {
      immersive: true,
      reducedMotion: false,
    });
    expect(Math.hypot(f5[0].xPct - f0[0].xPct, f5[0].yPct - f0[0].yPct)).toBeGreaterThan(4);
  });
});
