/**
 * Layer D (part 1) — Structured Output contract.
 *
 * A single source of truth for:
 *   - the exact numeric bounds of every develop parameter,
 *   - the JSON Schema handed to OpenAI Structured Outputs, and
 *   - a defensive server-side clamp/validation pass (belt and suspenders — the
 *     model is schema-constrained, but we never trust it to honor float ranges).
 */

import type {
  CurvePoint,
  DevelopSettings,
  GradientMapState,
  GradientMapStop,
  PresetResponse,
} from "./types";

/** Inclusive [min, max] bound for each numeric develop parameter. */
export const PARAM_BOUNDS = {
  exposure: { min: -4.0, max: 4.0, integer: false },
  contrast: { min: -100, max: 100, integer: true },
  highlights: { min: -100, max: 100, integer: true },
  shadows: { min: -100, max: 100, integer: true },
  whites: { min: -100, max: 100, integer: true },
  blacks: { min: -100, max: 100, integer: true },
  temperature: { min: 2000, max: 50000, integer: true },
  tint: { min: -150, max: 150, integer: true },
  saturation: { min: -100, max: 100, integer: true },
  vibrance: { min: -100, max: 100, integer: true },
  shadowHue: { min: 0, max: 359, integer: true },
  shadowSat: { min: 0, max: 100, integer: true },
  shadowLum: { min: -100, max: 100, integer: true },
  shadowBlending: { min: 0, max: 100, integer: true },
  shadowBalance: { min: -100, max: 100, integer: true },
  midtoneHue: { min: 0, max: 359, integer: true },
  midtoneSat: { min: 0, max: 100, integer: true },
  midtoneLum: { min: -100, max: 100, integer: true },
  midtoneBlending: { min: 0, max: 100, integer: true },
  midtoneBalance: { min: -100, max: 100, integer: true },
  highlightHue: { min: 0, max: 359, integer: true },
  highlightSat: { min: 0, max: 100, integer: true },
  highlightLum: { min: -100, max: 100, integer: true },
  highlightBlending: { min: 0, max: 100, integer: true },
  highlightBalance: { min: -100, max: 100, integer: true },
  globalHue: { min: 0, max: 359, integer: true },
  globalSat: { min: 0, max: 100, integer: true },
  globalLum: { min: -100, max: 100, integer: true },
  hslRedHue: { min: -100, max: 100, integer: true },
  hslRedSat: { min: -100, max: 100, integer: true },
  hslRedLum: { min: -100, max: 100, integer: true },
  hslOrangeHue: { min: -100, max: 100, integer: true },
  hslOrangeSat: { min: -100, max: 100, integer: true },
  hslOrangeLum: { min: -100, max: 100, integer: true },
  hslYellowHue: { min: -100, max: 100, integer: true },
  hslYellowSat: { min: -100, max: 100, integer: true },
  hslYellowLum: { min: -100, max: 100, integer: true },
  hslGreenHue: { min: -100, max: 100, integer: true },
  hslGreenSat: { min: -100, max: 100, integer: true },
  hslGreenLum: { min: -100, max: 100, integer: true },
  hslAquaHue: { min: -100, max: 100, integer: true },
  hslAquaSat: { min: -100, max: 100, integer: true },
  hslAquaLum: { min: -100, max: 100, integer: true },
  hslBlueHue: { min: -100, max: 100, integer: true },
  hslBlueSat: { min: -100, max: 100, integer: true },
  hslBlueLum: { min: -100, max: 100, integer: true },
  hslPurpleHue: { min: -100, max: 100, integer: true },
  hslPurpleSat: { min: -100, max: 100, integer: true },
  hslPurpleLum: { min: -100, max: 100, integer: true },
  hslMagentaHue: { min: -100, max: 100, integer: true },
  hslMagentaSat: { min: -100, max: 100, integer: true },
  hslMagentaLum: { min: -100, max: 100, integer: true },
  texture: { min: -100, max: 100, integer: true },
  clarity: { min: -100, max: 100, integer: true },
  dehaze: { min: -100, max: 100, integer: true },
  vignetteAmount: { min: -100, max: 100, integer: true },
  sharpness: { min: 0, max: 150, integer: true },
  luminanceNR: { min: 0, max: 100, integer: true },
  colorNR: { min: 0, max: 100, integer: true },
  grainAmount: { min: 0, max: 100, integer: true },
  grainSize: { min: 0, max: 100, integer: true },
  grainRoughness: { min: 0, max: 100, integer: true },
} as const satisfies Record<
  keyof DevelopSettings,
  { min: number; max: number; integer: boolean }
>;

