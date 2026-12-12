/**
 * Manual masking tools — the ordinary radial, graduated and brush masks.
 *
 * These are direct manipulation: you drag them, you see them, there is nothing
 * to detect and nothing to be uncertain about. They produce exactly the same
 * `RegionMask` the spoken/detected regions do, so the shader, the overlay and
 * every adjustment slider work on them unchanged.
 *
 * All coordinates are NORMALIZED to the source image (0..1 on both axes), which
 * keeps the shapes resolution-independent and makes them line up with the
 * overlay, which is positioned in percentages over the canvas.
 */

import { clamp01, finalizeMask, smoothstep } from "./grid";
import type { RegionMask } from "./types";

/**
 * Grid resolution for manual masks. Higher than the detectors' 160 because a
 * brush stroke carries real detail; the GPU still filters it smoothly on the
 * way up to full resolution.
 */
export const MANUAL_GRID_LONG_SIDE = 256;

export type MaskToolKind = "radial" | "linear" | "brush";

export interface RadialShape {
  kind: "radial";
  /** Centre, normalized. */
  cx: number;
  cy: number;
  /** Radii, normalized per axis. */
  rx: number;
  ry: number;
  /** Tilt in degrees, clockwise on screen. 0 = axis-aligned. */
  angle: number;
  /** Softness of the edge, 0 = hard, 1 = fades from the centre. */
  feather: number;
  invert: boolean;
}

export interface LinearShape {
  kind: "linear";
  /** Full-strength end of the gradient. */
  x1: number;
  y1: number;
  /** Zero end. */
  x2: number;
  y2: number;
  invert: boolean;
}

export interface BrushShape {
  kind: "brush";
  /** Painted weights at grid resolution, 0..255. */
  data: Uint8Array;
  width: number;
  height: number;
  invert: boolean;
}

export type MaskShape = RadialShape | LinearShape | BrushShape;

/** Grid dimensions for a manual mask on an image of the given aspect (w/h). */
export function manualGrid(aspect: number): { width: number; height: number } {
  const L = MANUAL_GRID_LONG_SIDE;
  if (!Number.isFinite(aspect) || aspect <= 0) return { width: L, height: L };
  return aspect >= 1
    ? { width: L, height: Math.max(1, Math.round(L / aspect)) }
    : { width: Math.max(1, Math.round(L * aspect)), height: L };
}

/** Apply a shape's `invert` flag to its raw weights. */
function applyInvert(score: Float32Array, invert: boolean): Float32Array {
  if (!invert) return score;
  for (let i = 0; i < score.length; i++) score[i] = 1 - score[i]!;
  return score;
}

/**
 * Radial mask: an ellipse that is full strength inside and feathers out to the
 * boundary. `feather` sets where the falloff begins, as a fraction of the
 * radius — 0 gives a hard edge, 1 fades all the way from the centre.
 */
