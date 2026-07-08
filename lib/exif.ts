"use client";

/**
 * Layer A — Client-Side Ingestion & Preview Extraction.
 *
 * Two responsibilities:
 *   1. Pull an inexpensive, canvas-ready preview out of the file. For RAW files
 *      we NEVER decode the multi-megapixel sensor array; instead we lift the
 *      embedded JPEG thumbnail from the metadata headers via `exifr.thumbnail()`.
 *   2. Read capture telemetry (camera, lens, exposure triangle) via `exifr.parse()`.
 */

import exifr, { Exifr } from "exifr";
import { decodeRawDng } from "./rawDecode";
import { decodeRawViaWorker, WorkerUnavailableError } from "./rawWorkerClient";
import type { CaptureMetadata, ImagePreview, IngestionResult } from "./types";

/**
 * exifr's `thumbnail()` shorthand reads only a bounded window of the file (a
 * first ~64KB chunk plus up to 5 more 64KB chunks by default — see exifr's
 * `chunked`/`chunkSize`/`chunkLimit` options) and gives up if the embedded
 * JPEG preview lies further in. Phone-captured DNGs (iPhone ProRAW, Android
 * RAW, especially ones relayed through apps like WhatsApp) routinely place
 * their preview past that window because of large XMP/MakerNote blocks
 * earlier in the file. The shorthand accepts no options to raise this limit,
 * so we drop to the low-level `Exifr` class and widen the read window
 * ourselves. This is still a metadata/byte read, not a pixel decode — the
 * "never draw raw pixel arrays to canvas" guard is untouched.
 */
async function extractThumbnailWide(
  file: File
): Promise<Uint8Array | Buffer | undefined> {
  const reader = new Exifr({
    firstChunkSize: 1024 * 1024, // 1MB
    chunkSize: 2 * 1024 * 1024, // 2MB
    chunkLimit: 20, // up to ~40MB beyond the first chunk
  });
  await reader.read(file);
  return reader.extractThumbnail();
}

/** File extensions we accept, RAW + JPEG. */
export const SUPPORTED_EXTENSIONS = [
  ".cr3",
  ".cr2",
  ".nef",
  ".arw",
  ".dng",
  ".raf",
  ".rw2",
  ".orf",
  ".jpg",
  ".jpeg",
] as const;

const RAW_EXTENSIONS = new Set([
  ".cr3",
  ".cr2",
  ".nef",
  ".arw",
  ".dng",
  ".raf",
  ".rw2",
  ".orf",
]);

/** Returns the lower-cased extension including the leading dot, or "". */
export function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot).toLowerCase();
}

export function isSupportedFile(fileName: string): boolean {
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(
    fileExtension(fileName)
  );
}

/** The subset of EXIF fields exifr may return that we care about. */
interface RawExif {
  Model?: unknown;
  Make?: unknown;
  LensModel?: unknown;
  Lens?: unknown;
  ISO?: unknown;
  ISOSpeedRatings?: unknown;
  FNumber?: unknown;
  ApertureValue?: unknown;
  ExposureTime?: unknown;
  ExposureCompensation?: unknown;
  ExposureBiasValue?: unknown;
}

function toFiniteNumber(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
      ? Number(value)
      : NaN;
  return Number.isFinite(n) ? n : null;
}

function toTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Normalize the loose EXIF blob into our strict CaptureMetadata shape. */
function normalizeMetadata(exif: RawExif | undefined): CaptureMetadata {
  const source = exif ?? {};

  const make = toTrimmedString(source.Make);
  const model = toTrimmedString(source.Model);
  // Some bodies duplicate the make inside the model string; keep it readable.
  const cameraModel =
    model && make && !model.toLowerCase().startsWith(make.toLowerCase())
      ? `${make} ${model}`
      : model ?? make;

  return {
    cameraModel: cameraModel ?? null,
    lens: toTrimmedString(source.LensModel) ?? toTrimmedString(source.Lens),
    iso: toFiniteNumber(source.ISO) ?? toFiniteNumber(source.ISOSpeedRatings),
    fNumber:
      toFiniteNumber(source.FNumber) ?? toFiniteNumber(source.ApertureValue),
    exposureTime: toFiniteNumber(source.ExposureTime),
    exposureBias:
      toFiniteNumber(source.ExposureCompensation) ??
      toFiniteNumber(source.ExposureBiasValue),
  };
}

