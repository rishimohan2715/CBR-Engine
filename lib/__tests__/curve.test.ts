import { describe, expect, it } from "vitest";
import { buildCurveLut, isIdentityCurve, normalizePoints } from "../curve";

describe("normalizePoints", () => {
  it("sorts by x and clamps into 0..255", () => {
    const out = normalizePoints([
      { x: 300, y: 400 },
      { x: -10, y: -5 },
    ]);
    expect(out).toEqual([
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ]);
  });

  it("collapses points that collide on x", () => {
    const out = normalizePoints([
      { x: 128, y: 100 },
      { x: 128.4, y: 140 },
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ]);
    expect(out.filter((p) => Math.abs(p.x - 128) < 1)).toHaveLength(1);
  });

  it("returns the identity diagonal for empty input", () => {
    expect(normalizePoints([])).toEqual([
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ]);
  });
});

describe("buildCurveLut", () => {
  it("produces the exact identity for the default diagonal", () => {
    const lut = buildCurveLut([
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ]);
    for (let i = 0; i < 256; i++) expect(lut[i]).toBe(i);
  });

  it("passes exactly through every control point", () => {
    const points = [
      { x: 0, y: 20 },
      { x: 64, y: 40 },
      { x: 128, y: 160 },
      { x: 255, y: 240 },
    ];
    const lut = buildCurveLut(points);
    for (const p of points) {
      expect(Math.abs(lut[p.x]! - p.y)).toBeLessThanOrEqual(1);
    }
  });

  it("is monotone non-decreasing when control points are monotone (no overshoot)", () => {
    const lut = buildCurveLut([
      { x: 0, y: 0 },
      { x: 60, y: 10 }, // steep flat start
      { x: 70, y: 200 }, // very steep segment — a naive spline would ring here
      { x: 255, y: 255 },
    ]);
    for (let i = 1; i < 256; i++) {
      expect(lut[i]!).toBeGreaterThanOrEqual(lut[i - 1]!);
    }
  });

  it("clamps flat beyond the outermost control points", () => {
    const lut = buildCurveLut([
      { x: 50, y: 100 },
      { x: 200, y: 150 },
    ]);
    expect(lut[0]).toBe(100);
    expect(lut[49]).toBe(100);
    expect(lut[201]).toBe(150);
    expect(lut[255]).toBe(150);
  });
});

describe("isIdentityCurve", () => {
  it("recognizes the default diagonal", () => {
    expect(
      isIdentityCurve([
        { x: 0, y: 0 },
        { x: 255, y: 255 },
      ])
    ).toBe(true);
  });

  it("recognizes a diagonal with redundant midpoints", () => {
    expect(
      isIdentityCurve([
        { x: 0, y: 0 },
        { x: 128, y: 128 },
        { x: 255, y: 255 },
      ])
    ).toBe(true);
  });

  it("rejects a shaped curve", () => {
    expect(
      isIdentityCurve([
        { x: 0, y: 0 },
        { x: 128, y: 100 },
        { x: 255, y: 255 },
      ])
    ).toBe(false);
  });
});
