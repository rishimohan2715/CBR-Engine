/**
 * Raw CFA (Bayer mosaic) decoder — the fallback for RAW files that carry NO
 * embedded JPEG preview.
 *
 * Many phone DNGs (e.g. Nothing Phone, some Android camera apps) write a
 * "pure raw" DNG: nothing but uncompressed 16-bit sensor mosaic data, with no
 * rendered preview to lift. `exifr.thumbnail()` returns nothing for these, and
 * browsers cannot decode raw sensor data natively. So we decode it ourselves:
 * read the CFA strips, bin each 2x2 Bayer quad into one RGB pixel (no full
 * demosaic — a bin is enough for a downsampled preview + histogram), apply
 * black/white-level normalization, as-shot white balance, the DNG baseline
 * exposure, and an sRGB transfer curve. The result is a neutral "default render"
 * equivalent to what an embedded preview would have shown.
 *
 * Scope: handles UNCOMPRESSED (Compression=1) single-plane CFA DNGs, which is
 * the common phone case. Compressed/lossless-JPEG raw throws a clear message.
 */

import exifr from "exifr";
import type { ImagePreview } from "./types";

/**
 * Longest side (in px) of the RGB preview we synthesize from the mosaic.
 * Sized for the live WebGL editor canvas (Phase 1), not just a histogram
 * thumbnail. Kept as a box-average, not a real interpolated demosaic — see
 * the module doc comment above for why that trade is fine at this resolution.
 */
const PREVIEW_LONG_SIDE = 1600;
/** Quads averaged per output pixel per axis (box filter to suppress noise). */
const BLOCK_SAMPLES_PER_AXIS = 3;

/** Raised for raw files we recognize but cannot decode in the browser. */
export class UnsupportedRawError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedRawError";
  }
}

/** The DNG/TIFF tags we need to interpret the sensor mosaic. */
interface CfaHeader {
  width: number;
  height: number;
  stripOffsets: number[];
  compression: number;
  photometric: number;
  samplesPerPixel: number;
  blackLevel: number;
  whiteLevel: number;
  /** DNG's suggested baseline exposure compensation, in EV. */
  baselineExposure: number;
  /** As-shot neutral in camera RGB [R, G, B]. */
  asShotNeutral: [number, number, number];
  /** 2x2 CFA color per position, row-major: [ (0,0),(0,1),(1,0),(1,1) ] as 0=R,1=G,2=B. */
  cfaColors: [number, number, number, number];
  orientation: number;
}

function num(value: unknown, fallback: number): number {
  const n =
    typeof value === "number"
      ? value
      : Array.isArray(value)
      ? Number(value[0])
      : typeof value === "string"
      ? Number(value)
      : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function toNumberArray(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number);
  // Any TypedArray (Uint8/16/32Array, Float64Array, …) — but not a DataView.
  // Large offset tables (e.g. StripOffsets into a multi-MB file) come back as
  // Uint32Array, so we must accept every typed-array flavor here.
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
    return Array.from(value as unknown as ArrayLike<number>, Number);
  }
  if (typeof value === "number" && Number.isFinite(value)) return [value];
  return [];
}

/**
 * Resolve the 2x2 CFA color layout from the TIFF CFA tags. `CFAPattern2` gives
 * the plane index at each of the 4 positions; `CFAPlaneColor` maps plane index
 * to a color (0=R, 1=G, 2=B). Defaults to identity/RGGB when absent.
 */
function resolveCfaColors(tags: Record<string, unknown>): [number, number, number, number] {
  const pattern =
    toNumberArray(tags.CFAPattern2).length === 4
      ? toNumberArray(tags.CFAPattern2)
      : toNumberArray(tags.CFAPattern);
  const planeColor =
    toNumberArray(tags.CFAPlaneColor).length >= 3
      ? toNumberArray(tags.CFAPlaneColor)
      : [0, 1, 2];

  if (pattern.length !== 4) {
    // Fallback: standard RGGB.
    return [0, 1, 1, 2];
  }
  const mapPlane = (p: number): number => {
    const c = planeColor[p];
    return c === 0 || c === 1 || c === 2 ? c : p;
  };
  return [
    mapPlane(pattern[0] ?? 0),
    mapPlane(pattern[1] ?? 1),
    mapPlane(pattern[2] ?? 1),
    mapPlane(pattern[3] ?? 2),
  ];
}

/**
 * Parse the CFA header tags from an in-memory buffer. Passing the whole buffer
 * (rather than the File) makes exifr read all of it — no chunk window — so the
 * StripOffsets array and CFA tags are always found regardless of where they sit.
 */
