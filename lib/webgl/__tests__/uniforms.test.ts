import { describe, expect, it } from "vitest";
import {
  kelvinToRgbGain,
  applyTint,
  settingsToUniforms,
  shadowWeight,
  midtoneWeight,
  highlightWeight,
  REFERENCE_KELVIN,
} from "../uniforms";
import { DEFAULT_DEVELOP_SETTINGS } from "../../defaults";

describe("kelvinToRgbGain", () => {
  it("is neutral at the reference temperature", () => {
    const [r, g, b] = kelvinToRgbGain(REFERENCE_KELVIN);
    expect(r).toBeCloseTo(1, 5);
    expect(g).toBe(1);
    expect(b).toBeCloseTo(1, 5);
  });

  it("warms the image (R>1, B<1) above the reference", () => {
    const [r, , b] = kelvinToRgbGain(20000);
    expect(r).toBeGreaterThan(1);
    expect(b).toBeLessThan(1);
  });

  it("cools the image (R<1, B>1) below the reference", () => {
    const [r, , b] = kelvinToRgbGain(3000);
    expect(r).toBeLessThan(1);
    expect(b).toBeGreaterThan(1);
  });

  it("is monotonic in R gain across the full range", () => {
    const samples = [2000, 4000, 6500, 10000, 20000, 35000, 50000];
    const rGains = samples.map((k) => kelvinToRgbGain(k)[0]);
    for (let i = 1; i < rGains.length; i++) {
      expect(rGains[i]).toBeGreaterThanOrEqual(rGains[i - 1]!);
    }
  });

  it("clamps outside the documented 2000..50000 range", () => {
    const low = kelvinToRgbGain(500);
    const atMin = kelvinToRgbGain(2000);
    expect(low).toEqual(atMin);
    const high = kelvinToRgbGain(100000);
    const atMax = kelvinToRgbGain(50000);
    expect(high).toEqual(atMax);
  });
});

describe("applyTint", () => {
  it("leaves gain unchanged at tint=0", () => {
    const gain: [number, number, number] = [1.1, 1, 0.9];
    expect(applyTint(gain, 0)).toEqual(gain);
  });

  it("reduces green gain for positive (magenta) tint", () => {
    const [, g] = applyTint([1, 1, 1], 150);
    expect(g).toBeLessThan(1);
  });

  it("increases green gain for negative (green) tint", () => {
    const [, g] = applyTint([1, 1, 1], -150);
    expect(g).toBeGreaterThan(1);
  });
});

describe("settingsToUniforms", () => {
  it("maps the neutral default settings to a no-op uniform pack", () => {
    const u = settingsToUniforms(DEFAULT_DEVELOP_SETTINGS);
    expect(u.exposure).toBe(0);
    expect(u.contrast).toBe(0);
    expect(u.highlights).toBe(0);
    expect(u.shadows).toBe(0);
    expect(u.whites).toBe(0);
    expect(u.blacks).toBe(0);
    expect(u.saturation).toBe(0);
    expect(u.vibrance).toBe(0);
    expect(u.wbGain[0]).toBeCloseTo(1, 5);
    expect(u.wbGain[1]).toBeCloseTo(1, 5);
    expect(u.wbGain[2]).toBeCloseTo(1, 5);
    expect(u.gradingActive).toBe(false);
  });

  it("marks grading active only when at least one wheel has saturation", () => {
    const active = settingsToUniforms({ ...DEFAULT_DEVELOP_SETTINGS, shadowSat: 20 });
    expect(active.gradingActive).toBe(true);
    const inactive = settingsToUniforms(DEFAULT_DEVELOP_SETTINGS);
    expect(inactive.gradingActive).toBe(false);
  });

  it("normalizes bipolar sliders (-100..100) to -1..1", () => {
    const u = settingsToUniforms({ ...DEFAULT_DEVELOP_SETTINGS, contrast: 50, shadows: -50 });
    expect(u.contrast).toBeCloseTo(0.5, 5);
    expect(u.shadows).toBeCloseTo(-0.5, 5);
  });

  it("normalizes wheel hue (0..359) to 0..1 and clamps saturation to 0..1", () => {
    const u = settingsToUniforms({
      ...DEFAULT_DEVELOP_SETTINGS,
      shadowHue: 180,
      shadowSat: 50,
      shadowLum: -50,
    });
    expect(u.shadowHSL[0]).toBeCloseTo(180 / 359, 5);
    expect(u.shadowHSL[1]).toBeCloseTo(0.5, 5);
    expect(u.shadowHSL[2]).toBeCloseTo(-0.5, 5);
  });

  it("passes exposure through directly (exp2 applied in-shader, not here)", () => {
    const u = settingsToUniforms({ ...DEFAULT_DEVELOP_SETTINGS, exposure: 1.5 });
    expect(u.exposure).toBe(1.5);
  });
});

describe("per-region grading weights", () => {
  it("shadows: full at black, zero at white", () => {
    expect(shadowWeight(0, 0.5, 0)).toBeGreaterThan(0.9);
    expect(shadowWeight(1, 0.5, 0)).toBeLessThan(0.1);
  });

  it("highlights: full at white, zero at black", () => {
    expect(highlightWeight(1, 0.5, 0)).toBeGreaterThan(0.9);
    expect(highlightWeight(0, 0.5, 0)).toBeLessThan(0.1);
  });

  it("midtones: peaks at the center, falls off to either side", () => {
    const atMid = midtoneWeight(0.5, 0.5, 0);
    const atQuarter = midtoneWeight(0.25, 0.5, 0);
    const atThreeQuarter = midtoneWeight(0.75, 0.5, 0);
    expect(atMid).toBeGreaterThan(atQuarter);
    expect(atMid).toBeGreaterThan(atThreeQuarter);
    expect(atMid).toBeCloseTo(1, 5);
  });

  it("blending widens each region's reach", () => {
    // A luma just past the shadow shelf: wider blending should raise its weight.
    const luma = 0.45;
    const tight = shadowWeight(luma, 0, 0);
    const broad = shadowWeight(luma, 1, 0);
    expect(broad).toBeGreaterThan(tight);
  });

  it("positive balance shifts emphasis from shadows toward highlights", () => {
    const luma = 0.5;
    const low = shadowWeight(luma, 0.3, -1);
    const high = shadowWeight(luma, 0.3, 1);
    expect(high).toBeLessThan(low);
    expect(highlightWeight(luma, 0.3, 1)).toBeGreaterThan(highlightWeight(luma, 0.3, -1));
  });

  it("higher blending increases overlap while preserving the midtone center", () => {
    expect(midtoneWeight(0.5, 1, 0)).toBeCloseTo(1, 5);
    expect(shadowWeight(0.5, 1, 0)).toBeGreaterThan(shadowWeight(0.5, 0, 0));
    expect(highlightWeight(0.5, 1, 0)).toBeGreaterThan(highlightWeight(0.5, 0, 0));
  });
});
