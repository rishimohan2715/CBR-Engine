/**
 * Pure, GPU-free mapping from `DevelopSettings` (UI-scale numbers, matching
 * the Adobe Camera Raw ranges in lib/schema.ts) to shader-ready uniform
 * values. Kept framework/GL-free so it's unit-testable without a GPU context.
 */

import type { DevelopSettings, EffectSettings } from "../types";

export interface UniformPack {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  wbGain: [number, number, number];
  saturation: number;
  vibrance: number;
  texture: number;
  clarity: number;
  dehaze: number;
  sharpness: number;
  luminanceNR: number;
  colorNR: number;
  vignette: number;
  grain: number;
  grainSize: number;
  grainRoughness: number;
  shadowHSL: [number, number, number];
  midtoneHSL: [number, number, number];
  highlightHSL: [number, number, number];
  globalHSL: [number, number, number];
  /** Shared [blending 0..1, balance -1..1], mirrored for the three GPU masks. */
  shadowBB: [number, number];
  midtoneBB: [number, number];
  highlightBB: [number, number];
  gradingActive: boolean;

  /** HSL Color Mixer: [hueShift (norm), sat (norm), lum (norm)] */
  hslRed: [number, number, number];
  hslOrange: [number, number, number];
  hslYellow: [number, number, number];
  hslGreen: [number, number, number];
  hslAqua: [number, number, number];
  hslBlue: [number, number, number];
  hslPurple: [number, number, number];
  hslMagenta: [number, number, number];
  hslMixerActive: boolean;

  /** True when clarity/dehaze need the broad (large-radius) blur pass. */
  needsBroadBlur: boolean;
  /** True when sharpening/noise-reduction need the fine blur pass. Texture uses native-resolution taps. */
  needsFineBlur: boolean;
}

