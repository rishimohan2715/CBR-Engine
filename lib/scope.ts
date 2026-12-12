"use client";

/**
 * Live RGB Parade scope — reads the ALREADY-GRADED pixels straight off the
 * WebGL canvas (not the unedited source, unlike the ingest-time luminance
 * histogram in histogram.ts) and produces a per-channel 256-bin histogram.
 * This is the Resolve/Photoshop-style scope colorists actually use to judge
 * clipping and channel balance on the edit they're currently looking at.
 */

export interface RgbHistogram {
  r: Float32Array; // 256 bins, normalized 0..1 (max bin = 1)
  g: Float32Array;
  b: Float32Array;
  clippedShadows: boolean;
  clippedHighlights: boolean;
}

/** Downsample side length for the scope read — small enough to stay cheap at ~10fps. */
const SCOPE_SAMPLE_SIDE = 96;

let scopeCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
let scopeCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;

function getScopeContext() {
  if (scopeCtx) return scopeCtx;
  if (typeof OffscreenCanvas !== "undefined") {
    scopeCanvas = new OffscreenCanvas(SCOPE_SAMPLE_SIDE, SCOPE_SAMPLE_SIDE);
    scopeCtx = scopeCanvas.getContext("2d", { willReadFrequently: true });
  } else {
    const c = document.createElement("canvas");
    c.width = SCOPE_SAMPLE_SIDE;
    c.height = SCOPE_SAMPLE_SIDE;
    scopeCanvas = c;
    scopeCtx = c.getContext("2d", { willReadFrequently: true });
  }
  return scopeCtx;
}

/** Read the current frame of `source` and compute its per-channel histogram. */
export function computeRgbHistogram(
  source: HTMLCanvasElement
): RgbHistogram | null {
  const ctx = getScopeContext();
  if (!ctx || source.width === 0 || source.height === 0) return null;

  ctx.clearRect(0, 0, SCOPE_SAMPLE_SIDE, SCOPE_SAMPLE_SIDE);
  ctx.drawImage(source, 0, 0, SCOPE_SAMPLE_SIDE, SCOPE_SAMPLE_SIDE);
  const { data } = ctx.getImageData(0, 0, SCOPE_SAMPLE_SIDE, SCOPE_SAMPLE_SIDE);

  const r = new Float32Array(256);
  const g = new Float32Array(256);
  const b = new Float32Array(256);
  let shadowHits = 0;
  let highlightHits = 0;
  const sampleCount = SCOPE_SAMPLE_SIDE * SCOPE_SAMPLE_SIDE;

  for (let i = 0; i < data.length; i += 4) {
    const rv = data[i] ?? 0;
    const gv = data[i + 1] ?? 0;
    const bv = data[i + 2] ?? 0;
    r[rv]!++;
    g[gv]!++;
    b[bv]!++;
    if (rv <= 1 && gv <= 1 && bv <= 1) shadowHits++;
    if (rv >= 254 && gv >= 254 && bv >= 254) highlightHits++;
  }

  let max = 1;
  for (let i = 0; i < 256; i++) {
    if (r[i]! > max) max = r[i]!;
    if (g[i]! > max) max = g[i]!;
    if (b[i]! > max) max = b[i]!;
  }
  for (let i = 0; i < 256; i++) {
    r[i] = r[i]! / max;
    g[i] = g[i]! / max;
    b[i] = b[i]! / max;
  }

  return {
    r,
    g,
    b,
    clippedShadows: shadowHits / sampleCount > 0.01,
    clippedHighlights: highlightHits / sampleCount > 0.01,
  };
}
