/**
 * Layer C — Semantic User Input & Prompt Assembly.
 *
 * Fuses the three data contexts (user intent, capture metadata, computed matrix
 * statistics) into a single deterministic markdown string. This runs on either
 * side of the wire — the client builds the PresetPayload, the API route renders
 * it to markdown before handing it to the model — so it is dependency-free and
 * environment-agnostic.
 */

import type {
  CaptureMetadata,
  CopilotRequest,
  DevelopSettings,
  ImageStatistics,
  PresetPayload,
} from "./types";
import { PARAM_BOUNDS } from "./schema";

/** Number of aggregate zones we collapse the 256-bin histogram into. */
const HISTOGRAM_ZONES = 16;

function fmtNum(value: number | null, digits = 0, suffix = ""): string {
  if (value === null || !Number.isFinite(value)) return "unknown";
  return `${value.toFixed(digits)}${suffix}`;
}

/** Render shutter speed as a photographer-friendly fraction. */
function fmtShutter(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return "unknown";
  }
  if (seconds >= 1) return `${seconds.toFixed(1)}s`;
  return `1/${Math.round(1 / seconds)}s`;
}

function fmtPercent(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

function metadataBlock(meta: CaptureMetadata): string {
  return [
    `- Camera: ${meta.cameraModel ?? "unknown"}`,
    `- Lens: ${meta.lens ?? "unknown"}`,
    `- ISO: ${fmtNum(meta.iso)}`,
    `- Aperture: ${meta.fNumber === null ? "unknown" : `f/${meta.fNumber.toFixed(1)}`}`,
    `- Shutter Speed: ${fmtShutter(meta.exposureTime)}`,
    `- Exposure Bias: ${fmtNum(meta.exposureBias, 2, " EV")}`,
  ].join("\n");
}

/**
 * Collapse the 256-bin histogram into HISTOGRAM_ZONES aggregate buckets and
 * express each as a percentage of total samples. Keeps the payload compact
 * while preserving the tonal distribution shape the model reasons over.
 */
function histogramZones(
  histogram: number[],
  sampleCount: number
): number[] {
  const zones = new Array<number>(HISTOGRAM_ZONES).fill(0);
  const binsPerZone = 256 / HISTOGRAM_ZONES;
  for (let bin = 0; bin < histogram.length; bin++) {
    const zone = Math.min(HISTOGRAM_ZONES - 1, Math.floor(bin / binsPerZone));
    zones[zone] = (zones[zone] ?? 0) + (histogram[bin] ?? 0);
  }
  return zones.map((count) =>
    sampleCount === 0 ? 0 : Number(((count / sampleCount) * 100).toFixed(1))
  );
}

function statisticsBlock(stats: ImageStatistics): string {
  const zones = histogramZones(stats.luminanceHistogram, stats.sampleCount);
  const zoneLine = zones
    .map((pct, idx) => `z${idx.toString().padStart(2, "0")}:${pct}%`)
    .join(" ");

  return [
    `- Downsample matrix: ${stats.matrixSize}x${stats.matrixSize} (${stats.sampleCount} samples)`,
    `- Mean luminance: ${stats.meanLuminance.toFixed(1)} / 255`,
    `- Median luminance: ${stats.medianLuminance} / 255`,
    `- Shadow clipping (pure black): ${fmtPercent(stats.shadowClipping)}`,
    `- Highlight clipping (pure white): ${fmtPercent(stats.highlightClipping)}`,
    `- Dynamic range spread (p5..p95): ${fmtPercent(stats.dynamicRange)}`,
    `- Channel balance (0..1): R ${stats.channelBalance.red.toFixed(3)} | G ${stats.channelBalance.green.toFixed(3)} | B ${stats.channelBalance.blue.toFixed(3)}`,
    `- Luminance histogram (${HISTOGRAM_ZONES} zones, shadows→highlights): ${zoneLine}`,
  ].join("\n");
}

/**
 * Produce the fused markdown payload. Deterministic given identical inputs so
 * results are reproducible and cache-friendly.
 */
export function serializePayload(payload: PresetPayload): string {
  const intent = payload.userPrompt.trim() || "(no explicit creative direction provided)";

  return [
    "# RAW Develop Request",
    "",
    "## 1. User Creative Intent",
    intent,
    "",
    "## 2. Capture Metadata (hardware state)",
    metadataBlock(payload.metadata),
    "",
    "## 3. Image Matrix Statistics (computed from 64x64 downsample)",
    statisticsBlock(payload.statistics),
    "",
    "## 4. Task",
    "Predict the optimal non-destructive Adobe Camera Raw develop adjustments that",
    "honor the user's creative intent while correcting for the measured tonal state",
    "of this specific frame. Respect the documented parameter ranges exactly.",
  ].join("\n");
}

/** Stable field order for listing DevelopSettings — mirrors PARAM_BOUNDS. */
function currentStateBlock(settings: DevelopSettings): string {
  return Object.keys(PARAM_BOUNDS)
    .map((key) => `- ${key}: ${settings[key as keyof DevelopSettings]}`)
    .join("\n");
}

/**
 * Produce the fused markdown payload for a copilot (adjustment) request.
 * Unlike `serializePayload`, this includes the develop state as it currently
 * stands, so the model can reason about a DELTA from here rather than
 * generating a fresh preset blind.
 */
export function serializeCopilotPayload(payload: CopilotRequest): string {
  const intent = payload.instruction.trim() || "(no adjustment specified — leave settings as-is)";

  return [
    "# RAW Develop Adjustment Request",
    "",
    "## 1. Current Develop State (already applied — adjust FROM here)",
    currentStateBlock(payload.currentSettings),
    "",
    "## 2. User Adjustment Instruction",
    intent,
    "",
    "## 3. Capture Metadata (hardware state)",
    metadataBlock(payload.metadata),
    "",
    "## 4. Image Matrix Statistics (computed from 64x64 downsample)",
    statisticsBlock(payload.statistics),
    "",
    "## 5. Task",
    "Adjust the CURRENT develop state per the instruction, and make the change clearly",
    "VISIBLE — decisive, confident moves, not timid nudges. If the instruction implies a",
    "targeted tweak (e.g. 'more contrast', 'warmer'), change what it implies by a genuinely",
    "noticeable amount and carry forward every other field's CURRENT value unchanged. If the",
    "instruction implies a full restyle (e.g. 'turn this into a moody film look'), change",
    "values decisively across tone, color and the grading wheels. Respect the documented",
    "parameter ranges exactly.",
  ].join("\n");
}
