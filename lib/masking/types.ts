/**
 * Layer G — Local (masked) adjustments: "say it, don't mask it".
 *
 * The contract that separates PERCEPTION from REASONING, which is the whole
 * trick that keeps this cheap:
 *
 *   - Finding a region ("the sky") is a `MaskSource` — a small, specialized,
 *     on-device detector. No LLM, no API call, no per-image cost.
 *   - Deciding what to DO to that region is the existing parametric colorist,
 *     which only needs words + the histogram it already receives. It never
 *     sees pixels.
 *
 * A `MaskSource` is a plain function, so today's classical sky detector and a
 * future WebGPU segmentation model (SegFormer / CLIPSeg) are interchangeable
 * without touching the shader, the UI, or the edit model.
 */

/** Decoded RGBA pixels of the (downscaled) preview a detector reads. */
export interface SourceImage {
  /** RGBA, 4 bytes per pixel, row-major. Length must be width*height*4. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * A soft region mask. Deliberately stored at a COARSE grid resolution: a
 * grading mask needs smooth spatial falloff, not pixel-perfect edges, and
 * uploading it small lets the GPU's bilinear filter feather it for free when
 * it's sampled at full resolution.
 */
/**
 * How a region was arrived at — which determines whether "confidence" is even
 * a meaningful question:
 *   geometric — pure math (top third, centre). Exact; nothing to detect.
 *   tonal     — defined by luminance (shadows, highlights). Exact by definition.
 *   detected  — inferred from pixels (sky, foliage, skin). Probabilistic, so
 *               the UI surfaces confidence and asks for confirmation.
 */
export type MaskKind = "detected" | "tonal" | "geometric";

export interface RegionMask {
  /** Which region this is, for UI and for the colorist's prompt ("sky"). */
  label: string;
  /** Whether this region was computed, defined, or inferred. */
  kind: MaskKind;
  /** Mask weight per cell, 0..255 (0 = untouched, 255 = fully in region). */
  data: Uint8Array;
  width: number;
  height: number;
  /** Fraction of the frame inside the mask, 0..1 (mean weight). */
  coverage: number;
  /**
   * How much to trust this mask, 0..1. Combines "is the coverage plausible",
   * "does the region actually look like its label", and "is the boundary
   * coherent". The UI gates on this: a low score asks the user instead of
   * silently applying a garbage mask.
   */
  confidence: number;
}

/** Finds one named region in an image. Pure and synchronous where it can be. */
export type MaskSource = (image: SourceImage) => RegionMask;

/**
 * A local adjustment applied through a mask. Intentionally a tiny, bounded set
 * for v1 — these are the three moves that cover almost every spoken local edit
 * ("darken/brighten", "cool/warm", "punch up/mute") and each is clamped, so a
 * wrong mask can only ever produce a mild edit in the wrong place.
 */
export interface LocalAdjustment {
  /** Local exposure in stops, -2..2. */
  exposure: number;
  /** Warm (+) / cool (−) shift, -1..1. */
  tempShift: number;
  /** Saturation delta, -1..1. */
  saturation: number;
  /** Contrast delta around a mid pivot, -1..1. */
  contrast: number;
  /** Global multiplier on the whole local edit, 0..1 (the UI's strength slider). */
  strength: number;
}

export const NEUTRAL_LOCAL_ADJUSTMENT: LocalAdjustment = {
  exposure: 0,
  tempShift: 0,
  saturation: 0,
  contrast: 0,
  strength: 1,
};

/** True when this adjustment would visibly change anything. */
export function isLocalAdjustmentActive(a: LocalAdjustment): boolean {
  return (
    a.strength > 0 &&
    (a.exposure !== 0 || a.tempShift !== 0 || a.saturation !== 0 || a.contrast !== 0)
  );
}
