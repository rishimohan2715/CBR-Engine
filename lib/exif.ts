"use client";

/**
 * Layer A — Client-Side Ingestion & Preview Extraction.
 *
 * Two responsibilities:
 *   1. Decode the full image for editing. RAW files are developed from their
 *      sensor data in a Web Worker; embedded JPEG thumbnails are never used.
 *   2. Read capture telemetry (camera, lens, exposure triangle) via `exifr.parse()`.
 */

import exifr from "exifr";
import { decodeRawViaWorker } from "./rawWorkerClient";
import type { CaptureMetadata, ImagePreview, IngestionResult } from "./types";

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

/** Decode the actual image pixels; never substitute a small embedded RAW preview. */
async function extractPreview(
  file: File,
  isRaw: boolean
): Promise<ImagePreview> {
  if (isRaw) {
    return decodeRawViaWorker(file);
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