export interface EffectUniformPack {
  bloom: number;
  halation: number;
  halationTint: [number, number, number];
  flareIntensity: number;
  flareAngle: number;
  flareGhosts: number;
  flareChroma: number;
  flareStreak: number;
  flareThreshold: number;
  flareHaloSize: number;
  flareDispersal: number;
  flareStarburst: number;
  ca: number;
  leak: number;
  leakAngle: number;
  leakTint: [number, number, number];
  bleach: number;
  cornerSoft: number;
  dust: number;
  dustSeed: number;
  dustDensity: number;
  scratchDensity: number;
  crossProcess: number;
  proMist: number;
  filmBorder: number;
  barrelDistortion: number;
  filmFade: number;
  gateWeave: number;
  crtAmount: number;
  crtScanlines: number;
  crtVertical: number;
  crtLines: number;
  crtMask: number;
  crtCurve: number;
  crtGlow: number;
  crtNoise: number;
  crtRoll: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Reference "neutral" color temperature — gain is ~[1,1,1] at this value. */
export const REFERENCE_KELVIN = 6500;
const KELVIN_MIN = 2000;
const KELVIN_MAX = 50000;
/** Caps how strong the warm/cool tint gets at the extreme ends of the range. */
const MAX_TEMP_STRENGTH = 0.65;
const MAX_TINT_STRENGTH = 0.5;

/**
 * Lightroom convention: raising Temperature WARMS the image (compensating for
 * a light source assumed warmer than initially read), lowering it cools the
 * image. Both extremes of the very unbalanced 2000..50000 range are mapped to
 * comparable perceptual strength via a log ratio, since a linear mapping would
 * make the 2000..6500 "cool" side barely move while 6500..50000 dominates.
 */
export function kelvinToRgbGain(temperatureK: number): [number, number, number] {
  const t = clamp(temperatureK, KELVIN_MIN, KELVIN_MAX);
  const logRatio = Math.log(t / REFERENCE_KELVIN);
  let strength: number;
  if (logRatio >= 0) {
    const logMax = Math.log(KELVIN_MAX / REFERENCE_KELVIN);
    strength = (logRatio / logMax) * MAX_TEMP_STRENGTH;
  } else {
    const logMin = Math.log(KELVIN_MIN / REFERENCE_KELVIN); // negative
    strength = (logRatio / logMin) * -MAX_TEMP_STRENGTH;
  }
  return [1 + strength, 1, 1 - strength];
}

/** Applies the green/magenta tint slider on top of a temperature gain. */
export function applyTint(
  gain: [number, number, number],
  tint: number
): [number, number, number] {
  const norm = clamp(tint, -150, 150) / 150; // -1..1, + = magenta, - = green
  const [r, g, b] = gain;
  return [r, g * (1 - norm * MAX_TINT_STRENGTH), b];
}

function toUnit(value: number, min: number, max: number): number {
  return clamp((value - min) / (max - min), 0, 1);
}

function toBipolarUnit(value: number, max: number): number {
  return clamp(value / max, -1, 1);
}

/** Maps a full DevelopSettings object to shader-ready uniform values. */
export function settingsToUniforms(settings: DevelopSettings): UniformPack {
  const wbGain = applyTint(kelvinToRgbGain(settings.temperature), settings.tint);

  const toWheelHSL = (
    hue: number,
    sat: number,
    lum: number
  ): [number, number, number] => [
    toUnit(hue, 0, 359),
    toUnit(sat, 0, 100),
    toBipolarUnit(lum, 100),
  ];

  const gradingActive =
    settings.shadowSat > 0 || settings.shadowLum !== 0 ||
    settings.midtoneSat > 0 || settings.midtoneLum !== 0 ||
    settings.highlightSat > 0 || settings.highlightLum !== 0 ||
    settings.globalSat > 0 || settings.globalLum !== 0;
  const sharedBlending = toUnit(
    (settings.shadowBlending + settings.midtoneBlending + settings.highlightBlending) / 3,
    0,
    100
  );
  const sharedBalance = toBipolarUnit(
    (settings.shadowBalance + settings.midtoneBalance + settings.highlightBalance) / 3,
    100
  );

  return {
    exposure: settings.exposure,
    contrast: toBipolarUnit(settings.contrast, 100),
    highlights: toBipolarUnit(settings.highlights, 100),
    shadows: toBipolarUnit(settings.shadows, 100),
    whites: toBipolarUnit(settings.whites, 100),
    blacks: toBipolarUnit(settings.blacks, 100),
    wbGain,
    saturation: toBipolarUnit(settings.saturation, 100),
    vibrance: toBipolarUnit(settings.vibrance, 100),
    texture: toBipolarUnit(settings.texture, 100),
    clarity: toBipolarUnit(settings.clarity, 100),
    dehaze: toBipolarUnit(settings.dehaze, 100),
    sharpness: toUnit(settings.sharpness, 0, 150),
    luminanceNR: toUnit(settings.luminanceNR, 0, 100),
    colorNR: toUnit(settings.colorNR, 0, 100),
    vignette: toBipolarUnit(settings.vignetteAmount, 100),
    grain: toUnit(settings.grainAmount, 0, 100),
    grainSize: toUnit(settings.grainSize, 0, 100),
    grainRoughness: toUnit(settings.grainRoughness, 0, 100),
    shadowHSL: toWheelHSL(settings.shadowHue, settings.shadowSat, settings.shadowLum),
    midtoneHSL: toWheelHSL(settings.midtoneHue, settings.midtoneSat, settings.midtoneLum),
    highlightHSL: toWheelHSL(
      settings.highlightHue,
      settings.highlightSat,
      settings.highlightLum
    ),
    globalHSL: toWheelHSL(settings.globalHue, settings.globalSat, settings.globalLum),
    shadowBB: [sharedBlending, sharedBalance],
    midtoneBB: [sharedBlending, sharedBalance],
    highlightBB: [sharedBlending, sharedBalance],
    gradingActive,

    hslRed: [toBipolarUnit(settings.hslRedHue, 100), toBipolarUnit(settings.hslRedSat, 100), toBipolarUnit(settings.hslRedLum, 100)],
    hslOrange: [toBipolarUnit(settings.hslOrangeHue, 100), toBipolarUnit(settings.hslOrangeSat, 100), toBipolarUnit(settings.hslOrangeLum, 100)],
    hslYellow: [toBipolarUnit(settings.hslYellowHue, 100), toBipolarUnit(settings.hslYellowSat, 100), toBipolarUnit(settings.hslYellowLum, 100)],
    hslGreen: [toBipolarUnit(settings.hslGreenHue, 100), toBipolarUnit(settings.hslGreenSat, 100), toBipolarUnit(settings.hslGreenLum, 100)],
    hslAqua: [toBipolarUnit(settings.hslAquaHue, 100), toBipolarUnit(settings.hslAquaSat, 100), toBipolarUnit(settings.hslAquaLum, 100)],
    hslBlue: [toBipolarUnit(settings.hslBlueHue, 100), toBipolarUnit(settings.hslBlueSat, 100), toBipolarUnit(settings.hslBlueLum, 100)],
    hslPurple: [toBipolarUnit(settings.hslPurpleHue, 100), toBipolarUnit(settings.hslPurpleSat, 100), toBipolarUnit(settings.hslPurpleLum, 100)],
    hslMagenta: [toBipolarUnit(settings.hslMagentaHue, 100), toBipolarUnit(settings.hslMagentaSat, 100), toBipolarUnit(settings.hslMagentaLum, 100)],
    hslMixerActive: [
      settings.hslRedHue, settings.hslRedSat, settings.hslRedLum,
      settings.hslOrangeHue, settings.hslOrangeSat, settings.hslOrangeLum,
      settings.hslYellowHue, settings.hslYellowSat, settings.hslYellowLum,
      settings.hslGreenHue, settings.hslGreenSat, settings.hslGreenLum,
      settings.hslAquaHue, settings.hslAquaSat, settings.hslAquaLum,
      settings.hslBlueHue, settings.hslBlueSat, settings.hslBlueLum,
      settings.hslPurpleHue, settings.hslPurpleSat, settings.hslPurpleLum,
      settings.hslMagentaHue, settings.hslMagentaSat, settings.hslMagentaLum
    ].some((v) => v !== 0),

    needsBroadBlur: settings.clarity !== 0 || settings.dehaze !== 0,
    needsFineBlur:
      settings.sharpness !== 0 ||
      settings.luminanceNR !== 0 ||
      settings.colorNR !== 0,
  };
}

function hueToRgb(hueDeg: number): [number, number, number] {
  const h = ((hueDeg % 360) + 360) % 360;
  const s = 1, l = 0.5;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [r + m, g + m, b + m];
}

/** Maps the creative lab effects to shader-ready 0..1 values. */
export function effectsToUniforms(effects: EffectSettings): EffectUniformPack {
  return {
    bloom: toUnit(effects.bloomAmount, 0, 100),
    halation: toUnit(effects.halationAmount, 0, 100),
    halationTint: hueToRgb(effects.halationHue),
    flareIntensity: toUnit(effects.flareIntensity, 0, 100),
    flareAngle: (clamp(effects.flareAngle, -180, 180) * Math.PI) / 180,
    flareGhosts: Math.round(clamp(effects.flareGhosts, 1, 8)),
    flareChroma: toUnit(effects.flareChroma, 0, 100),
    flareStreak: toUnit(effects.flareStreak, 0, 100),
    flareThreshold: clamp(effects.flareThreshold, 0, 100) / 100,
    flareHaloSize: clamp(effects.flareHaloSize, 0, 100) / 100,
    flareDispersal: clamp(effects.flareDispersal, 0, 100) / 100,
    flareStarburst: toUnit(effects.flareStarburst, 0, 100),
    ca: toUnit(effects.caAmount, 0, 100),
    leak: toUnit(effects.leakAmount, 0, 100),
    leakAngle: (clamp(effects.leakAngle, -180, 180) * Math.PI) / 180,
    leakTint: hueToRgb(effects.leakHue),
    bleach: toUnit(effects.bleachAmount, 0, 100),
    cornerSoft: toUnit(effects.cornerSoftness, 0, 100),
    dust: toUnit(effects.dustAmount, 0, 100),
    dustSeed: clamp(effects.dustSeed, 0, 100),
    dustDensity: clamp(effects.dustDensity, 0, 100) / 100,
    scratchDensity: clamp(effects.scratchDensity, 0, 100) / 100,
    crossProcess: toUnit(effects.crossProcess, 0, 100),
    proMist: toUnit(effects.proMist, 0, 100),
    filmBorder: toUnit(effects.filmBorder, 0, 100),
    barrelDistortion: clamp(effects.barrelDistortion, -100, 100) / 100,
    filmFade: toUnit(effects.filmFade, 0, 100),
    gateWeave: toUnit(effects.gateWeave, 0, 100),
    crtAmount: toUnit(effects.crtAmount, 0, 100),
    crtScanlines: toUnit(effects.crtScanlines, 0, 100),
    crtVertical: effects.crtScanMode === 1 ? 1 : 0,
    crtLines: clamp(effects.crtLines, 40, 360),
    crtMask: toUnit(effects.crtMask, 0, 100),
    crtCurve: toUnit(effects.crtCurve, 0, 100),
    crtGlow: toUnit(effects.crtGlow, 0, 100),
    crtNoise: toUnit(effects.crtNoise, 0, 100),
    crtRoll: toUnit(effects.crtRoll, 0, 100),
  };
}

// ---------------------------------------------------------------------------
// Wheel luminance-weight math, mirrored in pure TS from the GLSL shader so it
// can be unit-tested without a GPU context. Inputs are already-normalized
// (luma 0..1, blending 0..1, balance -1..1), matching the shader's uniforms.
// ---------------------------------------------------------------------------

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Shared Lightroom-style Blending and Balance weighting. These functions
// mirror the fragment shader for the range preview.
//
// blending is 0..1 (already normalized), balance is -1..1.

/** SHADOWS: a shelf anchored at the dark end, feathering upward. */
export function shadowWeight(luma: number, blending: number, balance: number): number {
  const b = clamp(blending, 0, 1);
  const feather = lerp(0.06, 0.3, b);
  const split = 0.35 - clamp(balance, -1, 1) * 0.25;
  return 1 - smoothstep(split - feather, split + feather, luma);
}

/** HIGHLIGHTS: a shelf anchored at the bright end, feathering downward. */
export function highlightWeight(luma: number, blending: number, balance: number): number {
  const b = clamp(blending, 0, 1);
  const feather = lerp(0.06, 0.3, b);
  const split = 0.65 - clamp(balance, -1, 1) * 0.25;
  return smoothstep(split - feather, split + feather, luma);
}

/** MIDTONES: a symmetric bump centered in the tonal range. */
export function midtoneWeight(luma: number, blending: number, balance: number): number {
  const b = clamp(blending, 0, 1);
  const center = clamp(0.5 + clamp(balance, -1, 1) * 0.18, 0.02, 0.98);
  const radius = lerp(0.24, 0.42, b);
  return 1 - smoothstep(0, radius, Math.abs(luma - center));
}
