import { describe, expect, it } from "vitest";
import { detectSky, invertMask } from "../masking/skyMask";
import { parseLocalEdit, supportedRegions } from "../masking/parse";
import { REGIONS, resolveMaskSource } from "../masking/registry";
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
} from "../masking/colorRegions";
import { linearMask, radialMask } from "../masking/geometric";
import { isLocalAdjustmentActive, NEUTRAL_LOCAL_ADJUSTMENT, type SourceImage } from "../masking/types";

/** Build a test image from a per-pixel color function. */
function makeImage(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number]
): SourceImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

const BLUE_SKY: [number, number, number] = [120, 170, 235];
const GREEN_GRASS: [number, number, number] = [70, 120, 50];
const WHITE_SKY: [number, number, number] = [235, 238, 240];
const DARK_ROCK: [number, number, number] = [40, 38, 36];

/** Average mask weight (0..1) over a fractional vertical band of the mask. */
function bandMean(
  mask: { data: Uint8Array; width: number; height: number },
  fromFrac: number,
  toFrac: number
): number {
  const y0 = Math.floor(mask.height * fromFrac);
  const y1 = Math.max(y0 + 1, Math.floor(mask.height * toFrac));
  let sum = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < mask.width; x++) {
      sum += mask.data[y * mask.width + x]! / 255;
      n++;
    }
  }
  return n > 0 ? sum / n : 0;
}

describe("detectSky — blue sky over ground", () => {
  const img = makeImage(240, 180, (_x, y) => (y < 90 ? BLUE_SKY : GREEN_GRASS));
  const mask = detectSky(img);

  it("finds roughly the top half", () => {
    expect(mask.coverage).toBeGreaterThan(0.35);
    expect(mask.coverage).toBeLessThan(0.6);
  });

  it("is confident", () => {
    expect(mask.confidence).toBeGreaterThan(0.6);
  });

  it("masks the sky and spares the ground", () => {
    expect(bandMean(mask, 0, 0.4)).toBeGreaterThan(0.9);
    expect(bandMean(mask, 0.65, 1)).toBeLessThan(0.05);
  });

  it("labels itself sky", () => {
    expect(mask.label).toBe("sky");
  });
});

describe("detectSky — overcast (bright, colorless) sky", () => {
  it("still finds it via the achromatic cue", () => {
    const img = makeImage(240, 180, (_x, y) => (y < 90 ? WHITE_SKY : DARK_ROCK));
    const mask = detectSky(img);
    expect(mask.coverage).toBeGreaterThan(0.3);
    expect(mask.confidence).toBeGreaterThan(0.5);
    expect(bandMean(mask, 0, 0.4)).toBeGreaterThan(0.9);
  });
});

describe("detectSky — rejects false positives", () => {
  it("returns almost nothing for a photo with no sky", () => {
    const img = makeImage(240, 180, () => GREEN_GRASS);
    const mask = detectSky(img);
    expect(mask.coverage).toBeLessThan(0.02);
    expect(mask.confidence).toBeLessThan(0.2);
  });

  it("ignores a bright region at the BOTTOM (the contiguity cue)", () => {
    // Dark on top, bright white below — "bright and colorless" alone would
    // wrongly claim the bottom; anchoring to the top edge must reject it.
    const img = makeImage(240, 180, (_x, y) => (y < 90 ? DARK_ROCK : WHITE_SKY));
    const mask = detectSky(img);
    expect(mask.coverage).toBeLessThan(0.05);
    expect(bandMean(mask, 0.6, 1)).toBeLessThan(0.05);
  });

  it("does not claim saturated green foliage as sky", () => {
    const img = makeImage(240, 180, () => [90, 200, 70]);
    const mask = detectSky(img);
    expect(mask.coverage).toBeLessThan(0.05);
  });

  it("distrusts a frame that is entirely 'sky' (implausible coverage)", () => {
    const img = makeImage(240, 180, () => BLUE_SKY);
    const mask = detectSky(img);
    // It may well mask most of the frame, but it should not be confident.
    expect(mask.confidence).toBeLessThan(0.5);
  });
});

