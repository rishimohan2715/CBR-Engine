/**
 * Tone-curve math: control points -> 256-entry lookup table.
 *
 * Uses Fritsch–Carlson monotone cubic interpolation — the standard choice for
 * photo tone curves because it passes exactly through every control point and
 * never overshoots/oscillates between them (a plain Catmull-Rom or natural
 * cubic spline can dip below 0 or ring around steep points).
 *
 * Pure and dependency-free: shared by the SVG curve editor (path preview),
 * the WebGL renderer (uploaded as a 256x1 LUT texture), and unit tests.
 */

import type { CurvePoint } from "./types";

/** Sorts, de-duplicates x, and clamps points into the 0..255 domain. */
export function normalizePoints(points: CurvePoint[]): CurvePoint[] {
  const clamped = points.map((p) => ({
    x: Math.min(255, Math.max(0, p.x)),
    y: Math.min(255, Math.max(0, p.y)),
  }));
  clamped.sort((a, b) => a.x - b.x);
  // Drop points that collide on x (keep the later one), then pin endpoints.
  const unique: CurvePoint[] = [];
  for (const p of clamped) {
    const last = unique[unique.length - 1];
    if (last && Math.abs(last.x - p.x) < 1) unique[unique.length - 1] = p;
    else unique.push(p);
  }
  if (unique.length === 0) return [{ x: 0, y: 0 }, { x: 255, y: 255 }];
  if (unique.length === 1) {
    const only = unique[0]!;
    return [{ x: 0, y: only.y }, { x: 255, y: only.y }];
  }
  return unique;
}

/**
 * Evaluate the monotone cubic through `points` at each of the 256 input
 * levels. Returns output levels 0..255 (Uint8ClampedArray does the rounding
 * and clamping for free).
 */
export function buildCurveLut(rawPoints: CurvePoint[]): Uint8ClampedArray {
  const points = normalizePoints(rawPoints);
  const n = points.length;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);

  // Fritsch–Carlson tangent computation.
  const dx: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = xs[i + 1]! - xs[i]!;
    dx.push(dxi);
    slopes.push((ys[i + 1]! - ys[i]!) / dxi);
  }
  const tangents: number[] = [slopes[0] ?? 0];
  for (let i = 1; i < n - 1; i++) {
    const s0 = slopes[i - 1]!;
    const s1 = slopes[i]!;
    if (s0 * s1 <= 0) {
      tangents.push(0);
    } else {
      // Weighted harmonic mean keeps the curve monotone through the point.
      const w1 = 2 * dx[i]! + dx[i - 1]!;
      const w2 = dx[i]! + 2 * dx[i - 1]!;
      tangents.push((w1 + w2) / (w1 / s0 + w2 / s1));
    }
  }
  tangents.push(slopes[n - 2] ?? 0);

  const lut = new Uint8ClampedArray(256);
  let seg = 0;
  for (let x = 0; x < 256; x++) {
    if (x <= xs[0]!) {
      lut[x] = ys[0]!;
      continue;
    }
    if (x >= xs[n - 1]!) {
      lut[x] = ys[n - 1]!;
      continue;
    }
    while (seg < n - 2 && x > xs[seg + 1]!) seg++;
    const h = dx[seg]!;
    const t = (x - xs[seg]!) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    // Cubic Hermite basis.
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    lut[x] =
      h00 * ys[seg]! +
      h10 * h * tangents[seg]! +
      h01 * ys[seg + 1]! +
      h11 * h * tangents[seg + 1]!;
  }
  return lut;
}

/** True when the points describe the identity diagonal (no remapping). */
export function isIdentityCurve(points: CurvePoint[]): boolean {
  const norm = normalizePoints(points);
  return norm.every((p) => Math.abs(p.x - p.y) < 0.5);
}
