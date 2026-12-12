/**
 * "Rishi's Top Picks" — A curated library of 10 vintage-inspired develop
 * presets. Each preset contains full DevelopSettings plus optional tone curve
 * points and gradient map state for a complete, ready-to-apply look.
 */

import type { CurvePoint, DevelopSettings, GradientMapState } from "./types";

export interface DevelopPreset {
  id: string;
  name: string;
  description: string;
  settings: DevelopSettings;
  curvePoints?: CurvePoint[];
  gradient?: GradientMapState;
}

export interface PresetCollection {
  id: string;
  label: string;
  presets: DevelopPreset[];
}

const base: DevelopSettings = {
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
  temperature: 6500, tint: 0, saturation: 0, vibrance: 0,
  shadowHue: 0, shadowSat: 0, shadowLum: 0, shadowBlending: 50, shadowBalance: 0,
  midtoneHue: 0, midtoneSat: 0, midtoneLum: 0, midtoneBlending: 50, midtoneBalance: 0,
  highlightHue: 0, highlightSat: 0, highlightLum: 0, highlightBlending: 50, highlightBalance: 0,
  globalHue: 0, globalSat: 0, globalLum: 0,
  hslRedHue: 0, hslRedSat: 0, hslRedLum: 0,
  hslOrangeHue: 0, hslOrangeSat: 0, hslOrangeLum: 0,
  hslYellowHue: 0, hslYellowSat: 0, hslYellowLum: 0,
  hslGreenHue: 0, hslGreenSat: 0, hslGreenLum: 0,
  hslAquaHue: 0, hslAquaSat: 0, hslAquaLum: 0,
  hslBlueHue: 0, hslBlueSat: 0, hslBlueLum: 0,
  hslPurpleHue: 0, hslPurpleSat: 0, hslPurpleLum: 0,
  hslMagentaHue: 0, hslMagentaSat: 0, hslMagentaLum: 0,
  texture: 0, clarity: 0, dehaze: 0, vignetteAmount: 0, sharpness: 0,
  luminanceNR: 0, colorNR: 0, grainAmount: 0, grainSize: 25, grainRoughness: 50,
};

function preset(overrides: Partial<DevelopSettings>): DevelopSettings {
  return { ...base, ...overrides };
}

