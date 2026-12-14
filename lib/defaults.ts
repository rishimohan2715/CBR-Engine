import type {
  CropState,
  CurvePoint,
  DevelopSettings,
  EffectSettings,
  GradientMapState,
} from "./types";

/** Neutral starting point for a freshly-loaded image — no adjustment applied. */
export const DEFAULT_DEVELOP_SETTINGS: DevelopSettings = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 6500,
  tint: 0,
  saturation: 0,
  vibrance: 0,
  shadowHue: 0,
  shadowSat: 0,
  shadowLum: 0,
  shadowBlending: 50,
  shadowBalance: 0,
  midtoneHue: 0,
  midtoneSat: 0,
  midtoneLum: 0,
  midtoneBlending: 50,
  midtoneBalance: 0,
  highlightHue: 0,
  highlightSat: 0,
  highlightLum: 0,
  highlightBlending: 50,
  highlightBalance: 0,
  globalHue: 0,
  globalSat: 0,
  globalLum: 0,
  hslRedHue: 0,
  hslRedSat: 0,
  hslRedLum: 0,
  hslOrangeHue: 0,
  hslOrangeSat: 0,
  hslOrangeLum: 0,
  hslYellowHue: 0,
  hslYellowSat: 0,
  hslYellowLum: 0,
  hslGreenHue: 0,
  hslGreenSat: 0,
  hslGreenLum: 0,
  hslAquaHue: 0,
  hslAquaSat: 0,
  hslAquaLum: 0,
  hslBlueHue: 0,
  hslBlueSat: 0,
  hslBlueLum: 0,
  hslPurpleHue: 0,
  hslPurpleSat: 0,
  hslPurpleLum: 0,
  hslMagentaHue: 0,
  hslMagentaSat: 0,
  hslMagentaLum: 0,
  texture: 0,
  clarity: 0,
  dehaze: 0,
  vignetteAmount: 0,
  sharpness: 0,
  luminanceNR: 0,
  colorNR: 0,
  grainAmount: 0,
  grainSize: 25,
  grainRoughness: 50,
};

/** All creative lab effects off. */
export const DEFAULT_EFFECTS: EffectSettings = {
  bloomAmount: 0,
  halationAmount: 0,
  halationHue: 15,
  flareIntensity: 0,
  flareAngle: 0,
  flareGhosts: 4,
  flareChroma: 50,
  flareStreak: 0,
  flareThreshold: 70,
  flareHaloSize: 33,
  flareDispersal: 35,
  flareStarburst: 0,
  caAmount: 0,
  leakAmount: 0,
  leakAngle: 0,
  leakHue: 25,
  bleachAmount: 0,
  cornerSoftness: 0,
  dustAmount: 0,
  dustSeed: 0,
  dustDensity: 50,
  scratchDensity: 50,
  crossProcess: 0,
  proMist: 0,
  filmBorder: 0,
  barrelDistortion: 0,
  filmFade: 0,
  gateWeave: 0,
};

/** Starting point for a freshly-created custom gradient (indigo -> amber). */
const DEFAULT_CUSTOM_STOPS: GradientMapState["customStops"] = [
  { id: "stop-0", t: 0, rgb: [24, 20, 60] },
  { id: "stop-1", t: 1, rgb: [255, 176, 60] },
];

/** Gradient map off by default (opacity 0, no preset engaged). */
export const DEFAULT_GRADIENT_MAP: GradientMapState = {
  preset: "none",
  opacity: 0,
  preserveLuma: false,
  customStops: DEFAULT_CUSTOM_STOPS,
};

/** Identity tone curve: straight diagonal, no remapping. */
export const DEFAULT_CURVE_POINTS: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 255, y: 255 },
];

/** Full frame, no rotation. */
export const DEFAULT_CROP: CropState = { x: 0, y: 0, w: 1, h: 1, angle: 0, rotation: 0 };
