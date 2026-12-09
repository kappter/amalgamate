import { describe, expect, it } from "vitest";
import { CHANNEL_PALETTE_NAME, DEFAULT_CHANNEL_PALETTE, IDENTITY_STORAGE_WARNING, channelColorVariation, identityPreferenceStorageKey, loadIdentityPreferences, normalizeChannelColor, normalizeIdentityPreferences, saveIdentityPreferences, toggleMembershipLock, type PreferenceStorage } from "./preferences";

function memoryStorage(): PreferenceStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } };
}

describe("M1.4 local participant identity preferences", () => {
  it("defaults to Skyline Genesis without changing any encounter data", () => {
    expect(CHANNEL_PALETTE_NAME).toBe("Skyline Genesis");
    expect(loadIdentityPreferences("local-participant", memoryStorage())).toEqual({ preferences: { channelPalette: { A: "#528FE5", B: "#D5AB49" }, lockedMembershipIds: [] }, warning: null });
  });
  it("persists colors and membership locks for a participant", () => {
    const storage = memoryStorage();
    const preferences = { channelPalette: { A: "#abcdef", B: "#111111" }, lockedMembershipIds: ["membership-1", "membership-2"] };
    expect(saveIdentityPreferences("alice", preferences, storage)).toBeNull();
    expect(loadIdentityPreferences("alice", storage).preferences).toEqual({ ...preferences, channelPalette: { A: "#ABCDEF", B: "#111111" } });
    expect(storage.data.size).toBe(1);
  });
  it("isolates registered, guest and local participant preferences", () => {
    const storage = memoryStorage();
    saveIdentityPreferences("alice", { channelPalette: { A: "#123456", B: "#654321" }, lockedMembershipIds: ["a"] }, storage);
    saveIdentityPreferences("guest-uuid", { channelPalette: { ...DEFAULT_CHANNEL_PALETTE }, lockedMembershipIds: ["g"] }, storage);
    expect(loadIdentityPreferences("bob", storage).preferences.lockedMembershipIds).toEqual([]);
    expect(loadIdentityPreferences("local-participant", storage).preferences.channelPalette).toEqual(DEFAULT_CHANNEL_PALETTE);
    expect(loadIdentityPreferences("guest-uuid", storage).preferences.lockedMembershipIds).toEqual(["g"]);
    expect(identityPreferenceStorageKey("alice")).not.toBe(identityPreferenceStorageKey("bob"));
    expect(identityPreferenceStorageKey("a:b")).not.toBe(identityPreferenceStorageKey("a%3Ab"));
  });
  it("supports individual lock, multiple locks and unlock without mutating preferences", () => {
    const initial = normalizeIdentityPreferences(null);
    const first = toggleMembershipLock(initial, "m1");
    const both = toggleMembershipLock(first, "m2");
    expect(both.lockedMembershipIds).toEqual(["m1", "m2"]);
    expect(toggleMembershipLock(both, "m1").lockedMembershipIds).toEqual(["m2"]);
    expect(initial.lockedMembershipIds).toEqual([]);
    expect(first.lockedMembershipIds).toEqual(["m1"]);
  });
  it("scopes a lock to membership, not every occurrence of the canonical concept", () => {
    const preferences = toggleMembershipLock(normalizeIdentityPreferences(null), "membership:root:concept");
    expect(preferences.lockedMembershipIds).not.toContain("membership:another-root:concept");
  });
  it.each([null, [], 42, "string", {}])("normalizes malformed preferences %j", (value) => {
    expect(normalizeIdentityPreferences(value)).toEqual({ channelPalette: { ...DEFAULT_CHANNEL_PALETTE }, lockedMembershipIds: [] });
  });
  it("normalizes malformed fields independently and deduplicates valid locks", () => {
    const preferences = normalizeIdentityPreferences({ channelPalette: { A: " #aa00bb ", B: "javascript:bad" }, lockedMembershipIds: ["m1", "m1", 42, "", null, "m2"] });
    expect(preferences).toEqual({ channelPalette: { A: "#AA00BB", B: DEFAULT_CHANNEL_PALETTE.B }, lockedMembershipIds: ["m1", "m2"] });
  });
  it.each(["#abc", "red", "#abcd00ff", "#gggggg", "url(https://bad)", null, 42])("rejects invalid palette color %j", (value) => {
    expect(normalizeChannelColor(value)).toBeNull();
  });
  it("handles malformed persisted JSON with defaults and an explicit warning", () => {
    const storage = memoryStorage();
    storage.data.set(identityPreferenceStorageKey("alice"), "{bad");
    expect(loadIdentityPreferences("alice", storage).warning).toBe(IDENTITY_STORAGE_WARNING);
    expect(loadIdentityPreferences("alice", storage).preferences.channelPalette).toEqual(DEFAULT_CHANNEL_PALETTE);
  });
  it("handles denied storage reads and quota write errors without throwing", () => {
    const storage: PreferenceStorage = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("quota"); } };
    expect(loadIdentityPreferences("alice", storage).warning).toBe(IDENTITY_STORAGE_WARNING);
    const inMemory = toggleMembershipLock(normalizeIdentityPreferences(null), "m1");
    expect(saveIdentityPreferences("alice", inMemory, storage)).toBe(IDENTITY_STORAGE_WARNING);
    expect(inMemory.lockedMembershipIds).toEqual(["m1"]);
  });
  it("allows palette reset without resetting individual locks", () => {
    const storage = memoryStorage();
    const preferences = { channelPalette: { A: "#000000", B: "#FFFFFF" }, lockedMembershipIds: ["m1", "m2"] };
    saveIdentityPreferences("alice", { ...preferences, channelPalette: { ...DEFAULT_CHANNEL_PALETTE } }, storage);
    expect(loadIdentityPreferences("alice", storage).preferences.lockedMembershipIds).toEqual(["m1", "m2"]);
  });
  it("makes stable same-channel shades by ordinal, not motion/layout/order", () => {
    expect(channelColorVariation("#528fe5", 1)).toBe("#528FE5");
    expect(channelColorVariation("#528FE5", 2)).not.toBe(channelColorVariation("#528FE5", 3));
    const before = [1, 2, 3, 4, 5, 6, 7, 8].map((ordinal) => channelColorVariation("#528FE5", ordinal));
    const after = [8, 1, 7, 2, 6, 3, 5, 4].map((ordinal) => channelColorVariation("#528FE5", ordinal));
    expect([...before].sort()).toEqual([...after].sort());
    expect(before.every((color) => /^#[0-9A-F]{6}$/.test(color))).toBe(true);
  });
  it("handles identical palette colors and invalid ordinals without changing identity", () => {
    expect(channelColorVariation("#D5AB49", 1)).toBe(channelColorVariation("#D5AB49", 1));
    expect(channelColorVariation("bad", -1)).toBe(DEFAULT_CHANNEL_PALETTE.A);
    expect(channelColorVariation("#123456", NaN)).toBe("#123456");
  });
});