export const PRESET_COLLECTIONS: PresetCollection[] = [
  {
    id: "rishis-top-picks",
    label: "Rishi's Top Picks",
    presets: [
      {
        id: "kodak-portra-400",
        name: "Kodak Portra 400",
        description: "Warm skin tones, soft contrast, lifted shadows — the portrait film classic.",
        settings: preset({
          exposure: 0.3, contrast: -10, highlights: -20, shadows: 25,
          blacks: 20, temperature: 6800, tint: 5, saturation: -8, vibrance: 15,
          shadowHue: 35, shadowSat: 12, highlightHue: 45, highlightSat: 18,
          grainAmount: 25, grainSize: 30, grainRoughness: 45,
          clarity: 5, vignetteAmount: -8,
        }),
        curvePoints: [
          { x: 0, y: 15 }, { x: 50, y: 55 }, { x: 180, y: 195 }, { x: 255, y: 245 }
        ],
      },
      {
        id: "fuji-superia",
        name: "Fuji Superia 400",
        description: "Cool greens, muted reds, punchy but natural — the everyday film look.",
        settings: preset({
          exposure: 0.15, contrast: 10, highlights: -15, shadows: 15,
          blacks: 15, temperature: 6200, tint: -5, saturation: -5, vibrance: 20,
          shadowHue: 180, shadowSat: 10, highlightHue: 80, highlightSat: 12,
          grainAmount: 30, grainSize: 28, grainRoughness: 55,
          clarity: 8,
        }),
        curvePoints: [
          { x: 0, y: 10 }, { x: 60, y: 50 }, { x: 200, y: 215 }, { x: 255, y: 250 }
        ],
      },
      {
        id: "cinestill-800t",
        name: "CineStill 800T",
        description: "Tungsten-balanced, halation glow, neon-lit night aesthetic.",
        settings: preset({
          exposure: 0.1, contrast: 15, highlights: -25, shadows: 10,
          blacks: 10, temperature: 5400, tint: -8, saturation: 5, vibrance: 12,
          shadowHue: 210, shadowSat: 20, highlightHue: 30, highlightSat: 25,
          midtoneHue: 250, midtoneSat: 8,
          grainAmount: 35, grainSize: 35, grainRoughness: 60,
          clarity: 10, vignetteAmount: -12,
        }),
        curvePoints: [
          { x: 0, y: 8 }, { x: 55, y: 45 }, { x: 195, y: 210 }, { x: 255, y: 250 }
        ],
      },
      {
        id: "70s-faded",
        name: "70s Faded",
        description: "Sun-bleached warmth, heavy fade, low saturation — old photo album vibes.",
        settings: preset({
          exposure: 0.2, contrast: -15, highlights: -10, shadows: 30,
          blacks: 40, whites: -10, temperature: 7200, tint: 8, saturation: -20, vibrance: 5,
          shadowHue: 40, shadowSat: 18, highlightHue: 50, highlightSat: 15,
          grainAmount: 50, grainSize: 40, grainRoughness: 65,
          clarity: -5, vignetteAmount: -15,
        }),
        curvePoints: [
          { x: 0, y: 30 }, { x: 60, y: 65 }, { x: 200, y: 200 }, { x: 255, y: 235 }
        ],
      },
      {
        id: "golden-hour",
        name: "Golden Hour",
        description: "Warm amber glow, rich oranges, soft shadows — perpetual sunset.",
        settings: preset({
          exposure: 0.15, contrast: 5, highlights: -15, shadows: 20,
          blacks: 10, temperature: 7500, tint: 10, saturation: 5, vibrance: 18,
          shadowHue: 25, shadowSat: 15, highlightHue: 40, highlightSat: 25,
          midtoneHue: 35, midtoneSat: 10,
          grainAmount: 15, grainSize: 25, grainRoughness: 40,
          clarity: 10, dehaze: 5, vignetteAmount: -10,
        }),
      },
      {
        id: "teal-and-orange",
        name: "Teal & Orange",
        description: "The Hollywood blockbuster grade — complementary split toning.",
        settings: preset({
          exposure: 0.05, contrast: 20, highlights: -20, shadows: -10,
          blacks: -5, temperature: 6200, tint: 0, saturation: -5, vibrance: 15,
          shadowHue: 200, shadowSat: 25, highlightHue: 35, highlightSat: 28,
          midtoneHue: 210, midtoneSat: 8,
          grainAmount: 10, grainSize: 20, grainRoughness: 35,
          clarity: 15, vignetteAmount: -15, dehaze: 5,
        }),
        curvePoints: [
          { x: 0, y: 5 }, { x: 55, y: 40 }, { x: 200, y: 220 }, { x: 255, y: 255 }
        ],
      },
      {
        id: "noir-classic",
        name: "Noir Classic",
        description: "Deep blacks, silver highlights, dramatic contrast — black & white film noir.",
        settings: preset({
          exposure: -0.2, contrast: 35, highlights: 15, shadows: -30,
          blacks: -20, temperature: 6000, tint: 0, saturation: -100, vibrance: 0,
          grainAmount: 40, grainSize: 30, grainRoughness: 70,
          clarity: 25, vignetteAmount: -25,
        }),
        curvePoints: [
          { x: 0, y: 0 }, { x: 45, y: 25 }, { x: 120, y: 140 }, { x: 200, y: 230 }, { x: 255, y: 255 }
        ],
      },
      {
        id: "pastel-dream",
        name: "Pastel Dream",
        description: "Soft, desaturated pastels, lifted blacks, airy and ethereal.",
        settings: preset({
          exposure: 0.4, contrast: -20, highlights: -30, shadows: 40,
          blacks: 30, whites: -15, temperature: 6800, tint: 5, saturation: -25, vibrance: 10,
          shadowHue: 270, shadowSat: 10, highlightHue: 180, highlightSat: 8,
          grainAmount: 20, grainSize: 20, grainRoughness: 35,
          clarity: -10, dehaze: -10,
        }),
        curvePoints: [
          { x: 0, y: 25 }, { x: 80, y: 90 }, { x: 180, y: 195 }, { x: 255, y: 240 }
        ],
      },
      {
        id: "midnight-moody",
        name: "Midnight Moody",
        description: "Dark, underexposed, desaturated cool tones — brooding and cinematic.",
        settings: preset({
          exposure: -0.5, contrast: 25, highlights: -20, shadows: -20,
          blacks: -15, temperature: 5800, tint: -5, saturation: -15, vibrance: 8,
          shadowHue: 220, shadowSat: 18, highlightHue: 200, highlightSat: 10,
          grainAmount: 20, grainSize: 25, grainRoughness: 50,
          clarity: 15, dehaze: 10, vignetteAmount: -20,
        }),
        curvePoints: [
          { x: 0, y: 0 }, { x: 50, y: 35 }, { x: 190, y: 200 }, { x: 255, y: 245 }
        ],
      },
      {
        id: "agfa-vista",
        name: "Agfa Vista 200",
        description: "Saturated primaries, slightly green midtones, contrasty — the budget film charm.",
        settings: preset({
          exposure: 0.1, contrast: 12, highlights: -10, shadows: 10,
          blacks: 12, temperature: 6600, tint: -3, saturation: 10, vibrance: 18,
          shadowHue: 120, shadowSat: 8, highlightHue: 55, highlightSat: 15,
          midtoneHue: 100, midtoneSat: 6,
          grainAmount: 35, grainSize: 32, grainRoughness: 55,
          clarity: 8, vignetteAmount: -10,
        }),
        curvePoints: [
          { x: 0, y: 8 }, { x: 55, y: 48 }, { x: 200, y: 215 }, { x: 255, y: 252 }
        ],
      },
    ],
  },
];

/** Convenience: Get a flat list of all presets across all collections. */
export function getAllPresets(): DevelopPreset[] {
  return PRESET_COLLECTIONS.flatMap((c) => c.presets);
}

/** Look up a specific preset by its unique ID. */
export function getPresetById(id: string): DevelopPreset | undefined {
  return getAllPresets().find((p) => p.id === id);
}