describe("invertMask", () => {
  it("flips weights and recomputes coverage", () => {
    const img = makeImage(240, 180, (_x, y) => (y < 90 ? BLUE_SKY : GREEN_GRASS));
    const mask = detectSky(img);
    const inv = invertMask(mask);
    expect(inv.label).toBe("not sky");
    expect(inv.coverage).toBeGreaterThan(0.4);
    expect(inv.coverage + mask.coverage).toBeCloseTo(1, 1);
    expect(bandMean(inv, 0, 0.4)).toBeLessThan(0.1);
    expect(bandMean(inv, 0.65, 1)).toBeGreaterThan(0.9);
  });
});

describe("parseLocalEdit", () => {
  it("parses 'darken the sky'", () => {
    const r = parseLocalEdit("darken the sky");
    expect(r).not.toBeNull();
    expect(r!.region).toBe("sky");
    expect(r!.adjustment.exposure).toBeLessThan(0);
    expect(r!.adjustment.tempShift).toBe(0);
  });

  it("parses direction + region in any phrasing", () => {
    expect(parseLocalEdit("can you cool the sky down")!.adjustment.tempShift).toBeLessThan(0);
    expect(parseLocalEdit("make the clouds brighter")!.adjustment.exposure).toBeGreaterThan(0);
    expect(parseLocalEdit("mute the sky")!.adjustment.saturation).toBeLessThan(0);
  });

  it("combines multiple directions in one sentence", () => {
    const r = parseLocalEdit("darken and cool the sky")!;
    expect(r.adjustment.exposure).toBeLessThan(0);
    expect(r.adjustment.tempShift).toBeLessThan(0);
    expect(r.summary).toContain("sky");
  });

  it("scales by intensity words", () => {
    const subtle = parseLocalEdit("darken the sky a bit")!;
    const plain = parseLocalEdit("darken the sky")!;
    const heavy = parseLocalEdit("darken the sky a lot")!;
    expect(Math.abs(subtle.adjustment.exposure)).toBeLessThan(Math.abs(plain.adjustment.exposure));
    expect(Math.abs(heavy.adjustment.exposure)).toBeGreaterThan(Math.abs(plain.adjustment.exposure));
  });

  it("clamps to the bounded range", () => {
    const r = parseLocalEdit("darken the sky massively")!;
    expect(r.adjustment.exposure).toBeGreaterThanOrEqual(-2);
    expect(r.adjustment.tempShift).toBeGreaterThanOrEqual(-1);
  });

  it("returns null when no region word is present at all", () => {
    expect(parseLocalEdit("darken the car")).toBeNull();
    expect(parseLocalEdit("make it prettier")).toBeNull();
  });

  it("maps everyday words onto the closest region it can actually select", () => {
    // "face" resolves to the skin-tone hue range (the UI states that caveat),
    // and "foreground" to the lower part of the frame.
    expect(parseLocalEdit("darken her face")!.region).toBe("skin");
    expect(parseLocalEdit("brighten the foreground")!.region).toBe("bottom");
  });

  it("returns null when there's no recognizable direction", () => {
    expect(parseLocalEdit("the sky")).toBeNull();
    expect(parseLocalEdit("")).toBeNull();
  });

  it("reports the regions it supports", () => {
    expect(supportedRegions()).toContain("sky");
  });
});

// ---------------------------------------------------------------------------
// Expanded region vocabulary
// ---------------------------------------------------------------------------

const SKIN: [number, number, number] = [214, 163, 134];
const WOOD: [number, number, number] = [150, 100, 60];

