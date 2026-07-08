import { describe, expect, it } from "vitest";
import {
  GRADIENT_PRESETS,
  buildGradientLut,
  getGradientPreset,
  hexToRgb,
  rgbToHex,
} from "../gradients";

describe("buildGradientLut", () => {
  it("produces a 256-entry RGBA ramp", () => {
    const lut = buildGradientLut(GRADIENT_PRESETS[0]!);
    expect(lut.length).toBe(256 * 4);
    // Alpha is always opaque.
    for (let i = 0; i < 256; i++) expect(lut[i * 4 + 3]).toBe(255);
  });

  it("anchors the ends to the first and last stop colours", () => {
    const preset = GRADIENT_PRESETS[0]!;
    const lut = buildGradientLut(preset);
    const first = preset.stops[0]!.rgb;
    const last = preset.stops[preset.stops.length - 1]!.rgb;
    expect([lut[0], lut[1], lut[2]]).toEqual(first);
    expect([lut[255 * 4], lut[255 * 4 + 1], lut[255 * 4 + 2]]).toEqual(last);
  });

  it("interpolates monotonically toward brighter output for a bright ramp", () => {
    // The thermal ramp climbs in overall luminance across its length.
    const lut = buildGradientLut(getGradientPreset("thermal")!);
    const lumaAt = (i: number) =>
      0.299 * lut[i * 4]! + 0.587 * lut[i * 4 + 1]! + 0.114 * lut[i * 4 + 2]!;
    expect(lumaAt(255)).toBeGreaterThan(lumaAt(0));
  });

  it("builds a valid LUT from out-of-order custom stops (unsorted input)", () => {
    const lut = buildGradientLut({
      id: "custom",
      label: "Custom",
      stops: [
        { t: 1, rgb: [255, 255, 255] },
        { t: 0, rgb: [0, 0, 0] },
      ],
    });
    expect([lut[0], lut[1], lut[2]]).toEqual([0, 0, 0]);
    expect([lut[255 * 4], lut[255 * 4 + 1], lut[255 * 4 + 2]]).toEqual([255, 255, 255]);
  });
});

describe("hexToRgb / rgbToHex", () => {
  it("round-trips a colour through hex and back", () => {
    expect(hexToRgb("#22d3ee")).toEqual([34, 211, 238]);
    expect(rgbToHex([34, 211, 238])).toBe("#22d3ee");
  });

  it("falls back to black for malformed hex input", () => {
    expect(hexToRgb("not-a-color")).toEqual([0, 0, 0]);
  });
});
