import { describe, expect, it } from "vitest";
import { branchConfigurationByAccretion, canonicalizeConceptIds, createRootEncounter } from "../lineage";
import { DEFAULT_SIDE_TARGET } from "../exploration";
import type { AmalgamationVersion, Concept } from "../types";
import type { ImportedConceptBankRecord } from "../seed-engine";
import { captureConstituentProvenance, foundationalConceptId, provenanceText, resolveConstituentIdentities, validateConstituentIdentity, withConstituentIdentities, type ConstituentIdentity } from "./model";
import { channelColorVariation } from "./preferences";

const concept = (id: string): Concept => ({ id, name: id, definition: id, discipline: "physics-astronomy", subtopic: "", difficulty: "foundational", source: "seed", bankId: "original-bank", bankVersion: "1", version: 1 });
const catalog = new Map(["a", "b", "c", "d", "e"].map((id) => [id, concept(id)]));
const root = (ids = ["a", "b"]): AmalgamationVersion => createRootEncounter({ conceptIds: ids, mode: "random", versionId: "root", amalgamationId: "lineage", now: "2026-12-09" }).version;
const bank = (id: string, name: string, version: string): ImportedConceptBankRecord => ({
  id, bankName: name, versionLabel: version, status: "active", nodes: [{ nodeKey: "branch", name: "Branch", pathLabels: [name, "Branch"] }],
  branchConceptIdsByNodeKey: { branch: ["a", "c"], __all__: ["a", "c"] },
} as unknown as ImportedConceptBankRecord);
const target = (id: string) => ({ ...DEFAULT_SIDE_TARGET, branchTargetKey: `${id}::branch`, branchLabel: "Branch" });

 describe("M1.4 constituent identities", () => {
  it("captures A1/B1 at new root creation", () => {
    const version = withConstituentIdentities(root(), { catalog });
    const ids = resolveConstituentIdentities(version);
    expect(ids.get("a")?.label).toBe("A1");
    expect(ids.get("b")?.label).toBe("B1");
    expect(ids.get("a")?.provenance).toMatchObject({ known: true, bankId: "original-bank", bankVersion: "1" });
  });
  it("keeps recorded identities independent of array ordering and movement", () => {
    const version = withConstituentIdentities(root(["a", "b", "c", "d"]), { catalog });
    const original = resolveConstituentIdentities(version);
    const moved = { ...version, constituents: [...version.constituents].reverse() };
    expect([...resolveConstituentIdentities(moved)].sort()).toEqual([...original].sort());
    for (const [id, identity] of original) expect(resolveConstituentIdentities(moved).get(id)?.id).toBe(identity.id);
  });
  it("derives missing historical root identities deterministically without claiming source", () => {
    const version = root(["d", "a", "c", "b"]);
    const original = resolveConstituentIdentities(version);
    const reversed = resolveConstituentIdentities({ ...version, constituents: [...version.constituents].reverse() });
    expect([...original].sort()).toEqual([...reversed].sort());
    expect(original.get("a")?.label).toBe("A1");
    expect(original.get("b")?.label).toBe("B1");
    for (const identity of original.values()) expect(identity.provenance).toEqual({ known: false });
  });
  it("carries the same membership across historical ancestry and sibling branches", () => {
    const parent = root(["b", "a"]);
    const child = branchConfigurationByAccretion({ parentVersion: parent, addedConceptId: "c", existingVersionsInAmalgamation: [parent], versionId: "child" });
    const sibling = branchConfigurationByAccretion({ parentVersion: parent, addedConceptId: "d", existingVersionsInAmalgamation: [parent, child], versionId: "sibling" });
    const parentIds = resolveConstituentIdentities(parent);
    for (const descendant of [child, sibling]) {
      const ids = resolveConstituentIdentities({ ...descendant, constituents: [...descendant.constituents].reverse() }, [sibling, parent, child]);
      expect(ids.get("a")).toEqual(parentIds.get("a"));
      expect(ids.get("b")).toEqual(parentIds.get("b"));
      expect(ids.get(descendant.addedConceptId!)?.label).toBe("A2");
    }
  });
  it("captures a fresh accretion identity and preserves the immutable parent", () => {
    const parent = withConstituentIdentities(root(), { catalog });
    const before = JSON.stringify(parent);
    const raw = branchConfigurationByAccretion({ parentVersion: parent, addedConceptId: "c", existingVersionsInAmalgamation: [parent], versionId: "child" });
    const child = withConstituentIdentities(raw, { retained: resolveConstituentIdentities(parent), catalog });
    expect(child.constituents).toHaveLength(3);
    expect(child.constituents[2].identity?.label).toBe("A2");
    expect(child.constituents[2].identity?.id).not.toBe(parent.constituents[0].identity?.id);
    expect(child.constituents[0].identity).toEqual(parent.constituents[0].identity);
    expect(child.constituents[0].identity?.provenance).not.toBe(parent.constituents[0].identity?.provenance);
    expect(JSON.stringify(parent)).toBe(before);
  });
  it("keeps retained membership and unknown provenance when extending a historical parent", () => {
    const parent = root();
    const parentIds = resolveConstituentIdentities(parent);
    const raw = branchConfigurationByAccretion({ parentVersion: parent, addedConceptId: "c", existingVersionsInAmalgamation: [parent] });
    const child = withConstituentIdentities(raw, { retained: parentIds, catalog });
    expect(child.constituents[0].identity).toEqual(parentIds.get("a"));
    expect(child.constituents[0].identity?.provenance.known).toBe(false);
    expect(child.constituents[2].identity?.provenance.known).toBe(true);
  });
  it("does not overwrite an ancestral membership with contradictory child metadata", () => {
    const parent = withConstituentIdentities(root(), { catalog });
    const child = branchConfigurationByAccretion({ parentVersion: parent, addedConceptId: "c", existingVersionsInAmalgamation: [parent] });
    child.constituents[0].identity = { ...parent.constituents[0].identity!, id: "different", channel: "B", ordinal: 7, label: "B7", provenance: { known: false } };
    expect(resolveConstituentIdentities(child, [parent, child]).get("a")).toEqual(parent.constituents[0].identity);
  });
  it("terminates safely on a cyclic or missing parent", () => {
    const version = { ...root(), parentVersionId: "root" };
    expect(resolveConstituentIdentities(version, [version]).size).toBe(2);
    expect(resolveConstituentIdentities({ ...version, parentVersionId: "missing" }).size).toBe(2);
  });
  it.each([null, 42, [], {}, { id: "x", channel: "C", ordinal: 1 }, { id: "x", channel: "A", label: "A1", ordinal: -1, provenance: {} }, { id: "x", channel: "A", label: "B1", ordinal: 1, provenance: {} }])("rejects malformed identity metadata %j", (value) => {
    expect(validateConstituentIdentity(value)).toBeNull();
  });
  it("normalizes a false known source claim and strips unknown provenance", () => {
    const valid = validateConstituentIdentity({ id: "x", channel: "A", label: "A1", ordinal: 1, provenance: { known: true, bankName: "Made up" } });
    expect(valid?.provenance).toEqual({ known: false });
    expect(validateConstituentIdentity({ ...valid, provenance: { known: false, bankId: "wrong" } })?.provenance).toEqual({ known: false });
  });
  it("resolves malformed persisted metadata rather than crashing or inventing a source", () => {
    const version = root(["a", "b", "c"]);
    version.constituents[0].identity = { bad: true } as unknown as ConstituentIdentity;
    const duplicate: ConstituentIdentity = { id: "same", label: "A1", channel: "A", ordinal: 1, provenance: { known: false } };
    version.constituents[1].identity = duplicate;
    version.constituents[2].identity = duplicate;
    const ids = resolveConstituentIdentities(version);
    expect(ids.size).toBe(3);
    expect(new Set([...ids.values()].map((i) => i.id)).size).toBe(3);
    expect(new Set([...ids.values()].map((i) => i.label)).size).toBe(3);
  });
  it("uses selected bank/version provenance for canonical concepts reused by an import", () => {
    const banks = [bank("one", "First", "v1"), bank("two", "Second", "v2")];
    const p = captureConstituentProvenance(concept("a"), target("two"), banks);
    expect(p).toEqual({ known: true, bankId: "two", bankName: "Second", bankVersion: "v2", branchKey: "two::branch", branchLabel: "Second › Branch" });
    expect(concept("a").bankId).toBe("original-bank");
  });
  it("captures known whole-bank provenance for current and older map conventions", () => {
    const currentBank = bank("one", "First", "v1");
    const wholeTarget = { ...DEFAULT_SIDE_TARGET, branchTargetKey: "one::__all__" };
    expect(captureConstituentProvenance(concept("a"), wholeTarget, [currentBank])).toMatchObject({ known: true, bankId: "one", bankName: "First", bankVersion: "v1", branchKey: "one::__all__" });
    const oldBank = { ...currentBank, branchConceptIdsByNodeKey: { __bank_root__: ["a"] } };
    expect(captureConstituentProvenance(concept("a"), wholeTarget, [oldBank]).known).toBe(true);
  });
  it("reassigns a source only for new introductions without mutating retained provenance", () => {
    const banks = [bank("one", "First", "v1"), bank("two", "Second", "v2")];
    const parent = withConstituentIdentities(root(), { catalog, targets: { A: target("one"), B: DEFAULT_SIDE_TARGET }, banks });
    const snapshot = JSON.stringify(parent);
    const newVersion = withConstituentIdentities(root(["a", "b", "c"]), { catalog, retained: resolveConstituentIdentities(parent), targets: { A: target("two"), B: DEFAULT_SIDE_TARGET }, banks });
    expect(newVersion.constituents[0].identity?.provenance.bankId).toBe("one");
    expect(newVersion.constituents[2].identity?.provenance.bankId).toBe("two");
    expect(JSON.stringify(parent)).toBe(snapshot);
  });
  it("fails closed on absent, reversed or nonmatching selected source banks", () => {
    expect(captureConstituentProvenance(concept("a"), target("missing"), [])).toEqual({ known: false });
    expect(captureConstituentProvenance(concept("b"), target("one"), [bank("one", "First", "1")])).toEqual({ known: false });
    expect(captureConstituentProvenance(concept("a"), target("one"), [{ ...bank("one", "First", "1"), status: "reversed" }])).toEqual({ known: false });
  });
  it("does not infer historical provenance from a current concept catalog or selected target", () => {
    const ids = resolveConstituentIdentities(root());
    expect(ids.get("a")?.provenance).toEqual({ known: false });
    expect(provenanceText(ids.get("a")!)).toContain("unavailable");
  });
  it("formats readable provenance from captured bank and branch snapshots", () => {
    const version = withConstituentIdentities(root(), { catalog });
    expect(provenanceText(version.constituents[0].identity!)).toContain("original-bank");
    expect(provenanceText(version.constituents[0].identity!)).toContain("version 1");
  });
  it("selects A1/B1 from memberships rather than array positions and falls back after replacement", () => {
    const version = withConstituentIdentities(root(["a", "b", "c"]), { catalog });
    const ids = resolveConstituentIdentities({ ...version, constituents: [...version.constituents].reverse() });
    expect(foundationalConceptId(ids, "A")).toBe("a");
    expect(foundationalConceptId(ids, "B")).toBe("b");
    ids.delete("a");
    expect(foundationalConceptId(ids, "A")).toBe("c");
  });
  it("leaves canonical configuration IDs independent of identity and palette metadata", () => {
    const raw = root(["a", "b", "c"]);
    const identified = withConstituentIdentities(raw, { catalog });
    expect(identified.canonicalConceptKey).toBe(raw.canonicalConceptKey);
    channelColorVariation("#123456", 9);
    expect(canonicalizeConceptIds(identified.constituents.map((c) => c.conceptId))).toBe(raw.canonicalConceptKey);
    expect(identified.id).toBe(raw.id);
    expect(raw.constituents.every((c) => !c.identity)).toBe(true);
  });
});