async function parseCfaHeader(bytes: Uint8Array): Promise<CfaHeader> {
  const parsed = await exifr.parse(bytes, {
    // ifd0 cannot be disabled in exifr and is typed as FormatOptions (not bool).
    ifd0: {},
    exif: false,
    gps: false,
    interop: false,
    makerNote: false,
    xmp: false,
    icc: false,
    iptc: false,
    mergeOutput: false,
    translateKeys: true,
    translateValues: false,
    sanitize: true,
  });

  const ifd0 = (parsed?.ifd0 ?? {}) as Record<string, unknown>;

  const stripOffsets = toNumberArray(ifd0.StripOffsets);
  const width = num(ifd0.ImageWidth, 0);
  const height = num(ifd0.ImageHeight, 0);

  if (!width || !height || stripOffsets.length === 0) {
    throw new UnsupportedRawError(
      "This RAW file has no embedded preview and its sensor layout could not be read, so it can't be decoded in the browser."
    );
  }

  const bitsPerSample = num(ifd0.BitsPerSample, 16);
  const whiteDefault = Math.pow(2, bitsPerSample) - 1;

  return {
    width,
    height,
    stripOffsets,
    compression: num(ifd0.Compression, 1),
    photometric: num(ifd0.PhotometricInterpretation, 32803),
    samplesPerPixel: num(ifd0.SamplesPerPixel, 1),
    blackLevel: num(ifd0.BlackLevel, 0),
    whiteLevel: num(ifd0.WhiteLevel, whiteDefault),
    baselineExposure: num(ifd0.BaselineExposure, 0),
    asShotNeutral: ((): [number, number, number] => {
      const a = toNumberArray(ifd0.AsShotNeutral);
      const r = a[0] && a[0] > 0 ? a[0] : 1;
      const g = a[1] && a[1] > 0 ? a[1] : 1;
      const b = a[2] && a[2] > 0 ? a[2] : 1;
      return [r, g, b];
    })(),
    cfaColors: resolveCfaColors(ifd0),
    orientation: num(ifd0.Orientation, 1),
  };
}

