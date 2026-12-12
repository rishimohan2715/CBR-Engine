import type { CropState } from "../types";

/**
 * Build an output-to-source homography for a simple perspective keystone.
 * The corrected frame samples a trapezoid from the original image; the source
 * bitmap itself remains untouched and full resolution.
 */
export function perspectiveHomography(crop: CropState): Float32Array {
  const vertical = Math.max(-100, Math.min(100, crop.perspectiveVertical ?? 0)) / 100;
  const horizontal = Math.max(-100, Math.min(100, crop.perspectiveHorizontal ?? 0)) / 100;
  const vInset = Math.abs(vertical) * 0.22;
  const hInset = Math.abs(horizontal) * 0.22;

  const topInset = vertical > 0 ? vInset : 0;
  const bottomInset = vertical < 0 ? vInset : 0;
  const leftEdgeInset = horizontal > 0 ? hInset : 0;
  const rightEdgeInset = horizontal < 0 ? hInset : 0;

  // Output corners (TL, TR, BR, BL) map to this source quadrilateral.
  const p0 = [topInset, leftEdgeInset] as const;
  const p1 = [1 - topInset, rightEdgeInset] as const;
  const p2 = [1 - bottomInset, 1 - rightEdgeInset] as const;
  const p3 = [bottomInset, 1 - leftEdgeInset] as const;

  const dx1 = p1[0] - p2[0];
  const dx2 = p3[0] - p2[0];
  const dx3 = p0[0] - p1[0] + p2[0] - p3[0];
  const dy1 = p1[1] - p2[1];
  const dy2 = p3[1] - p2[1];
  const dy3 = p0[1] - p1[1] + p2[1] - p3[1];
  const denominator = dx1 * dy2 - dx2 * dy1;

  let g = 0;
  let h = 0;
  if (Math.abs(dx3) + Math.abs(dy3) > 1e-8 && Math.abs(denominator) > 1e-8) {
    g = (dx3 * dy2 - dx2 * dy3) / denominator;
    h = (dx1 * dy3 - dx3 * dy1) / denominator;
  }

  const a = p1[0] - p0[0] + g * p1[0];
  const b = p3[0] - p0[0] + h * p3[0];
  const c = p0[0];
  const d = p1[1] - p0[1] + g * p1[1];
  const e = p3[1] - p0[1] + h * p3[1];
  const f = p0[1];

  // Column-major matrix for WebGL's `mat3 * vec3` convention.
  return new Float32Array([a, d, g, b, e, h, c, f, 1]);
}

export function perspectiveScaleFactor(crop: CropState): number {
  const scale = Math.max(50, Math.min(150, crop.perspectiveScale ?? 100));
  return 100 / scale;
}

export function perspectiveAspectFactor(crop: CropState): number {
  const aspect = Math.max(-100, Math.min(100, crop.perspectiveAspect ?? 0));
  return Math.pow(2, aspect / 100);
}
