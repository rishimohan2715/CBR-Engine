/**
 * On-device sky detection — a `MaskSource` with zero model download.
 *
 * Sky is the single most tractable region for classical vision, because it has
 * four strong, cheap, independent cues that almost nothing else in a photo has
 * all at once:
 *
 *   1. It is BRIGHT relative to the scene.
 *   2. It is either BLUE-LEANING (blue > red) or very bright and NEARLY
 *      ACHROMATIC (overcast / blown white sky).
 *   3. It is ANCHORED TO THE TOP of the frame.
 *   4. It is CONTIGUOUS downward from the top — it does not reappear below the
 *      horizon.
 *
 * Cue 4 is what makes this robust rather than a naive "bright and blue" filter:
 * a white shirt, a bright road, or a blue car lower in the frame all satisfy
 * (1) and (2), so we only accept sky as an unbroken run downward from the top
 * edge of each column. That single constraint removes nearly all of the false
 * positives a per-pixel classifier would produce.
 *
 * Runs on a coarse grid (≤160px long side) in a few milliseconds, fully
 * offline and deterministic — which also makes it genuinely unit-testable,
 * unlike a neural segmenter. A WebGPU model can later replace this behind the
 * same `MaskSource` type without any other change.
 */

import { buildColorGrid, clamp01, smoothstep } from "./grid";
import type { MaskSource, RegionMask, SourceImage } from "./types";

/** A column stops being sky once its score drops below this… */
const STOP_SCORE = 0.35;
/** …for this many consecutive rows (so one dark bird doesn't cut the sky off). */
const STOP_RUN = 2;
/** Plausible coverage band for a real sky; outside this we distrust the mask. */
const MIN_PLAUSIBLE_COVERAGE = 0.03;
const MAX_PLAUSIBLE_COVERAGE = 0.8;

interface Grid {
  width: number;
  height: number;
  /** Per-cell "how sky-like is this", 0..1. */
  score: Float32Array;
}

/**
 * Box-average the source down to the analysis grid and score each cell.
 * Averaging (rather than point-sampling) both suppresses sensor noise and
 * smooths fine texture, which is itself a weak sky cue.
 */
function buildGrid(image: SourceImage): Grid {
  const g0 = buildColorGrid(image);
  const { width: gw, height: gh } = g0;
  const score = new Float32Array(gw * gh);

  for (let i = 0; i < score.length; i++) {
    const r = g0.r[i]!;
    const b = g0.b[i]!;
    const lum = g0.lum[i]!;
    const sat = g0.sat[i]!;

    {
      // Blue sky: must be BOTH bright AND blue-leaning. `min` acts as a logical
      // AND, so bright green foliage (blue-red negative) scores zero here.
      //
      // The brightness ramp saturates at 0.60 rather than higher so that a
      // normally-exposed blue sky (luma ≈ 0.64) lands at FULL mask weight — the
      // user's strength slider should govern how strong the edit is, not an
      // incidental scaling of the mask. Dark blues (navy clothing, blue
      // shadows, luma < 0.3) still score ~0, and anything mid-bright that
      // sneaks through is caught by the top-anchored contiguity cue below.
      const bright = smoothstep(0.28, 0.6, lum);
      const blueish = smoothstep(0.0, 0.18, b - r);
      const blueSky = Math.min(bright, blueish);

      // Overcast / blown sky: very bright AND nearly colorless. Also an AND, so
      // a bright saturated surface can't sneak in.
      const veryBright = smoothstep(0.62, 0.85, lum);
      const colorless = 1 - smoothstep(0.1, 0.28, sat);
      const whiteSky = Math.min(veryBright, colorless);

      score[i] = Math.max(blueSky, whiteSky);
    }
  }

  return { width: gw, height: gh, score };
}

/**
 * For each column, how far down the sky reaches: the length of the unbroken run
 * of sky-scoring cells from the top edge. 0 means "no sky in this column",
 * which is how a photo with no sky at all ends up with an empty mask.
 */
function findHorizon(grid: Grid): Float32Array {
  const { width: gw, height: gh, score } = grid;
  const horizon = new Float32Array(gw);

  for (let x = 0; x < gw; x++) {
    let below = 0;
    let y = 0;
    for (; y < gh; y++) {
      if (score[y * gw + x]! < STOP_SCORE) {
        below++;
        if (below >= STOP_RUN) break;
      } else {
        below = 0;
      }
    }
    // Back the boundary up to the first of the failing rows.
    horizon[x] = Math.max(0, y - (below >= STOP_RUN ? below - 1 : 0));
    // A column whose very first row isn't sky has no sky at all.
    if (score[x]! < STOP_SCORE) horizon[x] = 0;
  }

  return horizon;
}

