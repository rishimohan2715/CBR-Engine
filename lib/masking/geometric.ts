/**
 * Geometric regions — "the top third", "the centre", "the edges".
 *
 * These are Lightroom's graduated and radial filters, except you say them
 * instead of dragging them. They involve NO detection whatsoever: the mask is a
 * closed-form function of position, so it is exact, instant, works on any image
 * (even a featureless one), and can never be "wrong about what it found". That
 * makes them the most reliable third of this feature's vocabulary.
 */

import { finalizeMask, GRID_LONG_SIDE, smoothstep } from "./grid";
import type { MaskSource, RegionMask, SourceImage } from "./types";

export type LinearDirection = "top" | "bottom" | "left" | "right";
export type RadialMode = "center" | "edges";

/** Default reach of a graduated mask, as a fraction of the frame. */
export const DEFAULT_EXTENT = 0.45;

/** Grid dimensions for a geometric mask — matches the detectors' grid. */
function gridDims(image: SourceImage): { gw: number; gh: number } {
  const longSide = Math.max(image.width, image.height);
  const scale = longSide > GRID_LONG_SIDE ? GRID_LONG_SIDE / longSide : 1;
  return {
    gw: Math.max(1, Math.round(image.width * scale)),
    gh: Math.max(1, Math.round(image.height * scale)),
  };
}

/**
 * A graduated (linear) mask: fully inside at the named edge, feathering to zero
 * by `extent` across the frame. Mirrors how a photographer would drag a grad
 * filter down from the top.
 */
export function linearMask(direction: LinearDirection, extent = DEFAULT_EXTENT): MaskSource {
  return (image: SourceImage): RegionMask => {
    const { gw, gh } = gridDims(image);
    const score = new Float32Array(gw * gh);
    const e = Math.min(0.99, Math.max(0.05, extent));

    for (let y = 0; y < gh; y++) {
      const fy = gh <= 1 ? 0 : y / (gh - 1);
      for (let x = 0; x < gw; x++) {
        const fx = gw <= 1 ? 0 : x / (gw - 1);
        // Distance from the named edge, 0 at the edge → 1 at the far side.
        let d: number;
        switch (direction) {
          case "top": d = fy; break;
          case "bottom": d = 1 - fy; break;
          case "left": d = fx; break;
          default: d = 1 - fx; break;
        }
        // Full strength for the first third of the reach, then feather out —
        // a hard edge would read as a band rather than a grad.
        score[y * gw + x] = 1 - smoothstep(e * 0.33, e, d);
      }
    }
    return finalizeMask(direction, "geometric", score, gw, gh);
  };
}

/**
 * A radial mask: "center" selects the middle and falls off outward; "edges" is
 * its complement (a spoken vignette).
 */
export function radialMask(mode: RadialMode, extent = 0.55): MaskSource {
  return (image: SourceImage): RegionMask => {
    const { gw, gh } = gridDims(image);
    const score = new Float32Array(gw * gh);
    const e = Math.min(0.99, Math.max(0.1, extent));
    // Normalize by the half-diagonal so the falloff is aspect-correct rather
    // than stretched on a wide frame.
    const aspect = gw / Math.max(1, gh);

    for (let y = 0; y < gh; y++) {
      const ny = (gh <= 1 ? 0.5 : y / (gh - 1)) - 0.5;
      for (let x = 0; x < gw; x++) {
        const nx = ((gw <= 1 ? 0.5 : x / (gw - 1)) - 0.5) * aspect;
        const dist = Math.sqrt(nx * nx + ny * ny) / (0.5 * Math.sqrt(1 + aspect * aspect));
        const centerWeight = 1 - smoothstep(e * 0.4, e, dist);
        score[y * gw + x] = mode === "center" ? centerWeight : 1 - centerWeight;
      }
    }
    return finalizeMask(mode, "geometric", score, gw, gh);
  };
}
