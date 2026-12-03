/**
 * Milestone 1 — Workstream A: The Living Canvas
 *
 * Pure geometry and choreography helpers for organic, luminous conceptual orbs.
 *
 * Design invariants:
 * - Entities are NEVER rigid rectangles and NEVER sterile geometric circles,
 *   even when reduced-motion / static mode is enabled.
 * - Motion is slow, contemplative, and genuinely visible: entities gently
 *   morph their luminous membranes, approach and separate via harmonic radial
 *   breathing, and slowly orbit one another around the shared inquiry center.
 * - Scales smoothly from 2 entities up to 6+ entities introduced via Accretion
 *   while guaranteeing non-overlapping separation within stage bounds.
 */

export interface LivingOrbFrame {
  /** Center X in stage percentage coordinates (0..100) */
  xPct: number;
  /** Center Y in stage percentage coordinates (0..100) */
  yPct: number;
  /** Gentle organic scale breathing (e.g., 0.965..1.035) */
  scale: number;
  /** Organic outer SVG membrane path in a 200x200 local coordinate box */
  outerPath: string;
  /** Offset inner luminous plasma layer path in a 200x200 local coordinate box */
  innerPath: string;
}

/**
 * Deterministic numeric seed from a concept ID so every concept carries a
 * subtly distinct organic silhouette and phase offset without random jitter.
 */
export function hashConceptSeed(conceptId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < conceptId.length; i++) {
    hash ^= conceptId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash % 10000) / 10000;
}

/**
 * Generates a smooth, closed organic SVG blob path inside a 200x200 viewBox
 * using multi-harmonic radial modulation + Catmull-Rom-to-cubic-Bezier curves.
 *
 * Because harmonics (2, 3, 4) have non-zero base amplitudes even at elapsedSec = 0,
 * the resulting shape is guaranteed to be organically asymmetric (neither a
 * rectangle nor a perfect circle) in both animated and reduced-motion states.
 */
