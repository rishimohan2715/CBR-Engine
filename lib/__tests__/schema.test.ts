import { describe, expect, it } from "vitest";
import { clampSettings, normalizeResponse } from "../schema";
import { DEFAULT_DEVELOP_SETTINGS } from "../defaults";

describe("clampSettings", () => {
  it("fills missing fields with safe defaults and clamps out-of-range values", () => {
    const s = clampSettings({ exposure: 999, contrast: -999, sharpness: 500 });
    expect(s.exposure).toBe(4); // clamped to max
    expect(s.contrast).toBe(-100);
    expect(s.sharpness).toBe(150); // new field clamped to its 0..150 bound
    expect(s.temperature).toBe(6500); // default fallback, not 0
  });

  it("returns a fully-populated object even from junk input", () => {
    const s = clampSettings(null) as unknown as Record<string, number>;
    for (const key of Object.keys(DEFAULT_DEVELOP_SETTINGS)) {
      expect(typeof s[key]).toBe("number");
      expect(Number.isFinite(s[key])).toBe(true);
    }
  });
});

describe("normalizeResponse — hardened against malformed model output", () => {
  it("drops a tone curve with fewer than two valid points", () => {
    const r = normalizeResponse({ settings: {}, curvePoints: [{ x: 0, y: 0 }] });
    expect(r.curvePoints).toBeUndefined();
  });

  it("drops non-numeric / NaN curve points and keeps only valid ones", () => {
    const r = normalizeResponse({
      settings: {},
      curvePoints: [
        { x: 0, y: 0 },
        { x: "bad", y: 10 },
        { x: 255, y: 255 },
        { x: 128, y: NaN },
      ],
    });
    expect(r.curvePoints).toEqual([
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ]);
  });

  it("sorts curve points by x", () => {
    const r = normalizeResponse({
      settings: {},
      curvePoints: [
        { x: 255, y: 255 },
        { x: 0, y: 0 },
        { x: 128, y: 120 },
      ],
    });
    expect(r.curvePoints?.map((p) => p.x)).toEqual([0, 128, 255]);
  });

  it("drops a custom gradient that lacks two valid stops (no renderer crash)", () => {
    const r = normalizeResponse({
      settings: {},
      gradient: { preset: "custom", opacity: 60, customStops: [{ t: 0 }] },
    });
    expect(r.gradient).toBeUndefined();
  });

  it("sanitizes and clamps a valid custom gradient", () => {
    const r = normalizeResponse({
      settings: {},
      gradient: {
        preset: "custom",
        opacity: 250,
        preserveLuma: true,
        customStops: [
          { t: -1, rgb: [300, -5, 128] },
          { t: 2, rgb: [0, 0, 0] },
        ],
      },
    });
    expect(r.gradient).toBeDefined();
    expect(r.gradient!.opacity).toBe(100);
    expect(r.gradient!.preserveLuma).toBe(true);
    expect(r.gradient!.customStops).toHaveLength(2);
    expect(r.gradient!.customStops[0]!.t).toBe(0);
    expect(r.gradient!.customStops[0]!.rgb).toEqual([255, 0, 128]);
  });

  it("never throws on wholly junk input", () => {
    expect(() => normalizeResponse(undefined)).not.toThrow();
    expect(() => normalizeResponse("nonsense")).not.toThrow();
    expect(() => normalizeResponse({ curvePoints: 5, gradient: 9 })).not.toThrow();
  });
});