describe("detectFoliage", () => {
  it("selects green-dominant, colourful areas", () => {
    const img = makeImage(200, 150, (_x, y) => (y < 75 ? BLUE_SKY : GREEN_GRASS));
    const mask = detectFoliage(img);
    expect(bandMean(mask, 0.65, 1)).toBeGreaterThan(0.85);
    expect(bandMean(mask, 0, 0.35)).toBeLessThan(0.05);
    expect(mask.kind).toBe("detected");
  });

  it("ignores neutral greys that merely lean green", () => {
    const img = makeImage(200, 150, () => [120, 124, 120]);
    expect(detectFoliage(img).coverage).toBeLessThan(0.05);
  });

  it("ignores sky", () => {
    const img = makeImage(200, 150, () => BLUE_SKY);
    expect(detectFoliage(img).coverage).toBeLessThan(0.05);
  });
});

describe("detectSkinTones", () => {
  it("selects the orange-red tone range", () => {
    const img = makeImage(200, 150, (_x, y) => (y < 50 ? SKIN : GREEN_GRASS));
    const mask = detectSkinTones(img);
    expect(bandMean(mask, 0, 0.25)).toBeGreaterThan(0.8);
    expect(bandMean(mask, 0.6, 1)).toBeLessThan(0.05);
  });

  it("rejects blue and green outright", () => {
    expect(detectSkinTones(makeImage(120, 90, () => BLUE_SKY)).coverage).toBeLessThan(0.02);
    expect(detectSkinTones(makeImage(120, 90, () => GREEN_GRASS)).coverage).toBeLessThan(0.02);
  });

  it("is honest that it is a hue range, not face detection (wood also matches)", () => {
    // Documents a KNOWN limitation rather than pretending it doesn't exist —
    // the UI carries a note saying exactly this.
    const mask = detectSkinTones(makeImage(120, 90, (_x, y) => (y < 30 ? WOOD : GREEN_GRASS)));
    expect(mask.coverage).toBeGreaterThan(0.1);
  });
});

describe("tonal regions are exact, not detected", () => {
  const ramp = makeImage(200, 150, (_x, y) => {
    const v = Math.round((y / 149) * 255);
    return [v, v, v];
  });

  it("shadows select the dark end", () => {
    const m = selectShadows(ramp);
    expect(m.kind).toBe("tonal");
    expect(m.confidence).toBe(1);
    expect(bandMean(m, 0, 0.15)).toBeGreaterThan(0.85);
    expect(bandMean(m, 0.85, 1)).toBeLessThan(0.05);
  });

  it("highlights select the bright end", () => {
    const m = selectHighlights(ramp);
    expect(bandMean(m, 0.9, 1)).toBeGreaterThan(0.85);
    expect(bandMean(m, 0, 0.1)).toBeLessThan(0.05);
  });

  it("midtones select the middle and exclude both ends", () => {
    const m = selectMidtones(ramp);
    expect(bandMean(m, 0.45, 0.55)).toBeGreaterThan(0.85);
    expect(bandMean(m, 0, 0.08)).toBeLessThan(0.1);
    expect(bandMean(m, 0.92, 1)).toBeLessThan(0.1);
  });
});

describe("geometric regions are exact", () => {
  const img = makeImage(200, 150, () => [128, 128, 128]);

  it("top selects the top and not the bottom", () => {
    const m = linearMask("top", 0.45)(img);
    expect(m.kind).toBe("geometric");
    expect(m.confidence).toBe(1);
    expect(bandMean(m, 0, 0.1)).toBeGreaterThan(0.95);
    expect(bandMean(m, 0.7, 1)).toBeLessThan(0.02);
  });

  it("bottom is the mirror of top", () => {
    const m = linearMask("bottom", 0.45)(img);
    expect(bandMean(m, 0.9, 1)).toBeGreaterThan(0.95);
    expect(bandMean(m, 0, 0.3)).toBeLessThan(0.02);
  });

  it("a smaller extent selects less of the frame", () => {
    const third = linearMask("top", 0.33)(img);
    const half = linearMask("top", 0.5)(img);
    expect(third.coverage).toBeLessThan(half.coverage);
  });

  it("works on a featureless image (nothing to detect)", () => {
    const flat = makeImage(200, 150, () => [0, 0, 0]);
    expect(linearMask("top", 0.45)(flat).coverage).toBeGreaterThan(0.1);
  });

  it("centre and edges are complementary", () => {
    const c = radialMask("center", 0.55)(img);
    const e = radialMask("edges", 0.55)(img);
    expect(c.coverage + e.coverage).toBeCloseTo(1, 1);

    // Point-sample, not row-average: a middle ROW also crosses the weak left
    // and right edges, so averaging across it washes out the radial structure
    // entirely and tells you nothing.
    const at = (m: { data: Uint8Array; width: number; height: number }, fx: number, fy: number) =>
      m.data[Math.floor(fy * (m.height - 1)) * m.width + Math.floor(fx * (m.width - 1))]! / 255;

    expect(at(c, 0.5, 0.5)).toBeGreaterThan(0.9); // centre of centre mask
    expect(at(c, 0, 0)).toBeLessThan(0.1); // corner of centre mask
    expect(at(e, 0.5, 0.5)).toBeLessThan(0.1); // centre of edges mask
    expect(at(e, 0, 0)).toBeGreaterThan(0.9); // corner of edges mask
  });
});

