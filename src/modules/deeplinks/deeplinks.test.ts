import { describe, expect, it } from "vitest";
import {
  buildLocalConfigDeepLink,
  buildSharedAmalgamationDeepLink,
  parseObservatoryDeepLink,
  pushReturnSnapshot,
} from "./index";

describe("deeplinks (B01 & B03)", () => {
  const U_ID = "11111111-1111-4111-8111-111111111111";
  const A_ID = "22222222-2222-4222-8222-222222222222";

  it("builds and parses GitHub Pages base-path-compatible shared amalgamation links", () => {
    const urlStr = buildSharedAmalgamationDeepLink(
      "https://kappter.github.io/amalgamate/?invite=stale",
      U_ID,
      A_ID
    );
    const parsedUrl = new URL(urlStr);
    expect(parsedUrl.pathname).toBe("/amalgamate/");
    expect(parsedUrl.searchParams.has("invite")).toBe(false);

    const link = parseObservatoryDeepLink(parsedUrl.search);
    expect(link).toEqual({
      kind: "shared_amalgamation",
      universeId: U_ID,
      amalgamationId: A_ID,
    });
  });

  it("rejects malformed UUIDs in deep links and supports local canonical links", () => {
    expect(parseObservatoryDeepLink("?u=not-a-uuid&a=bad")).toBeNull();
    const localUrl = buildLocalConfigDeepLink(
      "https://kappter.github.io/amalgamate/",
      "concept_a::concept_b"
    );
    expect(parseObservatoryDeepLink(new URL(localUrl).search)).toEqual({
      kind: "local_config",
      canonicalKey: "concept_a::concept_b",
    });
  });

  it("preserves previous encounter drafts on a bounded return stack", () => {
    const s1 = {
      amalgamationId: "amalg_1",
      versionId: "ver_1",
      selectedConceptId: "c1",
      conceptionNoteDraft: "Unfinished reflection on harmonic damping",
      label: "Resonance × Counterpoint",
      savedAt: "2026-12-05T10:00:00Z",
    };
    const next = pushReturnSnapshot([], s1);
    expect(next).toHaveLength(1);
    expect(next[0].conceptionNoteDraft).toContain("harmonic damping");

    // Pushing same version updates draft in place instead of duplicating
    const updated = pushReturnSnapshot(next, {
      ...s1,
      conceptionNoteDraft: "Updated reflection",
    });
    expect(updated).toHaveLength(1);
    expect(updated[0].conceptionNoteDraft).toBe("Updated reflection");
  });
});
