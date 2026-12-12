/**
 * The vocabulary of regions this build can select, and the words that reach
 * them. One table so the parser, the UI hints and the detectors can never drift
 * apart.
 *
 * Adding a WebGPU segmentation model later means adding rows here — nothing in
 * the shader, the edit model or the UI has to change.
 */

import { detectSky } from "./skyMask";
import {
  detectCoolAreas,
  detectFoliage,
  detectMutedAreas,
  detectSkinTones,
  detectVividAreas,
  detectWarmAreas,
  detectWater,
  selectHighlights,
  selectMidtones,
  selectShadows,
} from "./colorRegions";
import { DEFAULT_EXTENT, linearMask, radialMask } from "./geometric";
import type { MaskKind, MaskSource } from "./types";

export interface RegionDefinition {
  /** Canonical key. */
  key: string;
  /** Shown in the UI. */
  label: string;
  kind: MaskKind;
  /** Words that select this region. Longest are matched first. */
  words: string[];
  /**
   * Build the detector. `extent` only means something for geometric regions
   * ("the top THIRD"); detectors ignore it.
   */
  create(extent?: number): MaskSource;
  /** One-line explanation, shown as a UI hint. */
  note?: string;
}

export const REGIONS: RegionDefinition[] = [
  // --- Detected (probabilistic — confidence matters) ---
  {
    key: "sky",
    label: "sky",
    kind: "detected",
    words: ["sky", "skies", "clouds", "cloud", "heavens"],
    create: () => detectSky,
  },
  {
    key: "foliage",
    label: "foliage",
    kind: "detected",
    words: ["foliage", "greenery", "grass", "trees", "tree", "leaves", "plants", "lawn", "bushes"],
    create: () => detectFoliage,
  },
  {
    key: "skin",
    label: "skin tones",
    kind: "detected",
    words: ["skin", "skin tones", "skintones", "faces", "face", "complexion", "portrait"],
    create: () => detectSkinTones,
    note: "Selects the orange-red tone range (like Lightroom's HSL Orange) — it can also catch wood or sand. Tested to respond evenly across all skin tones.",
  },
  {
    key: "water",
    label: "water",
    kind: "detected",
    words: ["water", "sea", "ocean", "lake", "river", "waves"],
    create: () => detectWater,
    note: "Blue-leaning areas in the lower frame. Bright reflective water can read as sky — check the overlay.",
  },
  {
    key: "warm",
    label: "warm areas",
    kind: "detected",
    words: ["warm areas", "warm tones", "warm colours", "warm colors", "reds", "oranges"],
    create: () => detectWarmAreas,
  },
  {
    key: "cool",
    label: "cool areas",
    kind: "detected",
    words: ["cool areas", "cool tones", "cool colours", "cool colors", "blues", "teals"],
    create: () => detectCoolAreas,
  },
  {
    key: "vivid",
    label: "vivid areas",
    kind: "detected",
    words: ["vivid areas", "saturated areas", "the saturated bits", "colourful areas", "colorful areas"],
    create: () => detectVividAreas,
  },
  {
    key: "muted",
    label: "muted areas",
    kind: "detected",
    words: ["muted areas", "neutral areas", "greys", "grays", "dull areas"],
    create: () => detectMutedAreas,
  },

  // --- Tonal (defined by luminance — exact) ---
  {
    key: "shadows",
    label: "shadows",
    kind: "tonal",
    words: ["shadows", "shadow", "darks", "dark areas", "blacks"],
    create: () => selectShadows,
  },
  {
    key: "midtones",
    label: "midtones",
    kind: "tonal",
    words: ["midtones", "midtone", "mids"],
    create: () => selectMidtones,
  },
  {
    key: "highlights",
    label: "highlights",
    kind: "tonal",
    words: ["highlights", "highlight", "brights", "bright areas", "whites"],
    create: () => selectHighlights,
  },

  // --- Geometric (pure math — exact) ---
  {
    key: "top",
    label: "top",
    kind: "geometric",
    words: ["top", "upper", "sky area", "above"],
    create: (e) => linearMask("top", e ?? DEFAULT_EXTENT),
  },
  {
    key: "bottom",
    label: "bottom",
    kind: "geometric",
    words: ["bottom", "lower", "foreground", "ground", "below"],
    create: (e) => linearMask("bottom", e ?? DEFAULT_EXTENT),
  },
  {
    key: "left",
    label: "left side",
    kind: "geometric",
    words: ["left", "left side", "left hand side"],
    create: (e) => linearMask("left", e ?? DEFAULT_EXTENT),
  },
  {
    key: "right",
    label: "right side",
    kind: "geometric",
    words: ["right", "right side", "right hand side"],
    create: (e) => linearMask("right", e ?? DEFAULT_EXTENT),
  },
  {
    key: "center",
    label: "centre",
    kind: "geometric",
    words: ["center", "centre", "middle", "subject"],
    create: (e) => radialMask("center", e ?? 0.55),
  },
  {
    key: "edges",
    label: "edges",
    kind: "geometric",
    words: ["edges", "edge", "corners", "border", "surround", "vignette"],
    create: (e) => radialMask("edges", e ?? 0.55),
  },
];

/** Look a region up by key. */
export function findRegion(key: string): RegionDefinition | undefined {
  return REGIONS.find((r) => r.key === key);
}

/** Build the mask source for a region key, or null if unknown. */
export function resolveMaskSource(key: string, extent?: number): MaskSource | null {
  const def = findRegion(key);
  return def ? def.create(extent) : null;
}

/** Region labels grouped by kind, for UI hints. */
export function regionsByKind(): Record<MaskKind, string[]> {
  const out: Record<MaskKind, string[]> = { detected: [], tonal: [], geometric: [] };
  for (const r of REGIONS) out[r.kind].push(r.label);
  return out;
}