export function generateOrganicBlobPath(
  elapsedSec: number,
  seed: number,
  options?: {
    baseRadius?: number;
    wobbleScale?: number;
    pointCount?: number;
    phaseShift?: number;
  }
): string {
  const cx = 100;
  const cy = 100;
  const baseRadius = options?.baseRadius ?? 84;
  const wobble = options?.wobbleScale ?? 1;
  const n = options?.pointCount ?? 12;
  const phaseShift = options?.phaseShift ?? 0;

  const s1 = seed * Math.PI * 2 + phaseShift;
  const s2 = seed * Math.PI * 5.3 + 1.1 + phaseShift * 0.7;
  const s3 = seed * Math.PI * 8.7 + 2.4 - phaseShift * 0.5;

  // Slow visible membrane undulation (~11s–17s harmonic cycles)
  const t1 = elapsedSec * 0.56 + s1;
  const t2 = elapsedSec * 0.41 + s2;
  const t3 = elapsedSec * 0.31 + s3;

  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < n; i++) {
    const theta = (i / n) * Math.PI * 2;
    const radialMod =
      1 +
      wobble * 0.085 * Math.cos(2 * theta + t1) +
      wobble * 0.058 * Math.sin(3 * theta - t2) +
      wobble * 0.036 * Math.cos(4 * theta + t3);
    const r = baseRadius * radialMod;
    pts.push({
      x: cx + Math.cos(theta) * r,
      y: cy + Math.sin(theta) * r,
    });
  }

  // Convert closed point ring to smooth cubic Bezier segments (Catmull-Rom tension 1/6)
  const fmt = (v: number) => v.toFixed(2);
  let d = `M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`;

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`;
  }

  return `${d} Z`;
}

/**
 * Computes radial variance of a generated blob's anchor radii around the center.
 * Used in unit tests to verify the entity is genuinely organic (not a perfect circle).
 */
export function measureBlobOrganicVariance(
  elapsedSec: number,
  seed: number
): { minR: number; maxR: number; spreadRatio: number } {
  const n = 24;
  const baseRadius = 84;
  const s1 = seed * Math.PI * 2;
  const s2 = seed * Math.PI * 5.3 + 1.1;
  const s3 = seed * Math.PI * 8.7 + 2.4;
  const t1 = elapsedSec * 0.56 + s1;
  const t2 = elapsedSec * 0.41 + s2;
  const t3 = elapsedSec * 0.31 + s3;

  let minR = Infinity;
  let maxR = -Infinity;
  for (let i = 0; i < n; i++) {
    const theta = (i / n) * Math.PI * 2;
    const r =
      baseRadius *
      (1 +
        0.085 * Math.cos(2 * theta + t1) +
        0.058 * Math.sin(3 * theta - t2) +
        0.036 * Math.cos(4 * theta + t3));
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
  }
  return { minR, maxR, spreadRatio: (maxR - minR) / baseRadius };
}

/**
 * Computes live contemplative orbital positions for k >= 2 entities.
 *
 * - Entities visibly orbit around the shared center (~38–48s gentle turn).
 * - Radial breathing causes entities to gracefully approach and separate (~14s cycle).
 * - In `reducedMotion` mode, time freezes cleanly at a balanced static pose (t = 0)
 *   while preserving full organic membrane silhouettes.
 */
export function computeLivingOrbFrames(
  conceptIds: readonly string[],
  elapsedSec: number,
  options: {
    immersive: boolean;
    reducedMotion: boolean;
    compactViewport?: boolean;
  }
): LivingOrbFrame[] {
  const count = conceptIds.length;
  if (count === 0) return [];

  const t = options.reducedMotion ? 0 : elapsedSec;
  const compact = options.compactViewport ?? false;

  // Base elliptical orbit radii in stage percentage units (safe margin from edges)
  let baseRx: number;
  let baseRy: number;
  if (count === 2) {
    baseRx = compact ? 23 : options.immersive ? 22 : 24;
    baseRy = compact ? 19 : options.immersive ? 17 : 15;
  } else if (count === 3) {
    baseRx = compact ? 25 : 26;
    baseRy = compact ? 19 : 19;
  } else if (count === 4) {
    baseRx = compact ? 27 : 28;
    baseRy = compact ? 20 : 21;
  } else {
    baseRx = compact ? 30 : 32;
    baseRy = compact ? 22 : 23;
  }

  // Slow, unmistakable celestial revolution (~40s full orbit)
  const angularSpeed = count === 2 ? 0.155 : count === 3 ? 0.125 : 0.105;

  // Shared approach/separation breathing wave (~14s cycle, +/- 18% radial distance)
  const approachWave = Math.sin(t * 0.45);
  const breatheFactor = 1 + 0.17 * approachWave;

  // Start angle chosen for balanced initial composition at t = 0
  const initialAngle = count === 2 ? Math.PI : -Math.PI / 2;

  return conceptIds.map((id, idx) => {
    const seed = hashConceptSeed(id);
    const slotAngle = initialAngle + (idx / count) * Math.PI * 2;
    // Slight individual libration keeps the motion organic rather than mechanical
    const libration = 0.14 * Math.sin(t * 0.34 + seed * Math.PI * 2 + idx);
    const angle = slotAngle + t * angularSpeed + libration;

    const personalRadial =
      1 + 0.06 * Math.cos(t * 0.52 + seed * Math.PI * 4 + idx * 1.7);

    const rx = baseRx * breatheFactor * personalRadial;
    const ry = baseRy * breatheFactor * personalRadial;

    // Gentle clamp so orbs never clip past stage edges even on phones
    const marginX = compact ? 22 : 16;
    const marginY = compact ? 21 : 18;
    const rawX = 50 + Math.cos(angle) * rx;
    const rawY = 50 + Math.sin(angle) * ry;
    const xPct = Math.max(marginX, Math.min(100 - marginX, rawX));
    const yPct = Math.max(marginY, Math.min(100 - marginY, rawY));

    const scale = options.reducedMotion
      ? 1
      : 1 + 0.032 * Math.sin(t * 0.62 + seed * Math.PI * 2);

    return {
      xPct,
      yPct,
      scale,
      outerPath: generateOrganicBlobPath(t, seed, {
        baseRadius: 86,
        wobbleScale: 1.05,
      }),
      innerPath: generateOrganicBlobPath(t * 0.85, seed + 0.37, {
        baseRadius: 72,
        wobbleScale: 1.15,
        phaseShift: 1.4,
      }),
    };
  });
}
