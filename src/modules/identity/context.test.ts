import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmalgamatorProvider, useAmalgamator, type AmalgamatorContextValue } from "../../contexts/AmalgamatorContext";
import { createRootEncounter } from "../lineage";
import { getAllAvailableConcepts } from "../concept-banks";
import { createEmptyUniverseState, STORAGE_KEY } from "../persistence";
import { identityPreferenceStorageKey, DEFAULT_CHANNEL_PALETTE } from "./preferences";
import { resolveConstituentIdentities, withConstituentIdentities } from "./model";

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("../../contexts/AuthUniverseContext", () => ({ useAuthUniverse: () => ({ user: auth.user, activeUniverse: null, universeBornConcepts: [], sharedConceptBanks: [], sharedImportedConcepts: [], sharedBranchCoverage: [] }) }));
afterEach(() => { vi.unstubAllGlobals(); auth.user = null; });

function renderProvider(initial?: string, preferences?: { scope: string; value: unknown }, denyStorage = false) {
  const data = new Map<string, string>();
  if (initial) data.set(STORAGE_KEY, initial);
  if (preferences) data.set(identityPreferenceStorageKey(preferences.scope), JSON.stringify(preferences.value));
  const localStorage = { getItem: (key: string) => { if (denyStorage) throw new Error("denied"); return data.get(key) ?? null; }, setItem: (key: string, value: string) => { if (denyStorage) throw new Error("quota"); data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
  vi.stubGlobal("window", { localStorage });
  let api: AmalgamatorContextValue | undefined;
  function Consumer() { api = useAmalgamator(); return React.createElement("span", null, api.channelPalette.A); }
  renderToStaticMarkup(React.createElement(AmalgamatorProvider, null, React.createElement(Consumer)));
  return { api: api!, data };
}
function historicalState(recorded = false) {
  const concepts = getAllAvailableConcepts([]).slice(0, 3);
  const pair = createRootEncounter({ conceptIds: concepts.map((c) => c.id), mode: "random", versionId: "context-root" });
  const version = recorded ? withConstituentIdentities(pair.version, { catalog: new Map(concepts.map((c) => [c.id, c])) }) : pair.version;
  const state = { ...createEmptyUniverseState(), amalgamations: [pair.amalgamation], versions: [version], activeAmalgamationId: pair.amalgamation.id, activeVersionId: version.id };
  return { state, version, concepts };
}

describe("M1.4 context identity API hydration", () => {
  it("exposes exact requested API and records identity snapshots on a clean boot", () => {
    const { api } = renderProvider();
    expect(api.activeConstituentIdentities).toBeInstanceOf(Map);
    expect(api.lockedConceptIds).toBeInstanceOf(Set);
    expect(api.toggleConstituentLock).toBeTypeOf("function");
    expect(api.setChannelColor).toBeTypeOf("function");
    expect(api.resetChannelPalette).toBeTypeOf("function");
    expect(api.channelPalette).toEqual(DEFAULT_CHANNEL_PALETTE);
    expect(api.identityStorageWarning).toBeNull();
    expect(api.activeVersion?.constituents.every((c) => c.identity?.provenance.known)).toBe(true);
  });
  it("does not rewrite historical missing metadata on hydration", () => {
    const { state, version } = historicalState();
    const { api } = renderProvider(JSON.stringify(state));
    expect(api.activeVersion?.constituents.every((c) => !c.identity)).toBe(true);
    expect([...api.activeConstituentIdentities.values()].every((i) => !i.provenance.known)).toBe(true);
    expect(api.activeVersion?.canonicalConceptKey).toBe(version.canonicalConceptKey);
  });
  it("hydrates multiple membership locks and synchronizes foundational target flags", () => {
    const { state, version } = historicalState(true);
    const identities = resolveConstituentIdentities(version);
    const allMemberships = [...identities.values()].map((i) => i.id);
    const { api } = renderProvider(JSON.stringify(state), { scope: "local-participant", value: { channelPalette: { A: "#123456", B: "#654321" }, lockedMembershipIds: allMemberships } });
    expect(api.lockedConceptIds.size).toBe(3);
    expect(api.leftTarget.locked).toBe(true);
    expect(api.rightTarget.locked).toBe(true);
    expect(api.channelPalette).toEqual({ A: "#123456", B: "#654321" });
    expect(api.activeVersion).toEqual(version);
  });
  it("returns an honest no-op for fully locked context Compass actions including Drift", () => {
    const { state, version } = historicalState(true);
    const membershipIds = [...resolveConstituentIdentities(version).values()].map((i) => i.id);
    const { api } = renderProvider(JSON.stringify(state), { scope: "local-participant", value: { lockedMembershipIds: membershipIds } });
    for (const action of ["left", "right", "explore", "broaden", "deepen", "drift"] as const) {
      const result = api.runCompassAction(action);
      expect(result.ok).toBe(false);
      expect(result.version).toBeNull();
      expect(result.visitKey).toBeNull();
    }
    expect(api.activeVersion).toEqual(version);
  });
  it("returns existing-concept accretion with fresh A ordinal while all parents are locked", () => {
    const { state, version } = historicalState(true);
    const memberships = [...resolveConstituentIdentities(version).values()];
    const { api } = renderProvider(JSON.stringify(state), { scope: "local-participant", value: { lockedMembershipIds: memberships.map((i) => i.id) } });
    const before = JSON.stringify(api.activeVersion);
    const newConcept = getAllAvailableConcepts([])[3];
    const child = api.accreteExistingConcept({ conceptId: newConcept.id, rationale: "Preserve the parent" });
    expect(child?.constituents).toHaveLength(4);
    expect(child?.parentVersionId).toBe(version.id);
    expect(child?.constituents[3].identity?.label).toBe("A3");
    expect(child?.constituents[3].identity?.provenance.known).toBe(true);
    expect(child?.constituents.slice(0, 3).map((c) => c.identity)).toEqual(version.constituents.map((c) => c.identity));
    expect(JSON.stringify(api.activeVersion)).toBe(before);
    expect(api.lockedConceptIds.size).toBe(3);
  });
  it("returns authored accretion with its own true origin and preserves parent memberships", () => {
    const { state, version } = historicalState(true);
    const { api } = renderProvider(JSON.stringify(state));
    const authored = api.accreteCustomConcept({ name: "New local concept", definition: "A local proposal for testing." });
    expect(authored?.version.constituents).toHaveLength(4);
    expect(authored?.version.parentVersionId).toBe(version.id);
    expect(authored?.version.constituents[3].identity?.label).toBe("A3");
    expect(authored?.version.constituents[3].identity?.provenance).toMatchObject({ known: true, bankId: authored?.concept.bankId });
    expect(authored?.version.constituents.slice(0, 3).map((c) => c.identity)).toEqual(version.constituents.map((c) => c.identity));
  });
  it("scopes identity preferences to the authenticated participant, not local history or universe", () => {
    auth.user = { id: "alice" };
    const { api } = renderProvider(undefined, { scope: "alice", value: { channelPalette: { A: "#012345", B: "#543210" }, lockedMembershipIds: [] } });
    expect(api.channelPalette.A).toBe("#012345");
    auth.user = { id: "bob" };
    const other = renderProvider(undefined, { scope: "alice", value: { channelPalette: { A: "#012345", B: "#543210" } } });
    expect(other.api.channelPalette).toEqual(DEFAULT_CHANNEL_PALETTE);
  });
  it("handles denied browser identity storage gracefully", () => {
    const { api } = renderProvider(undefined, undefined, true);
    expect(api.identityStorageWarning).toMatch(/Local identity preferences/);
    expect(api.channelPalette).toEqual(DEFAULT_CHANNEL_PALETTE);
    expect(api.activeConstituentIdentities.size).toBe(2);
  });
  it("keeps malformed historical optional metadata in storage but resolves safe UI identities", () => {
    const { state } = historicalState();
    const raw = JSON.parse(JSON.stringify(state));
    raw.versions[0].constituents[0].identity = { nonsense: "preserved" };
    const { api } = renderProvider(JSON.stringify(raw));
    expect(api.activeVersion?.constituents[0].identity).toEqual({ nonsense: "preserved" });
    expect(api.activeConstituentIdentities.size).toBe(3);
    expect([...api.activeConstituentIdentities.values()].every((i) => i.label.match(/^[AB]\d+$/))).toBe(true);
  });
});
