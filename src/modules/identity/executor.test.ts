import { describe, expect, it } from "vitest";
import { DEFAULT_SIDE_TARGET, type CompassAction, type SideTargetConfig } from "../exploration";
import { createRootEncounter } from "../lineage";
import type { Concept, DifficultyTier } from "../types";
import { executeIdentityCompassAction } from "./executor";
import { resolveConstituentIdentities, withConstituentIdentities, type ConstituentIdentity } from "./model";
import { normalizeIdentityPreferences, toggleMembershipLock } from "./preferences";

const concept = (id: string, discipline: Concept["discipline"] = "physics-astronomy", difficulty: DifficultyTier = "foundational"): Concept => ({ id, name: id, definition: "", discipline, difficulty, subtopic: "", source: "seed", bankId: "seed", bankVersion: "1", version: 1 });
const current = [concept("a"), concept("b", "music"), concept("c"), concept("d")];
const fresh = [concept("e"), concept("f"), concept("g"), concept("h", "music"), concept("i", "music")];
const root = createRootEncounter({ conceptIds: current.map((c) => c.id), mode: "random", versionId: "root" }).version;
const version = withConstituentIdentities(root, { catalog: new Map(current.map((c) => [c.id, c])) });
const identities = resolveConstituentIdentities(version);
const params = (locks: string[] = [], all = [...current, ...fresh]) => ({ allConcepts: all, currentConcepts: current, identities, lockedConceptIds: new Set(locks), leftTarget: DEFAULT_SIDE_TARGET, rightTarget: DEFAULT_SIDE_TARGET, rng: () => 0.4 });
const actions: CompassAction[] = ["left", "right", "explore", "broaden", "deepen", "drift"];

 describe("M1.4 identity-aware exploration", () => {
  it("retains accreted count while exploring all eligible memberships", () => {
    const result = executeIdentityCompassAction("explore", params());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts).toHaveLength(current.length);
    expect(new Set(result.concepts.map((c) => c.id)).size).toBe(current.length);
    expect(result.concepts.every((c) => !current.some((old) => old.id === c.id))).toBe(true);
    expect([...result.identityAssignments.values()].filter((a) => a.channel === "A")).toHaveLength(3);
    expect([...result.identityAssignments.values()].filter((a) => a.channel === "B")).toHaveLength(1);
  });
  it.each(actions)("respects multiple locked constituents for %s", (action) => {
    const all = [...current, ...fresh, ...fresh.map((c) => ({ ...c, id: `${c.id}-advanced`, difficulty: "advanced" as const }))];
    const base = params(["a", "c"], all);
    if (action === "broaden") base.currentConcepts = current.map((c) => ({ ...c, difficulty: "advanced" }));
    const result = executeIdentityCompassAction(action, base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts).toHaveLength(4);
    expect(result.concepts.some((c) => c.id === "a")).toBe(true);
    expect(result.concepts.some((c) => c.id === "c")).toBe(true);
    expect(result.identityAssignments.has("a")).toBe(false);
    expect(result.identityAssignments.has("c")).toBe(false);
  });
  it.each(actions)("is a fully locked no-op for %s", (action) => {
    const input = params(current.map((c) => c.id));
    const before = JSON.stringify(input.currentConcepts);
    const result = executeIdentityCompassAction(action, input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/locked|unlock/i);
    expect(JSON.stringify(input.currentConcepts)).toBe(before);
  });
  it("replaces an unlocked Channel A extra when A1 is locked", () => {
    const result = executeIdentityCompassAction("left", params(["a"]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts[0].id).toBe("a");
    expect(result.concepts[1].id).toBe("b");
    expect(result.concepts[2].id).not.toBe("c");
    expect(result.concepts[3].id).toBe("d");
    expect(result.identityAssignments.get(result.concepts[2].id)).toEqual({ channel: "A", ordinal: 4 });
  });
  it("prefers the earliest unlocked membership before extras", () => {
    const result = executeIdentityCompassAction("left", params());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts[0].id).not.toBe("a");
    expect(result.concepts.slice(1)).toEqual(current.slice(1));
  });
  it("does not let a stale foundational target.locked override individual extra eligibility", () => {
    const result = executeIdentityCompassAction("left", { ...params(["a"]), leftTarget: { ...DEFAULT_SIDE_TARGET, locked: true } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.concepts[0].id).toBe("a");
  });
  it("refuses Channel B replacement when every B membership is locked even with unlocked A extras", () => {
    const result = executeIdentityCompassAction("right", params(["b"]));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("locked");
  });
  it("does not replace another channel's constituent when a channel is absent", () => {
    const onlyA = new Map([...identities].map(([id, identity], index) => [id, { ...identity, channel: "A" as const, ordinal: index + 1, label: `A${index + 1}` }]));
    const result = executeIdentityCompassAction("right", { ...params(), identities: onlyA });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/No Channel B constituent is present/);
    expect(current.map((c) => c.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("allows an individually unlocked constituent to resume exploration", () => {
    let preferences = normalizeIdentityPreferences(null);
    for (const identity of identities.values()) preferences = toggleMembershipLock(preferences, identity.id);
    preferences = toggleMembershipLock(preferences, identities.get("c")!.id);
    const locked = [...identities].filter(([, identity]) => preferences.lockedMembershipIds.includes(identity.id)).map(([id]) => id);
    const result = executeIdentityCompassAction("explore", params(locked));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.concepts.filter((c) => current.some((old) => old.id === c.id)).map((c) => c.id).sort()).toEqual(["a", "b", "d"]);
  });
  it("operates by channel membership rather than reordered array positions", () => {
    const reordered = [current[3], current[1], current[0], current[2]];
    const result = executeIdentityCompassAction("left", { ...params(["a", "c"]), currentConcepts: reordered });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts[0].id).not.toBe("d");
    expect(result.concepts[1].id).toBe("b");
    expect(result.concepts[2].id).toBe("a");
    expect(result.concepts[3].id).toBe("c");
    expect(result.identityAssignments.get(result.concepts[0].id)?.channel).toBe("A");
  });
  it("assigns fresh increasing labels and preserves retained identity snapshots", () => {
    const result = executeIdentityCompassAction("left", params(["a"]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const newRoot = createRootEncounter({ conceptIds: result.concepts.map((c) => c.id), mode: "random", versionId: "next" }).version;
    const next = withConstituentIdentities(newRoot, { retained: identities, assignments: result.identityAssignments, catalog: new Map([...current, ...fresh].map((c) => [c.id, c])) });
    const nextIds = resolveConstituentIdentities(next);
    expect(nextIds.get("a")).toEqual(identities.get("a"));
    expect(nextIds.get("d")).toEqual(identities.get("d"));
    expect(nextIds.get(result.concepts[2].id)?.label).toBe("A4");
    expect(nextIds.get(result.concepts[2].id)?.id).not.toBe(identities.get("c")?.id);
  });
  it.each(["explore", "left", "right", "drift"] as const)("reports exact exhaustion for %s without inventing successful repeat encounters", (action) => {
    const result = executeIdentityCompassAction(action, params([], current));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("duplicate_exhausted");
  });
  it("preserves unavailable unlocked slots and reports partial exhaustion honestly", () => {
    const result = executeIdentityCompassAction("explore", params([], [...current, concept("only-new")]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts).toHaveLength(4);
    expect(result.concepts.filter((c) => c.id === "only-new")).toHaveLength(1);
    expect(result.boundaryNote).toMatch(/no fresh|retained/i);
    expect(new Set(result.concepts.map((c) => c.id)).size).toBe(4);
  });
  it("does not introduce duplicate IDs from repeated catalog rows", () => {
    const result = executeIdentityCompassAction("explore", params([], [...current, ...fresh, ...fresh]));
    expect(result.ok).toBe(true);
    if (result.ok) expect(new Set(result.concepts.map((c) => c.id)).size).toBe(result.concepts.length);
  });
  it("matches overlapping sources without greedy false exhaustion", () => {
    const resolver = (key: string) => new Set(key === "a-source" ? ["e", "h"] : ["e"]);
    const two = { ...params([], [current[0], current[1], fresh[0], fresh[3]]), currentConcepts: current.slice(0, 2), identities: new Map([...identities].slice(0, 2)), leftTarget: { ...DEFAULT_SIDE_TARGET, branchTargetKey: "a-source" }, rightTarget: { ...DEFAULT_SIDE_TARGET, branchTargetKey: "b-source" }, branchConceptResolver: resolver };
    const result = executeIdentityCompassAction("explore", two);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.concepts.map((c) => c.id)).toEqual(["h", "e"]);
  });
  it.each(["left", "right", "explore"] as const)("strictly respects channel source selection for %s", (action) => {
    const input = { ...params(["c", "d"]), leftTarget: { ...DEFAULT_SIDE_TARGET, branchTargetKey: "a-bank" }, rightTarget: { ...DEFAULT_SIDE_TARGET, branchTargetKey: "b-bank" }, branchConceptResolver: (key: string) => new Set(key === "a-bank" ? ["e", "f"] : ["h", "i"]) };
    const result = executeIdentityCompassAction(action, input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const [id, assignment] of result.identityAssignments) expect((assignment.channel === "A" ? ["e", "f"] : ["h", "i"]).includes(id)).toBe(true);
    expect(result.concepts[2].id).toBe("c");
    expect(result.concepts[3].id).toBe("d");
  });
  it("fails closed when selected source resolver is unavailable", () => {
    const result = executeIdentityCompassAction("left", { ...params(), leftTarget: { ...DEFAULT_SIDE_TARGET, branchTargetKey: "missing" } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("empty_pool");
  });
  it("does not relax an empty discipline constraint", () => {
    const result = executeIdentityCompassAction("left", { ...params(), leftTarget: { ...DEFAULT_SIDE_TARGET, discipline: "biology" } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("empty_pool");
  });
  it("Drift respects locks and count while ignoring source, discipline and tier constraints", () => {
    const result = executeIdentityCompassAction("drift", { ...params(["a", "c", "d"], [...current, concept("outside-source", "biology")]), rightTarget: { ...DEFAULT_SIDE_TARGET, discipline: "music", level: "specialized", branchTargetKey: "empty-source" }, branchConceptResolver: () => new Set<string>() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts).toHaveLength(4);
    expect(result.concepts[0].id).toBe("a");
    expect(result.concepts[1].id).toBe("outside-source");
    expect(result.concepts[2].id).toBe("c");
    expect(result.concepts[3].id).toBe("d");
    expect(result.nextRightTarget.level).toBe("specialized");
  });
  it("deepens unlocked extras even when A1 and B1 are both locked", () => {
    const result = executeIdentityCompassAction("deepen", params(["a", "b"], [...current, concept("new1", "physics-astronomy", "advanced"), concept("new2", "physics-astronomy", "advanced")]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts.slice(0, 2)).toEqual(current.slice(0, 2));
    expect(result.concepts.slice(2).every((c) => c.difficulty === "advanced")).toBe(true);
    expect(result.nextLeftTarget.level).toBe("advanced");
  });
  it("broadens unlocked extras across actual available hierarchy levels", () => {
    const all = [...current, concept("new1"), concept("new2")];
    const input = { ...params(["a", "b"], all), currentConcepts: current.map((c) => ({ ...c, difficulty: "advanced" as const })) };
    const result = executeIdentityCompassAction("broaden", input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concepts.slice(2).every((c) => c.difficulty === "foundational")).toBe(true);
    expect(result.concepts[0].id).toBe("a");
  });
  it.each(["broaden", "deepen"] as const)("reports an actual hierarchy boundary for %s", (action) => {
    const result = executeIdentityCompassAction(action, params());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe(action === "broaden" ? "boundary_top" : "boundary_bottom");
  });
  it("never mutates parent concepts, target objects, identities or locks", () => {
    const input = params(["a", "c"]);
    const before = JSON.stringify({ concepts: input.currentConcepts, left: input.leftTarget, right: input.rightTarget, identities: [...input.identities], locks: [...input.lockedConceptIds] });
    executeIdentityCompassAction("explore", input);
    expect(JSON.stringify({ concepts: input.currentConcepts, left: input.leftTarget, right: input.rightTarget, identities: [...input.identities], locks: [...input.lockedConceptIds] })).toBe(before);
  });
  it("fails safely on a duplicate current configuration", () => {
    const result = executeIdentityCompassAction("explore", { ...params(), currentConcepts: [current[0], current[0]] });
    expect(result.ok).toBe(false);
  });
});
