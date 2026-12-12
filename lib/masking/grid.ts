/**
 * Shared coarse-grid sampling for every pixel-based region detector.
 *
 * All detectors work on the same downsampled grid rather than full-resolution
 * pixels: a grading mask needs smooth spatial falloff, not pixel-perfect edges,
 * and box-averaging on the way down also suppresses sensor noise and fine
 * texture (itself a weak cue for flat regions like sky and water).
 */

import type { SourceImage } from "./types";

/** Long side of the analysis/mask grid, shared by every detector. */
export const GRID_LONG_SIDE = 160;

/** Per-cell normalized colour channels, plus the derived values detectors want. */
export interface ColorGrid {
  width: number;
  height: number;
  /** 0..1 per cell. */
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  /** Rec.601 luma, 0..1. */
  lum: Float32Array;
  /** HSV saturation, 0..1. */
  sat: Float32Array;
  /** Hue in degrees, 0..360. */
  hue: Float32Array;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** A soft band: 1 inside [lo,hi], feathering to 0 across `feather` either side. */
export function band(x: number, lo: number, hi: number, feather: number): number {
  return Math.min(
    smoothstep(lo - feather, lo + feather, x),
    1 - smoothstep(hi - feather, hi + feather, x)
  );
}

/** Box-average `image` down to the shared analysis grid. */
export function buildColorGrid(
  image: SourceImage,
  longSide: number = GRID_LONG_SIDE
): ColorGrid {
  const { data, width: sw, height: sh } = image;
  const scale = Math.max(sw, sh) > longSide ? longSide / Math.max(sw, sh) : 1;
  const gw = Math.max(1, Math.round(sw * scale));
  const gh = Math.max(1, Math.round(sh * scale));
  const n = gw * gh;

  const r = new Float32Array(n);
  const g = new Float32Array(n);
  const b = new Float32Array(n);
  const lum = new Float32Array(n);
  const sat = new Float32Array(n);
  const hue = new Float32Array(n);

  const cellW = sw / gw;
  const cellH = sh / gh;

  for (let gy = 0; gy < gh; gy++) {
    const y0 = Math.floor(gy * cellH);
    const y1 = Math.max(y0 + 1, Math.floor((gy + 1) * cellH));
    for (let gx = 0; gx < gw; gx++) {
      const x0 = Math.floor(gx * cellW);
      const x1 = Math.max(x0 + 1, Math.floor((gx + 1) * cellW));

      let rs = 0, gs = 0, bs = 0, count = 0;
      for (let y = y0; y < y1 && y < sh; y++) {
        for (let x = x0; x < x1 && x < sw; x++) {
          const i = (y * sw + x) * 4;
          rs += data[i]!;
          gs += data[i + 1]!;
          bs += data[i + 2]!;
          count++;
        }
      }
      if (count === 0) continue;
      const rr = rs / count / 255;
      const gg = gs / count / 255;
      const bb = bs / count / 255;
      const idx = gy * gw + gx;
      r[idx] = rr;
      g[idx] = gg;
      b[idx] = bb;
      lum[idx] = 0.299 * rr + 0.587 * gg + 0.114 * bb;

      const max = Math.max(rr, gg, bb);
      const min = Math.min(rr, gg, bb);
      const delta = max - min;
      sat[idx] = max <= 0 ? 0 : delta / max;

      let h = 0;
      if (delta > 1e-6) {
        if (max === rr) h = 60 * (((gg - bb) / delta) % 6);
        else if (max === gg) h = 60 * ((bb - rr) / delta + 2);
        else h = 60 * ((rr - gg) / delta + 4);
      }
      hue[idx] = h < 0 ? h + 360 : h;
    }
  }

  return { width: gw, height: gh, r, g, b, lum, sat, hue };
}

/**
 * Turn per-cell scores into a finished mask, with the coverage + confidence
 * bookkeeping every detector needs.
 *
 * `plausibleRange` encodes "how much of a frame would this region realistically
 * occupy" — a detector claiming 98% of the image is far more likely broken than
 * right, and saying so is what lets the UI ask instead of silently applying it.
 */
export function finalizeMask(
  label: string,
  kind: "detected" | "tonal" | "geometric",
  score: Float32Array,
  width: number,
  height: number,
  plausibleRange: [number, number] = [0.02, 0.85]
): import("./types").RegionMask {
  const data = new Uint8Array(score.length);
  let weightSum = 0;
  let inRegion = 0;
  let inCount = 0;
  for (let i = 0; i < score.length; i++) {
    const v = clamp01(score[i]!);
    data[i] = Math.round(v * 255);
    weightSum += v;
    if (v > 0.5) {
      inRegion += v;
      inCount++;
    }
  }
  const coverage = score.length > 0 ? weightSum / score.length : 0;

  let confidence: number;
  if (kind === "geometric" || kind === "tonal") {
    // Not detected — defined. There is nothing to be uncertain about beyond
    // the region being non-empty.
    confidence = coverage > 0 ? 1 : 0;
  } else {
    const [lo, hi] = plausibleRange;
    const plausibility =
      coverage <= 0 ? 0 : smoothstep(0, lo, coverage) * (1 - smoothstep(hi, 1, coverage));
    const meanScore = inCount > 0 ? inRegion / inCount : 0;
    confidence = clamp01(plausibility * meanScore);
  }

  return { label, kind, data, width, height, coverage, confidence };
}
