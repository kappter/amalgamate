import { describe, expect, it } from "vitest";
import {
  ACOUSTIC_CUE_DESCRIPTORS,
  getVisualCueForSound,
  loadAudioEnabledPreference,
  playAcousticSignature,
} from "./acousticSignatures";

describe("acousticSignatures (B03)", () => {
  it("defaults audio preference to OFF", () => {
    expect(loadAudioEnabledPreference()).toBe(false);
  });

  it("provides distinct visual equivalents for all three intellectual acoustic cues", () => {
    expect(getVisualCueForSound("silent")).toBeNull();
    expect(getVisualCueForSound("recognition")?.label).toBe("Recognition");
    expect(getVisualCueForSound("convergence")?.label).toBe("Convergence");
    expect(getVisualCueForSound("birth")?.label).toBe("Conceptual Birth");
    expect(Object.keys(ACOUSTIC_CUE_DESCRIPTORS)).toEqual([
      "recognition",
      "convergence",
      "birth",
    ]);
  });

  it("never plays when silent or when audio is disabled", async () => {
    expect(await playAcousticSignature("silent", { enabled: true })).toBe(false);
    expect(await playAcousticSignature("birth", { enabled: false })).toBe(false);
  });
});