/** sRGB transfer function applied to a clamped-linear channel value. */
function encodeSrgb(linear: number): number {
  const c = linear < 0 ? 0 : linear > 1 ? 1 : linear;
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/**
 * Map EXIF orientation to destination dimensions + a source→destination
 * coordinate transform. `w`/`h` are the SOURCE dimensions; `map(x, y)` returns
 * the destination `[dx, dy]` for source pixel `(x, y)`, with `x∈[0,w)`,
 * `y∈[0,h)`, `dx∈[0,dstW)`, `dy∈[0,dstH)`. The transforms are exact
 * permutations, so every destination pixel is covered (no unwritten rows).
 */
function orientedDimensions(
  w: number,
  h: number,
  orientation: number
): { dstW: number; dstH: number; map: (x: number, y: number) => [number, number] } {
  switch (orientation) {
    case 6: // rotate 90° CW  → dst is h×w
      return { dstW: h, dstH: w, map: (x, y) => [h - 1 - y, x] };
    case 8: // rotate 90° CCW → dst is h×w
      return { dstW: h, dstH: w, map: (x, y) => [y, w - 1 - x] };
    case 3: // rotate 180°
      return { dstW: w, dstH: h, map: (x, y) => [w - 1 - x, h - 1 - y] };
    default: // 1 (and unsupported mirror variants) — identity
      return { dstW: w, dstH: h, map: (x, y) => [x, y] };
  }
}

/** Decoded RGBA result, orientation already applied. Transferable to/from a worker. */
export interface DecodedRaw {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Core CFA decode: raw file bytes -> orientation-corrected, white-balanced,
 * gamma-encoded RGBA. No DOM/ImageBitmap dependency, so it runs identically on
 * the main thread or inside a Web Worker (see rawDecode.worker.ts).
 */
export async function decodeCfaToRgba(buffer: ArrayBuffer): Promise<DecodedRaw> {
  const bytes = new Uint8Array(buffer);
  const header = await parseCfaHeader(bytes);

  if (header.compression !== 1) {
    throw new UnsupportedRawError(
      `This DNG stores compressed raw data (compression ${header.compression}), which the in-browser decoder doesn't support yet. Export an uncompressed DNG or a file with an embedded preview.`
    );
  }
  if (header.photometric !== 32803 || header.samplesPerPixel !== 1) {
    throw new UnsupportedRawError(
      "This RAW file isn't a single-plane CFA mosaic, so the in-browser decoder can't render it."
    );
  }

  const dv = new DataView(buffer);
  const { width, height, stripOffsets, blackLevel, whiteLevel } = header;
  const range = Math.max(1, whiteLevel - blackLevel);

  // Safe 16-bit little-endian read of sensor pixel (row, col) -> normalized linear.
  const readNorm = (row: number, col: number): number => {
    const base = stripOffsets[row] ?? 0;
    const off = base + col * 2;
    if (off < 0 || off + 1 >= dv.byteLength) return 0;
    const v = dv.getUint16(off, true);
    const n = (v - blackLevel) / range;
    return n < 0 ? 0 : n;
  };

  // Quad grid (each 2x2 Bayer quad -> one RGB sample).
  const QW = width >> 1;
  const QH = height >> 1;

  // Output preview dimensions (in sensor orientation), long side capped.
  let outW: number;
  let outH: number;
  if (QW >= QH) {
    outW = Math.min(QW, PREVIEW_LONG_SIDE);
    outH = Math.max(1, Math.round((outW * QH) / QW));
  } else {
    outH = Math.min(QH, PREVIEW_LONG_SIDE);
    outW = Math.max(1, Math.round((outH * QW) / QH));
  }

  const R = new Float32Array(outW * outH);
  const G = new Float32Array(outW * outH);
  const B = new Float32Array(outW * outH);

  const [c00, c01, c10, c11] = header.cfaColors;
  const rMul = header.asShotNeutral[1] / header.asShotNeutral[0];
  const bMul = header.asShotNeutral[1] / header.asShotNeutral[2];

  const blockW = QW / outW;
  const blockH = QH / outH;

  for (let oy = 0; oy < outH; oy++) {
    for (let ox = 0; ox < outW; ox++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let gCount = 0;
      let rCount = 0;
      let bCount = 0;

      // Box-average a strided set of quads inside this output cell.
      for (let sy = 0; sy < BLOCK_SAMPLES_PER_AXIS; sy++) {
        const qy = Math.min(
          QH - 1,
          Math.floor(oy * blockH + ((sy + 0.5) / BLOCK_SAMPLES_PER_AXIS) * blockH)
        );
        const row0 = qy * 2;
        const row1 = row0 + 1;
        for (let sx = 0; sx < BLOCK_SAMPLES_PER_AXIS; sx++) {
          const qx = Math.min(
            QW - 1,
            Math.floor(ox * blockW + ((sx + 0.5) / BLOCK_SAMPLES_PER_AXIS) * blockW)
          );
          const col0 = qx * 2;
          const col1 = col0 + 1;

          const s00 = readNorm(row0, col0);
          const s01 = readNorm(row0, col1);
          const s10 = readNorm(row1, col0);
          const s11 = readNorm(row1, col1);

          // Route each of the four quad samples to its color channel.
          const route = (color: number, val: number) => {
            if (color === 0) {
              rAcc += val;
              rCount++;
            } else if (color === 2) {
              bAcc += val;
              bCount++;
            } else {
              gAcc += val;
              gCount++;
            }
          };
          route(c00, s00);
          route(c01, s01);
          route(c10, s10);
          route(c11, s11);
        }
      }

      const i = oy * outW + ox;
      R[i] = (rCount ? rAcc / rCount : 0) * rMul;
      G[i] = gCount ? gAcc / gCount : 0;
      B[i] = (bCount ? bAcc / bCount : 0) * bMul;
    }
  }

  // Do not normalize exposure from the image's average brightness: dark scenes
  // can otherwise receive a huge gain, washing out skies and lifting shadows.
  // DNG BaselineExposure is the camera/profile-provided compensation instead.
  const baselineGain = Math.pow(2, header.baselineExposure);

  // Encode into an RGBA buffer, applying orientation.
  const { dstW, dstH, map } = orientedDimensions(outW, outH, header.orientation);
  const rgba = new Uint8ClampedArray(dstW * dstH * 4);

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const si = y * outW + x;
      const r = Math.round(encodeSrgb(R[si]! * baselineGain) * 255);
      const g = Math.round(encodeSrgb(G[si]! * baselineGain) * 255);
      const b = Math.round(encodeSrgb(B[si]! * baselineGain) * 255);
      const [dx, dy] = map(x, y);
      const di = (dy * dstW + dx) * 4;
      rgba[di] = r;
      rgba[di + 1] = g;
      rgba[di + 2] = b;
      rgba[di + 3] = 255;
    }
  }

  return { rgba, width: dstW, height: dstH };
}

/**
 * Decode an uncompressed CFA DNG into a preview `ImagePreview`. Main-thread
 * fallback for when the Web Worker path isn't available; the worker
 * (rawDecode.worker.ts) uses `decodeCfaToRgba` directly and transfers the
 * resulting bitmap back.
 */
export async function decodeRawDng(file: File): Promise<ImagePreview> {
  const buffer = await file.arrayBuffer();
  const { rgba, width, height } = await decodeCfaToRgba(buffer);
  // rgba is always allocated fresh via `new Uint8ClampedArray(n)`, so its
  // buffer is a plain ArrayBuffer — the generic ArrayBufferLike typing here
  // is a lib.dom.d.ts quirk, not a real SharedArrayBuffer risk.
  const imageData = new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height);
  const bitmap = await createImageBitmap(imageData);
  return { bitmap, width, height, fromEmbeddedThumbnail: false };
}
