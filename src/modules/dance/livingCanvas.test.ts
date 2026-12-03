import { describe, expect, it } from "vitest";
import {
  computeLivingOrbFrames,
  generateOrganicBlobPath,
  measureBlobOrganicVariance,
} from "./livingCanvas";

describe("Living Canvas organic choreography (Workstream A)", () => {
  it("generates asymmetric organic silhouettes (never perfect circles or rectangles) even at t = 0", () => {
    const variance = measureBlobOrganicVariance(0, 0.42);
    // Significant organic lobe modulation (>12% radial spread) prevents circular look
    expect(variance.spreadRatio).toBeGreaterThan(0.12);
    expect(variance.maxR).toBeGreaterThan(variance.minR + 10);

    const path = generateOrganicBlobPath(0, 0.42);
    expect(path.startsWith("M ")).toBe(true);
    expect(path.includes(" C ")).toBe(true);
    expect(path.endsWith(" Z")).toBe(true);
  });

  it("visibly orbits and morphs conceptual entities over time when motion is active", () => {
    const ids = ["concept_bio_biomimicry", "concept_art_negative_space"];
    const t0 = computeLivingOrbFrames(ids, 0, {
      immersive: true,
      reducedMotion: false,
    });
    const t4 = computeLivingOrbFrames(ids, 4, {
      immersive: true,
      reducedMotion: false,
    });

    const dx = t4[0].xPct - t0[0].xPct;
    const dy = t4[0].yPct - t0[0].yPct;
    const travelPct = Math.hypot(dx, dy);

    // Must move visibly (> 4% of stage width/height within 4 seconds)
    expect(travelPct).toBeGreaterThan(4);
    // Membrane path must visibly morph over time
    expect(t4[0].outerPath).not.toBe(t0[0].outerPath);
  });

  it("gently approaches and separates entities over the breathing cycle without overlapping", () => {
    const ids = ["concept_bio_biomimicry", "concept_art_negative_space"];
    const distances: number[] = [];
    for (let sec = 0; sec <= 16; sec += 0.5) {
      const f = computeLivingOrbFrames(ids, sec, {
        immersive: true,
        reducedMotion: false,
      });
      distances.push(Math.hypot(f[1].xPct - f[0].xPct, f[1].yPct - f[0].yPct));
    }

    const minDist = Math.min(...distances);
    const maxDist = Math.max(...distances);

    // Clearly approaches and separates (> 10 percentage points of breathing amplitude)
    expect(maxDist - minDist).toBeGreaterThan(10);
    // Never collapses into collision
    expect(minDist).toBeGreaterThan(22);
  });

  it("supports 3, 4, and 5 accreted entities with clean separation inside stage bounds", () => {
    for (const count of [3, 4, 5]) {
      const ids = Array.from({ length: count }, (_, i) => `concept_${i}`);
      const frames = computeLivingOrbFrames(ids, 6.5, {
        immersive: true,
        reducedMotion: false,
      });
      expect(frames).toHaveLength(count);
      for (const frame of frames) {
        expect(frame.xPct).toBeGreaterThanOrEqual(16);
        expect(frame.xPct).toBeLessThanOrEqual(84);
        expect(frame.yPct).toBeGreaterThanOrEqual(18);
        expect(frame.yPct).toBeLessThanOrEqual(82);
      }
      // Verify all pairwise distances stay comfortably separated
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const dist = Math.hypot(
            frames[i].xPct - frames[j].xPct,
            frames[i].yPct - frames[j].yPct
          );
          expect(dist).toBeGreaterThan(20);
        }
      }
    }
  });

  it("freezes movement in reduced-motion mode while retaining organic non-rectangular paths", () => {
    const ids = ["concept_bio_biomimicry", "concept_art_negative_space"];
    const a = computeLivingOrbFrames(ids, 0, {
      immersive: true,
      reducedMotion: true,
    });
    const b = computeLivingOrbFrames(ids, 12, {
      immersive: true,
      reducedMotion: true,
    });

    expect(a[0].xPct).toBe(b[0].xPct);
    expect(a[0].yPct).toBe(b[0].yPct);
    expect(a[0].outerPath).toBe(b[0].outerPath);
    expect(a[0].outerPath.includes(" C ")).toBe(true);
  });
});