/**
 * Smooth the horizon across columns. A real horizon is spatially coherent, so
 * averaging suppresses per-column jitter (a tree, a lamppost) without erasing
 * a genuinely sloped skyline.
 */
function smoothHorizon(horizon: Float32Array, gw: number): Float32Array {
  const radius = Math.max(1, Math.round(gw / 24));
  const out = new Float32Array(gw);
  for (let x = 0; x < gw; x++) {
    let sum = 0;
    let n = 0;
    for (let k = -radius; k <= radius; k++) {
      const xx = x + k;
      if (xx < 0 || xx >= gw) continue;
      sum += horizon[xx]!;
      n++;
    }
    out[x] = n > 0 ? sum / n : horizon[x]!;
  }
  return out;
}

/** Population standard deviation, used as a boundary-coherence signal. */
function stdDev(values: Float32Array): number {
  if (values.length === 0) return 0;
  let mean = 0;
  for (const v of values) mean += v;
  mean /= values.length;
  let acc = 0;
  for (const v of values) acc += (v - mean) * (v - mean);
  return Math.sqrt(acc / values.length);
}

/**
 * Detect the sky and return a soft, feathered mask plus a confidence score.
 * Never throws: an image with no sky yields an all-zero mask with ~0
 * confidence, which the UI reports rather than applying.
 */
export const detectSky: MaskSource = (image: SourceImage): RegionMask => {
  const grid = buildGrid(image);
  const { width: gw, height: gh, score } = grid;
  const horizon = smoothHorizon(findHorizon(grid), gw);

  // Feather the horizon boundary over a few grid rows so the edit falls off
  // smoothly instead of showing a hard cut along the skyline.
  const feather = Math.max(1.5, gh * 0.03);
  const data = new Uint8Array(gw * gh);

  let weightSum = 0;
  let inRegionScore = 0;
  let inRegionCount = 0;

  for (let x = 0; x < gw; x++) {
    const h = horizon[x]!;
    for (let y = 0; y < gh; y++) {
      const idx = y * gw + x;
      // No sky in this column at all — leave it untouched.
      if (h < 0.5) continue;
      const falloff = 1 - smoothstep(h - feather, h + feather, y);
      const v = clamp01(score[idx]! * falloff);
      data[idx] = Math.round(v * 255);
      weightSum += v;
      if (v > 0.5) {
        inRegionScore += score[idx]!;
        inRegionCount++;
      }
    }
  }

  const cells = gw * gh;
  const coverage = cells > 0 ? weightSum / cells : 0;

  // --- Confidence: three independent sanity checks, multiplied. ---
  // 1. Is the amount of sky plausible? (A "sky" covering 95% or 0.5% of the
  //    frame is far more likely a detector failure than a real photo.)
  const plausibility =
    coverage <= 0
      ? 0
      : smoothstep(0, MIN_PLAUSIBLE_COVERAGE, coverage) *
        (1 - smoothstep(MAX_PLAUSIBLE_COVERAGE, 1, coverage));
  // 2. Does the accepted region actually look like sky?
  const meanScore = inRegionCount > 0 ? inRegionScore / inRegionCount : 0;
  // 3. Is the boundary coherent, or is it noise? Normalized against frame height.
  const coherence = gh > 1 ? 1 - clamp01(stdDev(horizon) / (gh * 0.5)) : 1;

  const confidence = clamp01(plausibility * meanScore * coherence);

  return {
    label: "sky",
    kind: "detected",
    data,
    width: gw,
    height: gh,
    coverage,
    confidence,
  };
};

/** Flip a mask (everything except the region) — the UI's "Invert" button. */
export function invertMask(mask: RegionMask): RegionMask {
  const data = new Uint8Array(mask.data.length);
  let weightSum = 0;
  for (let i = 0; i < mask.data.length; i++) {
    const v = 255 - mask.data[i]!;
    data[i] = v;
    weightSum += v / 255;
  }
  return {
    ...mask,
    label: `not ${mask.label}`,
    data,
    coverage: mask.data.length > 0 ? weightSum / mask.data.length : 0,
  };
}