export function rasterizeRadial(
  shape: RadialShape,
  width: number,
  height: number
): RegionMask {
  const score = new Float32Array(width * height);
  const inner = 1 - clamp01(shape.feather);

  // Rotation has to happen in SCREEN space, not normalized space. Normalized
  // coordinates are anisotropic on any non-square image (one unit of x is a
  // different number of pixels than one unit of y), so rotating in them would
  // shear the ellipse instead of turning it. The grid preserves the image's
  // aspect, so width/height is that scale factor: we multiply x by it, rotate
  // in that isotropic space, and scale the radii to match.
  const aspect = height > 0 ? width / height : 1;
  const rad = ((shape.angle ?? 0) * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const rx = Math.max(1e-4, shape.rx) * aspect;
  const ry = Math.max(1e-4, shape.ry);

  for (let y = 0; y < height; y++) {
    const fy = height <= 1 ? 0.5 : y / (height - 1);
    for (let x = 0; x < width; x++) {
      const fx = width <= 1 ? 0.5 : x / (width - 1);
      const px = (fx - shape.cx) * aspect;
      const py = fy - shape.cy;
      // Rotate by -angle to bring the point into the ellipse's own frame.
      const lx = px * ca + py * sa;
      const ly = -px * sa + py * ca;
      const dx = lx / rx;
      const dy = ly / ry;
      // d == 1 exactly on the ellipse boundary.
      const d = Math.sqrt(dx * dx + dy * dy);
      score[y * width + x] = 1 - smoothstep(inner, 1, d);
    }
  }
  return finalizeMask("radial mask", "geometric", applyInvert(score, shape.invert), width, height);
}

/**
 * Graduated mask: full strength at (x1,y1), falling to zero at (x2,y2), with
 * the transition perpendicular to that line — a grad filter, same as dragging
 * one in Lightroom.
 */
export function rasterizeLinear(
  shape: LinearShape,
  width: number,
  height: number
): RegionMask {
  const score = new Float32Array(width * height);
  const vx = shape.x2 - shape.x1;
  const vy = shape.y2 - shape.y1;
  const lenSq = vx * vx + vy * vy;

  if (lenSq < 1e-8) {
    // Degenerate drag (no distance): select nothing rather than everything, so
    // a stray click can't silently apply a full-frame edit.
    return finalizeMask("graduated mask", "geometric", score, width, height);
  }

  for (let y = 0; y < height; y++) {
    const fy = height <= 1 ? 0.5 : y / (height - 1);
    for (let x = 0; x < width; x++) {
      const fx = width <= 1 ? 0.5 : x / (width - 1);
      // Projection onto the gradient axis: 0 at the start, 1 at the end.
      const t = ((fx - shape.x1) * vx + (fy - shape.y1) * vy) / lenSq;
      score[y * width + x] = 1 - smoothstep(0, 1, t);
    }
  }
  return finalizeMask("graduated mask", "geometric", applyInvert(score, shape.invert), width, height);
}

/** An empty brush buffer sized to the grid. */
export function createBrushBuffer(width: number, height: number): BrushShape {
  return { kind: "brush", data: new Uint8Array(width * height), width, height, invert: false };
}

/**
 * Paint one dab into a brush buffer, in place. `radius` and the centre are
 * normalized. Painting ADDS weight and erasing removes it, both with a soft
 * edge, so overlapping dabs build up smoothly the way a real brush does.
 */
export function paintBrushDab(
  buffer: BrushShape,
  cx: number,
  cy: number,
  radius: number,
  hardness: number,
  erase: boolean,
  flow = 1
): void {
  const { data, width, height } = buffer;
  const r = Math.max(1e-4, radius);
  // Confine the loop to the dab's bounding box — painting is interactive, so
  // scanning the whole grid per dab would stutter on every stroke.
  const rxPx = r * (width - 1);
  const ryPx = r * (height - 1);
  const x0 = Math.max(0, Math.floor(cx * (width - 1) - rxPx) - 1);
  const x1 = Math.min(width - 1, Math.ceil(cx * (width - 1) + rxPx) + 1);
  const y0 = Math.max(0, Math.floor(cy * (height - 1) - ryPx) - 1);
  const y1 = Math.min(height - 1, Math.ceil(cy * (height - 1) + ryPx) + 1);
  const inner = clamp01(hardness);

  for (let y = y0; y <= y1; y++) {
    const fy = height <= 1 ? 0.5 : y / (height - 1);
    for (let x = x0; x <= x1; x++) {
      const fx = width <= 1 ? 0.5 : x / (width - 1);
      const dx = (fx - cx) / r;
      const dy = (fy - cy) / r;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1) continue;
      const strength = (1 - smoothstep(inner, 1, d)) * clamp01(flow);
      if (strength <= 0) continue;
      const i = y * width + x;
      const cur = data[i]! / 255;
      const next = erase ? cur * (1 - strength) : cur + (1 - cur) * strength;
      data[i] = Math.round(clamp01(next) * 255);
    }
  }
}

/**
 * Paint a segment between two points, so a fast drag leaves a continuous
 * stroke rather than a dotted line of separated dabs.
 */
export function paintBrushStroke(
  buffer: BrushShape,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  radius: number,
  hardness: number,
  erase: boolean
): void {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  // One dab per quarter-radius keeps the stroke solid without wasted work.
  const steps = Math.max(1, Math.ceil(dist / Math.max(1e-4, radius * 0.25)));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    paintBrushDab(buffer, fromX + dx * t, fromY + dy * t, radius, hardness, erase);
  }
}

/** Turn a brush buffer into a RegionMask (copying, so edits stay undoable). */
export function rasterizeBrush(shape: BrushShape): RegionMask {
  const score = new Float32Array(shape.data.length);
  for (let i = 0; i < score.length; i++) score[i] = shape.data[i]! / 255;
  return finalizeMask(
    "brush mask",
    "geometric",
    applyInvert(score, shape.invert),
    shape.width,
    shape.height
  );
}

/** Rasterize whichever manual shape is active. */
export function rasterizeShape(
  shape: MaskShape,
  width: number,
  height: number
): RegionMask {
  switch (shape.kind) {
    case "radial":
      return rasterizeRadial(shape, width, height);
    case "linear":
      return rasterizeLinear(shape, width, height);
    default:
      return rasterizeBrush(shape);
  }
}