/**
 * Decode a byte array or Blob into an ImageBitmap without ever touching the DOM
 * or drawing full-resolution pixels. `createImageBitmap` decodes off the main
 * thread where the browser supports it, keeping the UI responsive.
 */
async function decodeToBitmap(source: Blob): Promise<ImageBitmap> {
  return createImageBitmap(source);
}

/**
 * Extract a lightweight preview. RAW files carry an embedded JPEG thumbnail in
 * their headers — we lift that directly. JPEGs are decoded as-is (the browser's
 * own JPEG decoder is fast and the subsequent 64x64 downsample makes size moot).
 */
async function extractPreview(
  file: File,
  isRaw: boolean
): Promise<ImagePreview> {
  if (isRaw) {
    const thumb = await extractThumbnailWide(file).catch(() => undefined);
    if (thumb && thumb.byteLength > 0) {
      // exifr returns a Uint8Array/Buffer view of the embedded JPEG bytes.
      // Copy into a fresh ArrayBuffer-backed array so the Blob part is typed
      // cleanly (the source may be backed by a SharedArrayBuffer).
      const bytes = Uint8Array.from(thumb);
      const blob = new Blob([bytes], { type: "image/jpeg" });
      const bitmap = await decodeToBitmap(blob).catch(() => {
        throw new Error(
          `"${file.name}" has an embedded thumbnail, but the browser could not decode it. The thumbnail data may be corrupted.`
        );
      });
      return {
        bitmap,
        width: bitmap.width,
        height: bitmap.height,
        fromEmbeddedThumbnail: true,
      };
    }
    // No embedded preview (common for "pure raw" phone DNGs). Decode the CFA
    // sensor mosaic directly. Run it in a Web Worker so the ~1s decode of a
    // large sensor mosaic doesn't freeze the UI; fall back to the main-thread
    // decoder if workers are unavailable (e.g. SSR, old browsers).
    return decodeRawViaWorker(file).catch((err) => {
      if (err instanceof WorkerUnavailableError) return decodeRawDng(file);
      throw err;
    });
  }

  const bitmap = await decodeToBitmap(file).catch(() => {
    throw new Error(
      `"${file.name}" could not be decoded. It may be corrupted or not a valid image file.`
    );
  });
  return {
    bitmap,
    width: bitmap.width,
    height: bitmap.height,
    fromEmbeddedThumbnail: false,
  };
}

/**
 * Layer A entry point. Runs metadata parse and preview extraction concurrently.
 * Metadata failures degrade gracefully (all-null); a preview failure is fatal
 * because the downstream histogram engine needs pixels.
 */
export async function ingestFile(file: File): Promise<IngestionResult> {
  const isRaw = RAW_EXTENSIONS.has(fileExtension(file.name));

  const metadataPromise = exifr
    .parse(file, {
      // Pull the specific telemetry keys via chunked seeking — no full read.
      pick: [
        "Make",
        "Model",
        "LensModel",
        "Lens",
        "ISO",
        "ISOSpeedRatings",
        "FNumber",
        "ApertureValue",
        "ExposureTime",
        "ExposureCompensation",
        "ExposureBiasValue",
      ],
    })
    .catch(() => undefined as RawExif | undefined);

  const [exif, preview] = await Promise.all([
    metadataPromise,
    extractPreview(file, isRaw),
  ]);

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    metadata: normalizeMetadata(exif),
    preview,
  };
}