/** Extra model-facing context for fields whose meaning isn't obvious from the name. */
const PARAM_HINTS: Partial<Record<keyof DevelopSettings, string>> = {
  exposure: "Exposure in EV stops.",
  temperature: "White balance color temperature in Kelvin.",
  shadowHue:
    "Color grading SHADOWS wheel hue angle in degrees (0=red, 30=orange, 60=yellow, 120=green, 180=cyan/teal, 240=blue, 300=magenta).",
  shadowSat: "Color grading SHADOWS wheel saturation. 0 disables the wheel.",
  shadowLum: "Color grading SHADOWS wheel luminance shift.",
  shadowBlending: "Shared Lightroom Color Grading blending. Higher increases overlap between tonal ranges. Default 50.",
  shadowBalance: "Shared Lightroom Color Grading balance. Negative emphasizes shadows; positive emphasizes highlights.",
  midtoneHue: "Color grading MIDTONES wheel hue angle in degrees.",
  midtoneSat: "Color grading MIDTONES wheel saturation. 0 disables the wheel.",
  midtoneLum: "Color grading MIDTONES wheel luminance shift.",
  midtoneBlending: "Shared Lightroom Color Grading blending. Higher increases overlap between tonal ranges. Default 50.",
  midtoneBalance: "Shared Lightroom Color Grading balance. Negative emphasizes shadows; positive emphasizes highlights.",
  highlightHue: "Color grading HIGHLIGHTS wheel hue angle in degrees.",
  highlightSat: "Color grading HIGHLIGHTS wheel saturation. 0 disables the wheel.",
  highlightLum: "Color grading HIGHLIGHTS wheel luminance shift.",
  highlightBlending: "Shared Lightroom Color Grading blending. Higher increases overlap between tonal ranges. Default 50.",
  highlightBalance: "Shared Lightroom Color Grading balance. Negative emphasizes shadows; positive emphasizes highlights.",
  globalHue: "Global Color Grading hue across the full tonal range.",
  globalSat: "Global Color Grading saturation across the full tonal range.",
  globalLum: "Global Color Grading luminance across the full tonal range.",
  texture: "Lightroom-style fine-detail control that changes surface detail without shifting color or overall tonality. Positive enhances texture; negative softens it while preserving pronounced edges.",
  clarity: "Lightroom-style midtone local contrast. Positive increases edge contrast; negative softens local contrast, with protection against strong halos in highlights and shadows.",
  dehaze: "Removes (positive) or adds (negative) atmospheric haze.",
  vignetteAmount: "Post-crop vignette: negative darkens the edges, positive lightens them.",
  sharpness: "Edge sharpening amount (0-150). 0 is off; 40 is a typical baseline; over ~90 risks halos/crunch.",
  luminanceNR: "Luminance noise reduction. Smooths grainy luminance speckle; high values soften fine detail.",
  colorNR: "Color noise reduction. Removes chroma speckle (colored specks) in shadows/high-ISO areas.",
  grainAmount: "Film grain strength. 0 is clean; grain is most visible in midtones.",
  grainSize: "Film grain particle size, from fine to coarse. Only meaningful when grainAmount > 0.",
  grainRoughness: "Film grain regularity: lower values are smoother and more even; higher values are clumpier and more irregular.",
};

/** One JSON-schema property entry per develop parameter, derived from PARAM_BOUNDS. */
function settingsProperties(): Record<string, object> {
  const props: Record<string, object> = {};
  for (const [key, bound] of Object.entries(PARAM_BOUNDS)) {
    const hint = PARAM_HINTS[key as keyof DevelopSettings];
    props[key] = {
      type: bound.integer ? "integer" : "number",
      minimum: bound.min,
      maximum: bound.max,
      description: `${hint ? `${hint} ` : ""}MUST be between ${bound.min} and ${bound.max}.`,
    };
  }
  return props;
}

/**
 * JSON Schema passed as Ollama's `format` parameter (grammar-constrained
 * decoding). Unlike OpenAI's strict Structured Outputs, Ollama's grammar only
 * enforces shape/type — NOT `minimum`/`maximum` — so out-of-range numbers are
 * still possible from the model. We keep the bounds in the schema anyway (as
 * documentation/hinting for the model) but `clampSettings` below is what
 * actually guarantees every value lands in range.
 */
export const PRESET_JSON_SCHEMA = {
  type: "object",
  properties: {
    presetName: {
      type: "string",
      description:
        "A short, catchy name for this preset, 2-5 words, suitable as a file name.",
    },
    rationale: {
      type: "string",
      description:
        "One or two sentences explaining the grading decisions relative to the histogram and user intent.",
    },
    settings: {
      type: "object",
      properties: settingsProperties(),
      required: Object.keys(PARAM_BOUNDS),
    },
    curvePoints: {
      type: "array",
      description: "Custom tone curve points. Leave undefined if you don't want to modify the curve. A standard S-curve adds contrast.",
      items: {
        type: "object",
        properties: {
          x: { type: "number", description: "Input tone (0=black, 255=white)." },
          y: { type: "number", description: "Output tone (0=black, 255=white)." }
        },
        required: ["x", "y"]
      }
    },
    gradient: {
      type: "object",
      description: "Creative gradient map. Used to remap image luminance to colors. Leave undefined if not needed.",
      properties: {
        preset: { type: "string", description: "Preset name (e.g. 'custom')." },
        opacity: { type: "number", description: "Blend opacity (0-100)." },
        preserveLuma: { type: "boolean", description: "Whether to preserve original luminance." },
        customStops: {
          type: "array",
          items: {
            type: "object",
            properties: {
              t: { type: "number", description: "Position along gradient (0.0 to 1.0)." },
              rgb: { 
                type: "array", 
                items: { type: "number" },
                description: "RGB values [r, g, b] (0-255)." 
              }
            },
            required: ["t", "rgb"]
          }
        }
      },
      required: ["preset", "opacity", "preserveLuma", "customStops"]
    }
  },
  required: ["presetName", "rationale", "settings"],
};

