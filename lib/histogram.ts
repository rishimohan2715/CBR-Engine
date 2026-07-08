"use client";

/**
 * Layer B — Pixel Downsampling & Luminance Histogram Math.
 *
 * We draw the (already small) preview bitmap onto a fixed 64x64 offscreen canvas,
 * read back the flat RGBA buffer (4096 samples), and compute the analytics the
 * model needs to reason about tonality: a 256-bin luminance histogram, shadow /
 * highlight clipping fractions, per-channel balance, and a dynamic-range spread.
 */

import type { ChannelBalance, ImagePreview, ImageStatistics } from "./types";

/** Fixed downsample matrix side length. */
export const MATRIX_SIZE = 64;

/** Pure-black threshold: luminance <= this counts as shadow clipping. */
const SHADOW_CLIP_THRESHOLD = 2;
/** Pure-white threshold: luminance >= this counts as highlight clipping. */
const HIGHLIGHT_CLIP_THRESHOLD = 253;

/**
 * Rec. 601 luma weights. Integer-scaled (by 1000) so the hot loop stays in
 * integer arithmetic; we divide once at the end.
 */
const LUMA_R = 299;
const LUMA_G = 587;
const LUMA_B = 114;

/**
 * A reusable offscreen canvas + context. Prefers OffscreenCanvas (worker-safe,
 * no DOM attachment) and falls back to a detached <canvas> element.
 */
interface Downsampler {
  drawAndRead(bitmap: ImageBitmap): ImageData;
}

function createDownsampler(): Downsampler {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(MATRIX_SIZE, MATRIX_SIZE);
    const ctx = canvas.getContext("2d", {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error("Unable to acquire 2D context for downsampling.");
    return {
      drawAndRead(bitmap) {
        ctx.clearRect(0, 0, MATRIX_SIZE, MATRIX_SIZE);
        ctx.drawImage(bitmap, 0, 0, MATRIX_SIZE, MATRIX_SIZE);
        return ctx.getImageData(0, 0, MATRIX_SIZE, MATRIX_SIZE);
      },
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = MATRIX_SIZE;
  canvas.height = MATRIX_SIZE;
  const ctx = canvas.getContext("2d", {
    willReadFrequently: true,
  });
  if (!ctx) throw new Error("Unable to acquire 2D context for downsampling.");
  return {
    drawAndRead(bitmap) {
      ctx.clearRect(0, 0, MATRIX_SIZE, MATRIX_SIZE);
      ctx.drawImage(bitmap, 0, 0, MATRIX_SIZE, MATRIX_SIZE);
      return ctx.getImageData(0, 0, MATRIX_SIZE, MATRIX_SIZE);
    },
  };
}

/** Locate the histogram bin at or below which `fraction` of samples fall. */
function percentileBin(histogram: number[], total: number, fraction: number): number {
  if (total === 0) return 0;
  const target = fraction * total;
  let cumulative = 0;
  for (let bin = 0; bin < histogram.length; bin++) {
    cumulative += histogram[bin] ?? 0;
    if (cumulative >= target) return bin;
  }
  return histogram.length - 1;
}

/**
 * Core analysis. Consumes an already-decoded preview bitmap, produces the full
 * ImageStatistics record. Absolutely no allocations inside the pixel hot loop.
 */
export function analyzePreview(preview: ImagePreview): ImageStatistics {
  const downsampler = createDownsampler();
  const imageData = downsampler.drawAndRead(preview.bitmap);
  const data: Uint8ClampedArray = imageData.data;

  const sampleCount = MATRIX_SIZE * MATRIX_SIZE;
  const luminanceHistogram = new Array<number>(256).fill(0);

  let shadowClipped = 0;
  let highlightClipped = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuminance = 0;

  // Flat RGBA walk: 4 bytes per pixel, 4096 pixels => 16384 iterations.
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;

    sumR += r;
    sumG += g;
    sumB += b;

    // Integer luma, then scale back down. Result is 0..255.
    const luma = (r * LUMA_R + g * LUMA_G + b * LUMA_B) / 1000;
    const bin = luma < 0 ? 0 : luma > 255 ? 255 : luma | 0;

    luminanceHistogram[bin] = (luminanceHistogram[bin] ?? 0) + 1;
    sumLuminance += luma;

    if (luma <= SHADOW_CLIP_THRESHOLD) shadowClipped++;
    if (luma >= HIGHLIGHT_CLIP_THRESHOLD) highlightClipped++;
  }

  const channelBalance: ChannelBalance = {
    red: sumR / sampleCount / 255,
    green: sumG / sampleCount / 255,
    blue: sumB / sampleCount / 255,
  };

  const meanLuminance = sumLuminance / sampleCount;
  const medianLuminance = percentileBin(luminanceHistogram, sampleCount, 0.5);
  const p5 = percentileBin(luminanceHistogram, sampleCount, 0.05);
  const p95 = percentileBin(luminanceHistogram, sampleCount, 0.95);

  return {
    matrixSize: MATRIX_SIZE,
    sampleCount,
    luminanceHistogram,
    meanLuminance,
    medianLuminance,
    shadowClipping: shadowClipped / sampleCount,
    highlightClipping: highlightClipped / sampleCount,
    channelBalance,
    dynamicRange: (p95 - p5) / 255,
  };
}