describe("registry", () => {
  it("resolves every declared region to a working mask source", () => {
    const img = makeImage(120, 90, (_x, y) => (y < 45 ? BLUE_SKY : GREEN_GRASS));
    for (const def of REGIONS) {
      const src = resolveMaskSource(def.key);
      expect(src, `no source for ${def.key}`).not.toBeNull();
      const mask = src!(img);
      expect(mask.kind).toBe(def.kind);
      expect(mask.data.length).toBe(mask.width * mask.height);
    }
  });

  it("returns null for an unknown region", () => {
    expect(resolveMaskSource("unicorn")).toBeNull();
  });
});

describe("parseLocalEdit — expanded vocabulary", () => {
  it("reaches each new region family", () => {
    expect(parseLocalEdit("warm up the skin tones")!.region).toBe("skin");
    expect(parseLocalEdit("mute the foliage")!.region).toBe("foliage");
    expect(parseLocalEdit("lift the shadows")!.region).toBe("shadows");
    expect(parseLocalEdit("cool the highlights")!.region).toBe("highlights");
    expect(parseLocalEdit("brighten the midtones")!.region).toBe("midtones");
    expect(parseLocalEdit("darken the top")!.region).toBe("top");
    expect(parseLocalEdit("brighten the centre")!.region).toBe("center");
    expect(parseLocalEdit("darken the edges")!.region).toBe("edges");
  });

  it("prefers the longest matching phrase", () => {
    // "skin tones" must beat the bare "skin"; "left side" must beat "left".
    expect(parseLocalEdit("warm the skin tones")!.region).toBe("skin");
    expect(parseLocalEdit("darken the left side")!.region).toBe("left");
  });

  it("parses a fractional extent for geometric regions", () => {
    expect(parseLocalEdit("darken the top third")!.extent).toBeCloseTo(0.33, 2);
    expect(parseLocalEdit("darken the top half")!.extent).toBeCloseTo(0.5, 2);
    expect(parseLocalEdit("darken the top quarter")!.extent).toBeCloseTo(0.25, 2);
    expect(parseLocalEdit("darken the top")!.extent).toBeUndefined();
  });

  it("does not match a region word inside a larger word", () => {
    expect(parseLocalEdit("darken the laptop")).toBeNull();
  });

  it("lists every region as supported", () => {
    const names = supportedRegions();
    expect(names).toContain("sky");
    expect(names).toContain("skin tones");
    expect(names).toContain("shadows");
    expect(names).toContain("edges");
    expect(names.length).toBe(REGIONS.length);
  });
});

