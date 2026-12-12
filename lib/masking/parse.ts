/**
 * "Say it" → (region, adjustment).
 *
 * Deliberately a local, deterministic parser rather than an LLM call. For the
 * phrasings people actually use for local edits ("darken the sky a bit", "warm
 * up the skin tones", "brighten the top third") a table of keywords beats a
 * model on every axis that matters: instant, free, offline, and — because it's
 * pure — genuinely unit-testable. The colorist can be layered on later for
 * phrasings this misses; it would emit this same structure, so nothing
 * downstream changes.
 */

import { REGIONS } from "./registry";
import type { LocalAdjustment } from "./types";

export interface LocalEditRequest {
  /** Region key, matching a `REGIONS` entry. */
  region: string;
  /** Reach of a geometric region ("the top THIRD"); undefined = that region's default. */
  extent?: number;
  /** The parsed adjustment, already scaled by any intensity words. */
  adjustment: LocalAdjustment;
  /** Human-readable echo of what we understood, shown in the UI for trust. */
  summary: string;
}

/** Intensity modifiers scale the whole adjustment. */
const INTENSIFIERS: { words: string[]; factor: number }[] = [
  { words: ["slightly", "a bit", "a touch", "a little", "subtly", "gently", "barely", "a tad"], factor: 0.5 },
  { words: ["a lot", "much", "way", "really", "heavily", "strongly", "hard", "massively", "dramatically"], factor: 1.7 },
];

/** Fractions that set how far a geometric region reaches. */
const EXTENTS: { words: string[]; extent: number }[] = [
  { words: ["quarter"], extent: 0.25 },
  { words: ["third"], extent: 0.33 },
  { words: ["half"], extent: 0.5 },
];

/**
 * Direction keywords → a base adjustment. Values are deliberately moderate: a
 * spoken local edit should read as confident but tasteful, and everything is
 * clamped again before it reaches the shader.
 */
const DIRECTIONS: { words: string[]; apply: (a: LocalAdjustment) => void; label: string }[] = [
  {
    words: ["darken", "darker", "pull down", "bring down", "lower", "reduce", "deepen", "dark"],
    apply: (a) => void (a.exposure -= 0.7),
    label: "darker",
  },
  {
    words: ["brighten", "brighter", "lighten", "lighter", "lift", "raise", "boost", "bright"],
    apply: (a) => void (a.exposure += 0.6),
    label: "brighter",
  },
  {
    words: ["cool", "cooler", "colder", "bluer", "cool down"],
    apply: (a) => void (a.tempShift -= 0.5),
    label: "cooler",
  },
  {
    words: ["warm", "warmer", "warmed", "warm up", "golden", "oranger"],
    apply: (a) => void (a.tempShift += 0.5),
    label: "warmer",
  },
  {
    words: ["saturate", "punch", "punchier", "pop", "vivid", "richer", "more colour", "more color", "greener"],
    apply: (a) => void (a.saturation += 0.4),
    label: "more saturated",
  },
  {
    words: ["desaturate", "mute", "flatten", "wash out", "drain", "dull down"],
    apply: (a) => void (a.saturation -= 0.4),
    label: "less saturated",
  },
  {
    words: ["more contrast", "add contrast", "contrastier", "crunch", "crunchier", "harder"],
    apply: (a) => void (a.contrast += 0.35),
    label: "more contrast",
  },
  {
    words: ["less contrast", "soften", "softer", "flatter", "reduce contrast", "lift the blacks"],
    apply: (a) => void (a.contrast -= 0.35),
    label: "less contrast",
  },
];

/** Word-boundary-aware phrase test, so "top" doesn't match inside "laptop". */
function mentions(haystack: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, "i").test(haystack);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Parse a spoken local edit. Returns null when there is no region we can
 * select, or no recognizable direction — the UI then says so plainly instead
 * of guessing and applying something unasked-for.
 */
export function parseLocalEdit(sentence: string): LocalEditRequest | null {
  const text = ` ${sentence.toLowerCase().trim()} `;
  if (!text.trim()) return null;

  // Match the LONGEST region phrase first, so "skin tones" beats "skin" and
  // "left side" beats "left".
  let matched: { key: string; word: string } | null = null;
  for (const region of REGIONS) {
    for (const w of region.words) {
      if (!mentions(text, w)) continue;
      if (!matched || w.length > matched.word.length) {
        matched = { key: region.key, word: w };
      }
    }
  }
  if (!matched) return null;

  const adjustment: LocalAdjustment = {
    exposure: 0,
    tempShift: 0,
    saturation: 0,
    contrast: 0,
    strength: 1,
  };

  const labels: string[] = [];
  for (const dir of DIRECTIONS) {
    if (dir.words.some((w) => mentions(text, w))) {
      dir.apply(adjustment);
      labels.push(dir.label);
    }
  }
  if (labels.length === 0) return null;

  let factor = 1;
  for (const mod of INTENSIFIERS) {
    if (mod.words.some((w) => mentions(text, w))) {
      factor = mod.factor;
      break;
    }
  }
  adjustment.exposure = clamp(adjustment.exposure * factor, -2, 2);
  adjustment.tempShift = clamp(adjustment.tempShift * factor, -1, 1);
  adjustment.saturation = clamp(adjustment.saturation * factor, -1, 1);
  adjustment.contrast = clamp(adjustment.contrast * factor, -1, 1);

  const extentMatch = EXTENTS.find((e) => e.words.some((w) => mentions(text, w)));

  const region = REGIONS.find((r) => r.key === matched!.key)!;
  return {
    region: region.key,
    extent: extentMatch?.extent,
    adjustment,
    summary: `${region.label} → ${labels.join(", ")}`,
  };
}

/** The region names this build can select, for UI hints. */
export function supportedRegions(): string[] {
  return REGIONS.map((r) => r.label);
}
