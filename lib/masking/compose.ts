/**
 * Mask stacking — several components combined into one mask.
 *
 * This is Lightroom's Add / Subtract / Intersect model, with one meaningful
 * difference: because a detected region and a hand-drawn shape both reduce to
 * the same `RegionMask`, they stack together freely. "The sky, minus this brush
 * stroke" or "the skin tones, intersected with this radial" are ordinary
 * compositions here, not separate features.
 *
 * Components may come from different grids (detectors run at 160px on the long
 * side, manual tools at 256), so everything is resampled onto one composition
 * grid before combining.
 */

import { finalizeMask } from "./grid";
import { rasterizeShape, type MaskShape } from "./tools";
import type { RegionMask } from "./types";

export type CombineMode = "add" | "subtract" | "intersect";

export const COMBINE_MODES: { id: CombineMode; label: string; symbol: string; hint: string }[] = [
  { id: "add", label: "Add", symbol: "+", hint: "Union — include this area too" },
  { id: "subtract", label: "Subtract", symbol: "−", hint: "Remove this area from the mask" },
  { id: "intersect", label: "Intersect", symbol: "∩", hint: "Keep only where both overlap" },
];

/** Where a component's pixels come from. */
export type ComponentSource =
  | { kind: "shape"; shape: MaskShape }
  /** An already-rasterized detected/spoken region. */
  | { kind: "region"; mask: RegionMask };

export interface MaskComponent {
  id: string;
  /** How this combines with everything stacked beneath it. */
  mode: CombineMode;
  enabled: boolean;
  /** Shown in the mask list. */
  label: string;
  source: ComponentSource;
}

let counter = 0;
export function newComponentId(): string {
  counter += 1;
  return `mask-${Date.now().toString(36)}-${counter}`;
}

/** Bilinear sample of a mask's weights at a normalized position, 0..1. */
function sampleBilinear(
  data: Uint8Array,
  w: number,
  h: number,
  fx: number,
  fy: number
): number {
  if (w <= 0 || h <= 0) return 0;
  const x = fx * (w - 1);
  const y = fy * (h - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const cx0 = Math.max(0, Math.min(w - 1, x0));
  const cy0 = Math.max(0, Math.min(h - 1, y0));
  const v00 = data[cy0 * w + cx0]!;
  const v10 = data[cy0 * w + x1]!;
  const v01 = data[y1 * w + cx0]!;
  const v11 = data[y1 * w + x1]!;
  const top = v00 + (v10 - v00) * tx;
  const bottom = v01 + (v11 - v01) * tx;
  return (top + (bottom - top) * ty) / 255;
}

/** Resample any mask onto the composition grid. */
function resample(mask: RegionMask, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  if (mask.width === width && mask.height === height) {
    for (let i = 0; i < out.length; i++) out[i] = mask.data[i]! / 255;
    return out;
  }
  for (let y = 0; y < height; y++) {
    const fy = height <= 1 ? 0 : y / (height - 1);
    for (let x = 0; x < width; x++) {
      const fx = width <= 1 ? 0 : x / (width - 1);
      out[y * width + x] = sampleBilinear(mask.data, mask.width, mask.height, fx, fy);
    }
  }
  return out;
}

/** Rasterize one component onto the composition grid. */
function componentWeights(
  component: MaskComponent,
  width: number,
  height: number
): Float32Array {
  const mask =
    component.source.kind === "shape"
      ? rasterizeShape(component.source.shape, width, height)
      : component.source.mask;
  return resample(mask, width, height);
}

/**
 * Fold the stack into a single mask. Returns null when nothing is enabled, so
 * callers can distinguish "no mask" from "an empty mask".
 *
 * The FIRST enabled component always seeds the accumulator regardless of its
 * mode — subtracting from nothing, or intersecting with nothing, would just
 * yield an empty mask and make the stack look broken.
 */
export function composeMask(
  components: MaskComponent[],
  width: number,
  height: number
): RegionMask | null {
  const active = components.filter((c) => c.enabled);
  if (active.length === 0) return null;

  const acc = componentWeights(active[0]!, width, height);

  for (let i = 1; i < active.length; i++) {
    const c = active[i]!;
    const w = componentWeights(c, width, height);
    for (let p = 0; p < acc.length; p++) {
      const a = acc[p]!;
      const b = w[p]!;
      switch (c.mode) {
        case "add":
          // Union: soft masks combine without clipping at the overlap.
          acc[p] = Math.max(a, b);
          break;
        case "subtract":
          acc[p] = a * (1 - b);
          break;
        default:
          acc[p] = Math.min(a, b);
          break;
      }
    }
  }

  const label =
    active.length === 1
      ? active[0]!.label
      : `${active.length} masks`;
  return finalizeMask(label, "geometric", acc, width, height);
}

/** A friendly default label for a newly added component. */
export function describeShape(shape: MaskShape): string {
  switch (shape.kind) {
    case "radial":
      return "Radial";
    case "linear":
      return "Graduated";
    default:
      return "Brush";
  }
}
