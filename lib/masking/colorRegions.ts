/**
 * Colour- and tone-defined regions.
 *
 * Two honest categories here, and the distinction matters:
 *
 *   TONAL (shadows / midtones / highlights) are not *detected* — they are
 *   *defined* by luminance. There is nothing to be uncertain about, so they
 *   report full confidence and the UI doesn't ask you to verify them.
 *
 *   DETECTED (foliage / skin tones) are inferred from colour, so they are
 *   probabilistic and carry a real confidence score.
 *
 * A deliberate naming choice: the skin detector is labelled "skin tones", not
 * "faces". It selects a hue/saturation range the way Lightroom's HSL Orange
 * band does — so it will also catch wood, sand and terracotta. Calling it what
 * it actually is keeps the promise honest; true face detection needs a model
 * and is a separate, clearly-labelled tier.
 */

import { band, buildColorGrid, clamp01, finalizeMask, smoothstep } from "./grid";
import { detectSky } from "./skyMask";
import type { MaskSource, RegionMask, SourceImage } from "./types";

/**
 * Foliage: green-dominant with real colour in it. Requiring green to beat BOTH
 * red and blue rejects yellow-ish and cyan-ish surfaces, and the saturation
 * floor rejects neutral greys that merely lean a touch green.
 */
export const detectFoliage: MaskSource = (image: SourceImage): RegionMask => {
  const grid = buildColorGrid(image);
  const { width, height, r, g, b, sat, lum } = grid;
  const score = new Float32Array(width * height);

  for (let i = 0; i < score.length; i++) {
    const greenLead = g[i]! - Math.max(r[i]!, b[i]!);
    const greenness = smoothstep(0.01, 0.12, greenLead);
    const colourful = smoothstep(0.08, 0.22, sat[i]!);
    // Exclude near-black, where hue is meaningless noise.
    const notBlack = smoothstep(0.04, 0.12, lum[i]!);
    score[i] = Math.min(greenness, colourful, notBlack);
  }
  return finalizeMask("foliage", "detected", score, width, height, [0.02, 0.92]);
};

/**
 * Skin tones: the orange-red hue band, at moderate saturation and above the
 * noise floor. Soft-edged on every axis so a face doesn't acquire a hard
 * outline when it's adjusted.
 */
export const detectSkinTones: MaskSource = (image: SourceImage): RegionMask => {
  const grid = buildColorGrid(image);
  const { width, height, hue, sat, lum, r, g, b } = grid;
  const score = new Float32Array(width * height);

  for (let i = 0; i < score.length; i++) {
    // Skin sits roughly 5°–50° on the hue wheel. Hue is essentially invariant
    // across skin tones — deep and fair skin both land near 20°–30°.
    const hueFit = band(hue[i]!, 5, 50, 12);
    // Too flat and it's a neutral; too vivid and it's a traffic cone.
    const satFit = band(sat[i]!, 0.1, 0.66, 0.1);
    // Luminance is the ONE axis that varies systematically with skin tone, so
    // gating on it hard is exactly how naive skin detectors end up working
    // badly on dark skin — and on very fair skin at the other end. An earlier
    // version of this used band(0.15, 0.95), which scored the deepest tones at
    // 0.35 and the lightest at 0.78 while mid tones got 1.0: the spoken edit
    // literally applied at a third of the strength on darker subjects.
    //
    // So this now excludes only near-black, where hue is numerically
    // meaningless noise rather than a colour. The hue/saturation/ordering cues
    // carry the actual discrimination. See skintone-fairness.test.ts, which
    // fails if the spread across the Fitzpatrick range ever regresses.
    const lumFit = band(lum[i]!, 0.05, 0.99, 0.035);
    // Skin always has red leading green leading blue.
    const ordering = r[i]! > g[i]! && g[i]! >= b[i]! ? 1 : 0;
    score[i] = clamp01(Math.min(hueFit, satFit, lumFit) * ordering);
  }
  // Skin is normally a modest slice of a frame; claiming most of the image is
  // a strong sign we've latched onto sand or a wooden wall instead.
  return finalizeMask("skin tones", "detected", score, width, height, [0.005, 0.55]);
};

/**
 * Water: blue that ISN'T the sky.
 *
 * Sky and water are frequently the same colour, so colour alone can't separate
 * them. A vertical prior alone doesn't either — a sky that reaches below the
 * midline gets claimed as water right above the horizon, which is exactly what
 * an earlier version of this did. The reliable discriminator is the one the sky
 * detector already encodes: sky is the contiguous blue run from the TOP of the
 * frame. So we run it and subtract it, then keep the downward bias for what's
 * left.
 *
 * Honest limitation: bright specular or reflective water reads much like sky,
 * so confidence and the overlay matter more here than for most regions.
 */