/** Fallback used when the model omits a field or emits a non-number. */
const PARAM_DEFAULTS: Partial<Record<keyof DevelopSettings, number>> = {
  temperature: 6500, // neutral daylight, not the 2000K floor
  shadowBlending: 50, // neutral mask feather
  midtoneBlending: 50,
  highlightBlending: 50,
  globalHue: 0,
  globalSat: 0,
  globalLum: 0,
  grainSize: 25, // Lightroom's default grain size
  grainRoughness: 50, // Lightroom's default grain roughness
};

function clampOne(
  value: unknown,
  bound: { min: number; max: number; integer: boolean },
  fallback: number
): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  const clamped = Math.min(bound.max, Math.max(bound.min, n));
  return bound.integer ? Math.round(clamped) : Number(clamped.toFixed(2));
}

/**
 * Coerce an untrusted parsed object into a fully-bounded DevelopSettings.
 * Missing or out-of-range fields collapse to the nearest legal value.
 */
export function clampSettings(raw: unknown): DevelopSettings {
  const source = (raw ?? {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [key, bound] of Object.entries(PARAM_BOUNDS)) {
    out[key] = clampOne(
      source[key],
      bound,
      PARAM_DEFAULTS[key as keyof DevelopSettings] ?? 0
    );
  }
  return out as unknown as DevelopSettings;
}

function clampRange(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Coerce an untrusted tone-curve payload into a safe, monotonic-in-x list of at
 * least two points, or undefined. A model can emit fewer than two points,
 * non-numeric coordinates, or garbage; any of those reaching buildCurveLut /
 * the CurveEditor would render wrong or throw, so we validate strictly here.
 */
function sanitizeCurvePoints(raw: unknown): CurvePoint[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const pts: CurvePoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.x !== "number" || typeof o.y !== "number") continue;
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
    pts.push({ x: clampRange(o.x, 0, 255, 0), y: clampRange(o.y, 0, 255, 0) });
  }
  if (pts.length < 2) return undefined;
  pts.sort((a, b) => a.x - b.x);
  return pts;
}

/**
 * Coerce an untrusted gradient-map payload into a safe GradientMapState, or
 * undefined. Guarantees customStops is always a real array with valid stops so
 * the renderer's `customStops.length` / buildGradientLut never sees junk.
 */
function sanitizeGradient(raw: unknown): GradientMapState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const g = raw as Record<string, unknown>;
  const preset = typeof g.preset === "string" && g.preset.trim() ? g.preset.trim() : "custom";
  const opacity = clampRange(g.opacity, 0, 100, 0);
  const preserveLuma = g.preserveLuma === true;

  const stops: GradientMapStop[] = [];
  if (Array.isArray(g.customStops)) {
    for (const item of g.customStops) {
      if (!item || typeof item !== "object") continue;
      const s = item as Record<string, unknown>;
      if (typeof s.t !== "number" || !Number.isFinite(s.t)) continue;
      if (!Array.isArray(s.rgb) || s.rgb.length < 3) continue;
      const rgb: [number, number, number] = [
        clampRange(s.rgb[0], 0, 255, 0),
        clampRange(s.rgb[1], 0, 255, 0),
        clampRange(s.rgb[2], 0, 255, 0),
      ];
      stops.push({ id: `ai-stop-${stops.length}`, t: clampRange(s.t, 0, 1, 0), rgb });
    }
  }

  // A custom ramp needs at least two stops to be meaningful; if the model asked
  // for "custom" but gave us too few, drop the gradient rather than render junk.
  if (preset === "custom" && stops.length < 2) return undefined;

  return { preset, opacity, preserveLuma, customStops: stops };
}

/** Validate + normalize the model's full parsed response. */
export function normalizeResponse(raw: unknown): PresetResponse {
  const source = (raw ?? {}) as Record<string, unknown>;
  const presetName =
    typeof source.presetName === "string" && source.presetName.trim()
      ? source.presetName.trim()
      : "AI Custom Preset";
  const rationale =
    typeof source.rationale === "string" ? source.rationale.trim() : "";

  const curvePoints = sanitizeCurvePoints(source.curvePoints);
  const gradient = sanitizeGradient(source.gradient);

  return {
    presetName,
    rationale,
    settings: clampSettings(source.settings),
    ...(curvePoints ? { curvePoints } : {}),
    ...(gradient ? { gradient } : {}),
  };
}