describe("hue-direction and saturation regions", () => {
  it("warm areas select reds/oranges and reject blues", () => {
    const img = makeImage(200, 150, (_x, y) => (y < 75 ? [220, 120, 60] : BLUE_SKY));
    const m = detectWarmAreas(img);
    expect(bandMean(m, 0, 0.35)).toBeGreaterThan(0.85);
    expect(bandMean(m, 0.65, 1)).toBeLessThan(0.05);
  });

  it("cool areas select blues and reject oranges", () => {
    const img = makeImage(200, 150, (_x, y) => (y < 75 ? [220, 120, 60] : BLUE_SKY));
    const m = detectCoolAreas(img);
    expect(bandMean(m, 0.65, 1)).toBeGreaterThan(0.85);
    expect(bandMean(m, 0, 0.35)).toBeLessThan(0.05);
  });

  it("treats hue as circular, so deep red near 0/360 is still warm", () => {
    // Hue ≈ 358° — a naive numeric range check would miss this entirely.
    const m = detectWarmAreas(makeImage(80, 80, () => [200, 40, 52]));
    expect(m.coverage).toBeGreaterThan(0.7);
  });

  it("neutral grey belongs to neither warm nor cool", () => {
    const grey = makeImage(80, 80, () => [128, 128, 128]);
    expect(detectWarmAreas(grey).coverage).toBeLessThan(0.05);
    expect(detectCoolAreas(grey).coverage).toBeLessThan(0.05);
  });

  it("vivid and muted are opposites", () => {
    const vivid = makeImage(80, 80, () => [230, 30, 30]);
    const flat = makeImage(80, 80, () => [130, 128, 132]);
    expect(detectVividAreas(vivid).coverage).toBeGreaterThan(0.8);
    expect(detectVividAreas(flat).coverage).toBeLessThan(0.05);
    expect(detectMutedAreas(flat).coverage).toBeGreaterThan(0.8);
    expect(detectMutedAreas(vivid).coverage).toBeLessThan(0.05);
  });
});

describe("detectWater", () => {
  it("selects blue in the lower frame but not the sky above it", () => {
    // Sky on top, water below — nearly the same colour, separated only by
    // where they sit in the frame.
    const img = makeImage(200, 150, (_x, y) => (y < 75 ? [120, 170, 235] : [40, 90, 140]));
    const m = detectWater(img);
    expect(bandMean(m, 0.7, 1)).toBeGreaterThan(0.7);
    expect(bandMean(m, 0, 0.2)).toBeLessThan(0.05);
  });

  it("does not claim green land as water", () => {
    const img = makeImage(200, 150, (_x, y) => (y < 75 ? BLUE_SKY : GREEN_GRASS));
    expect(detectWater(img).coverage).toBeLessThan(0.05);
  });
});

describe("parseLocalEdit — contrast and new regions", () => {
  it("parses contrast in both directions", () => {
    expect(parseLocalEdit("add contrast to the sky")!.adjustment.contrast).toBeGreaterThan(0);
    expect(parseLocalEdit("soften the highlights")!.adjustment.contrast).toBeLessThan(0);
  });

  it("reaches the new regions", () => {
    expect(parseLocalEdit("darken the water")!.region).toBe("water");
    expect(parseLocalEdit("cool the warm areas")!.region).toBe("warm");
    expect(parseLocalEdit("warm the cool areas")!.region).toBe("cool");
    expect(parseLocalEdit("mute the vivid areas")!.region).toBe("vivid");
    expect(parseLocalEdit("brighten the muted areas")!.region).toBe("muted");
  });

  it("clamps contrast within range", () => {
    const r = parseLocalEdit("add contrast to the sky dramatically")!;
    expect(r.adjustment.contrast).toBeLessThanOrEqual(1);
    expect(r.adjustment.contrast).toBeGreaterThan(0);
  });
});

describe("isLocalAdjustmentActive", () => {
  it("is false for the neutral adjustment", () => {
    expect(isLocalAdjustmentActive(NEUTRAL_LOCAL_ADJUSTMENT)).toBe(false);
  });
  it("is false at zero strength even with moves set", () => {
    expect(isLocalAdjustmentActive({ ...NEUTRAL_LOCAL_ADJUSTMENT, exposure: -1, strength: 0 })).toBe(false);
  });
  it("is true for a real move", () => {
    expect(isLocalAdjustmentActive({ ...NEUTRAL_LOCAL_ADJUSTMENT, exposure: -0.7 })).toBe(true);
  });
});