export const detectWater: MaskSource = (image: SourceImage): RegionMask => {
  const grid = buildColorGrid(image);
  const { width, height, hue, sat, lum } = grid;
  // Same grid dimensions, so the two masks are index-aligned.
  const sky = detectSky(image);
  const score = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    // Weight rises going down the frame; nothing in the top fifth is water.
    const fy = height <= 1 ? 1 : y / (height - 1);
    const vertical = smoothstep(0.18, 0.4, fy);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const hueFit = band(hue[i]!, 170, 255, 25);
      const colourful = smoothstep(0.08, 0.2, sat[i]!);
      // Exclude blown highlights, which are nearly always sky or glare.
      const notBlown = 1 - smoothstep(0.82, 0.95, lum[i]!);
      const notBlack = smoothstep(0.03, 0.1, lum[i]!);
      const notSky = 1 - sky.data[i]! / 255;
      score[i] = Math.min(hueFit, colourful, notBlown, notBlack) * vertical * notSky;
    }
  }
  return finalizeMask("water", "detected", score, width, height, [0.02, 0.8]);
};

/**
 * Hue-direction regions. Using cos() of the hue angle handles the 0°/360° wrap
 * naturally — a red at 358° and one at 2° are equally warm, which a plain
 * numeric range would get wrong.
 */
function hueDirectionRegion(label: string, centerDeg: number): MaskSource {
  return (image: SourceImage): RegionMask => {
    const grid = buildColorGrid(image);
    const { width, height, hue, sat, lum } = grid;
    const score = new Float32Array(width * height);
    const centerRad = (centerDeg * Math.PI) / 180;
    for (let i = 0; i < score.length; i++) {
      const alignment = Math.cos((hue[i]! * Math.PI) / 180 - centerRad);
      // A neutral grey has no meaningful hue, so it belongs to neither side.
      const colourful = smoothstep(0.1, 0.25, sat[i]!);
      const notBlack = smoothstep(0.03, 0.1, lum[i]!);
      score[i] = Math.min(smoothstep(0.25, 0.8, alignment), colourful, notBlack);
    }
    return finalizeMask(label, "detected", score, width, height, [0.02, 0.95]);
  };
}

/** Reds / oranges / yellows. */
export const detectWarmAreas = hueDirectionRegion("warm areas", 30);
/** Cyans / blues. */
export const detectCoolAreas = hueDirectionRegion("cool areas", 210);

/** Already-vivid areas — useful for reining in an over-saturated patch. */
export const detectVividAreas: MaskSource = (image: SourceImage): RegionMask => {
  const grid = buildColorGrid(image);
  const { width, height, sat, lum } = grid;
  const score = new Float32Array(width * height);
  for (let i = 0; i < score.length; i++) {
    score[i] = Math.min(smoothstep(0.35, 0.68, sat[i]!), smoothstep(0.03, 0.1, lum[i]!));
  }
  return finalizeMask("vivid areas", "detected", score, width, height, [0.01, 0.95]);
};

/** Near-neutral areas — greys, concrete, overcast, washed-out patches. */
export const detectMutedAreas: MaskSource = (image: SourceImage): RegionMask => {
  const grid = buildColorGrid(image);
  const { width, height, sat, lum } = grid;
  const score = new Float32Array(width * height);
  for (let i = 0; i < score.length; i++) {
    score[i] = Math.min(1 - smoothstep(0.08, 0.28, sat[i]!), smoothstep(0.03, 0.1, lum[i]!));
  }
  return finalizeMask("muted areas", "detected", score, width, height, [0.01, 0.95]);
};

/** Luminance-band regions. Defined, not detected — hence `tonal`. */
function luminanceRegion(
  label: string,
  weight: (lum: number) => number
): MaskSource {
  return (image: SourceImage): RegionMask => {
    const grid = buildColorGrid(image);
    const { width, height, lum } = grid;
    const score = new Float32Array(width * height);
    for (let i = 0; i < score.length; i++) score[i] = clamp01(weight(lum[i]!));
    return finalizeMask(label, "tonal", score, width, height);
  };
}

/** Dark end, feathering upward. */
export const selectShadows = luminanceRegion("shadows", (l) => 1 - smoothstep(0.12, 0.45, l));
/** Symmetric bump around the middle. */
export const selectMidtones = luminanceRegion("midtones", (l) => 1 - smoothstep(0, 0.3, Math.abs(l - 0.5)));
/** Bright end, feathering downward. */
export const selectHighlights = luminanceRegion("highlights", (l) => smoothstep(0.55, 0.88, l));
