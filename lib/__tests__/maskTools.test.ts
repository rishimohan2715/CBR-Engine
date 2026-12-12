import { describe, expect, it } from "vitest";
import {
  createBrushBuffer,
  manualGrid,
  paintBrushDab,
  paintBrushStroke,
  rasterizeBrush,
  rasterizeLinear,
  rasterizeRadial,
  rasterizeShape,
  type LinearShape,
  type RadialShape,
} from "../masking/tools";

const W = 128;
const H = 96;

/** Mask weight (0..1) at a normalized position. */
function at(
  m: { data: Uint8Array; width: number; height: number },
  fx: number,
  fy: number
): number {
  const x = Math.round(fx * (m.width - 1));
  const y = Math.round(fy * (m.height - 1));
  return m.data[y * m.width + x]! / 255;
}

const radial = (over: Partial<RadialShape> = {}): RadialShape => ({
  kind: "radial",
  cx: 0.5,
  cy: 0.5,
  rx: 0.25,
  ry: 0.25,
  angle: 0,
  feather: 0.5,
  invert: false,
  ...over,
});

describe("manualGrid", () => {
  it("preserves aspect with the long side capped", () => {
    expect(manualGrid(2)).toEqual({ width: 256, height: 128 });
    expect(manualGrid(0.5)).toEqual({ width: 128, height: 256 });
    expect(manualGrid(1)).toEqual({ width: 256, height: 256 });
  });
  it("survives a degenerate aspect", () => {
    expect(manualGrid(0).width).toBeGreaterThan(0);
    expect(manualGrid(NaN).width).toBeGreaterThan(0);
  });
});

describe("rasterizeRadial", () => {
  it("is full in the centre and empty outside the ellipse", () => {
    const m = rasterizeRadial(radial(), W, H);
    expect(at(m, 0.5, 0.5)).toBeGreaterThan(0.95);
    expect(at(m, 0.05, 0.05)).toBeLessThan(0.02);
    expect(at(m, 0.95, 0.5)).toBeLessThan(0.02);
  });

  it("a hard edge falls off faster than a soft one", () => {
    const hard = rasterizeRadial(radial({ feather: 0 }), W, H);
    const soft = rasterizeRadial(radial({ feather: 1 }), W, H);
    // Partway out, the soft mask has already dropped while the hard one holds.
    expect(at(hard, 0.5 + 0.15, 0.5)).toBeGreaterThan(at(soft, 0.5 + 0.15, 0.5));
  });

  it("respects independent x and y radii", () => {
    const m = rasterizeRadial(radial({ rx: 0.4, ry: 0.1, feather: 0 }), W, H);
    expect(at(m, 0.5 + 0.3, 0.5)).toBeGreaterThan(0.5); // inside on x
    expect(at(m, 0.5, 0.5 + 0.3)).toBeLessThan(0.05); // outside on y
  });

  it("invert flips inside and outside", () => {
    const m = rasterizeRadial(radial({ invert: true }), W, H);
    expect(at(m, 0.5, 0.5)).toBeLessThan(0.05);
    expect(at(m, 0.05, 0.05)).toBeGreaterThan(0.95);
  });

  it("reports itself as an exact geometric region", () => {
    const m = rasterizeRadial(radial(), W, H);
    expect(m.kind).toBe("geometric");
    expect(m.confidence).toBe(1);
  });
});

describe("rasterizeRadial — tilt", () => {
  // A tall, thin ellipse: unmistakable which way it points.
  const thin = (angle: number) => radial({ rx: 0.08, ry: 0.35, angle, feather: 0 });

  it("at 0° it extends vertically, not horizontally", () => {
    const m = rasterizeRadial(thin(0), W, H);
    expect(at(m, 0.5, 0.5 + 0.25)).toBeGreaterThan(0.5);
    expect(at(m, 0.5 + 0.25, 0.5)).toBeLessThan(0.05);
  });

  it("at 90° it extends horizontally instead", () => {
    const m = rasterizeRadial(thin(90), W, H);
    expect(at(m, 0.5 + 0.2, 0.5)).toBeGreaterThan(0.5);
    expect(at(m, 0.5, 0.5 + 0.3)).toBeLessThan(0.05);
  });

  it("180° is indistinguishable from 0° (an ellipse is symmetric)", () => {
    const a = rasterizeRadial(thin(0), W, H);
    const b = rasterizeRadial(thin(180), W, H);
    for (const [fx, fy] of [[0.5, 0.6], [0.4, 0.5], [0.5, 0.3], [0.6, 0.55]]) {
      expect(at(b, fx!, fy!)).toBeCloseTo(at(a, fx!, fy!), 1);
    }
  });

  it("-90° and 90° agree, so the tilt direction is consistent", () => {
    const a = rasterizeRadial(thin(90), W, H);
    const b = rasterizeRadial(thin(-90), W, H);
    expect(at(b, 0.5 + 0.2, 0.5)).toBeCloseTo(at(a, 0.5 + 0.2, 0.5), 1);
  });

  it("a 45° tilt puts weight on the diagonal and not on the axes", () => {
    const m = rasterizeRadial(radial({ rx: 0.08, ry: 0.3, angle: 45, feather: 0 }), W, H);
    // Tilting a vertical ellipse by 45° (clockwise on screen) swings its long
    // axis toward the top-right / bottom-left diagonal.
    const diag = Math.max(at(m, 0.5 + 0.14, 0.5 - 0.19), at(m, 0.5 - 0.14, 0.5 + 0.19));
    expect(diag).toBeGreaterThan(0.4);
    expect(at(m, 0.5, 0.5 + 0.28)).toBeLessThan(0.2);
  });

  it("rotates in SCREEN space, so a circle stays a circle on a wide image", () => {
    // On a 2:1 grid, a screen-circle needs rx = ry/aspect. Rotating it must not
    // shear it — every angle should give the same coverage.
    const gw = 200;
    const gh = 100;
    const aspect = gw / gh;
    const circle = (angle: number) =>
      rasterizeRadial(radial({ rx: 0.2 / aspect, ry: 0.2, angle, feather: 0 }), gw, gh);
    const base = circle(0).coverage;
    for (const a of [30, 45, 90, 135]) {
      expect(circle(a).coverage, `angle ${a}`).toBeCloseTo(base, 2);
    }
  });

  it("tilting does not change how much of the frame is covered", () => {
    const a = rasterizeRadial(thin(0), W, H).coverage;
    const b = rasterizeRadial(thin(37), W, H).coverage;
    // Same ellipse, just turned — area is preserved (small sampling tolerance).
    expect(Math.abs(a - b)).toBeLessThan(0.02);
  });
});

describe("rasterizeLinear", () => {
  const grad = (over: Partial<LinearShape> = {}): LinearShape => ({
    kind: "linear",
    x1: 0.5,
    y1: 0,
    x2: 0.5,
    y2: 1,
    invert: false,
    ...over,
  });

  it("is full at the start point and empty at the end", () => {
    const m = rasterizeLinear(grad(), W, H);
    expect(at(m, 0.5, 0)).toBeGreaterThan(0.95);
    expect(at(m, 0.5, 1)).toBeLessThan(0.05);
  });

  it("transitions smoothly through the middle", () => {
    const m = rasterizeLinear(grad(), W, H);
    const mid = at(m, 0.5, 0.5);
    expect(mid).toBeGreaterThan(0.35);
    expect(mid).toBeLessThan(0.65);
  });

  it("is constant along the perpendicular axis", () => {
    const m = rasterizeLinear(grad(), W, H);
    expect(at(m, 0.1, 0.25)).toBeCloseTo(at(m, 0.9, 0.25), 1);
  });

  it("works at an angle", () => {
    const m = rasterizeLinear(grad({ x1: 0, y1: 0, x2: 1, y2: 1 }), W, H);
    expect(at(m, 0.02, 0.02)).toBeGreaterThan(0.9);
    expect(at(m, 0.98, 0.98)).toBeLessThan(0.1);
  });

  it("selects NOTHING for a zero-length drag", () => {
    // A stray click must not silently apply a full-frame edit.
    const m = rasterizeLinear(grad({ x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5 }), W, H);
    expect(m.coverage).toBe(0);
  });

  it("invert flips the direction", () => {
    const m = rasterizeLinear(grad({ invert: true }), W, H);
    expect(at(m, 0.5, 0)).toBeLessThan(0.05);
    expect(at(m, 0.5, 1)).toBeGreaterThan(0.95);
  });
});

describe("brush", () => {
  it("starts empty", () => {
    const b = createBrushBuffer(64, 64);
    expect(rasterizeBrush(b).coverage).toBe(0);
  });

  it("a dab paints at its centre and not far away", () => {
    const b = createBrushBuffer(64, 64);
    paintBrushDab(b, 0.5, 0.5, 0.15, 0.5, false);
    const m = rasterizeBrush(b);
    expect(at(m, 0.5, 0.5)).toBeGreaterThan(0.9);
    expect(at(m, 0.05, 0.05)).toBe(0);
  });

  it("builds up with repeated dabs but never exceeds full", () => {
    const b = createBrushBuffer(64, 64);
    for (let i = 0; i < 20; i++) paintBrushDab(b, 0.5, 0.5, 0.15, 0.5, false);
    const m = rasterizeBrush(b);
    expect(at(m, 0.5, 0.5)).toBeLessThanOrEqual(1);
    expect(at(m, 0.5, 0.5)).toBeGreaterThan(0.95);
  });

  it("erase removes what was painted", () => {
    const b = createBrushBuffer(64, 64);
    paintBrushDab(b, 0.5, 0.5, 0.2, 1, false);
    expect(at(rasterizeBrush(b), 0.5, 0.5)).toBeGreaterThan(0.9);
    for (let i = 0; i < 12; i++) paintBrushDab(b, 0.5, 0.5, 0.2, 1, true);
    expect(at(rasterizeBrush(b), 0.5, 0.5)).toBeLessThan(0.1);
  });

  it("a stroke is continuous, not a dotted line of dabs", () => {
    const b = createBrushBuffer(128, 128);
    paintBrushStroke(b, 0.2, 0.5, 0.8, 0.5, 0.05, 0.5, false);
    const m = rasterizeBrush(b);
    // Sample along the stroke — every point must be painted.
    for (let t = 0.25; t <= 0.75; t += 0.05) {
      expect(at(m, t, 0.5), `gap at t=${t.toFixed(2)}`).toBeGreaterThan(0.5);
    }
    expect(at(m, 0.5, 0.1)).toBe(0); // nothing off the stroke
  });

  it("painting only touches its own bounding box", () => {
    const b = createBrushBuffer(64, 64);
    paintBrushDab(b, 0.2, 0.2, 0.1, 0.5, false);
    expect(at(rasterizeBrush(b), 0.9, 0.9)).toBe(0);
  });

  it("invert flips a painted mask", () => {
    const b = createBrushBuffer(64, 64);
    paintBrushDab(b, 0.5, 0.5, 0.2, 1, false);
    const inv = rasterizeBrush({ ...b, invert: true });
    expect(at(inv, 0.5, 0.5)).toBeLessThan(0.1);
    expect(at(inv, 0.05, 0.05)).toBe(1);
  });
});

describe("rasterizeShape dispatch", () => {
  it("routes each shape kind to its rasterizer", () => {
    expect(rasterizeShape(radial(), W, H).label).toBe("radial mask");
    expect(
      rasterizeShape({ kind: "linear", x1: 0, y1: 0, x2: 1, y2: 1, invert: false }, W, H).label
    ).toBe("graduated mask");
    expect(rasterizeShape(createBrushBuffer(32, 32), W, H).label).toBe("brush mask");
  });

  it("produces a correctly sized buffer every time", () => {
    const m = rasterizeShape(radial(), W, H);
    expect(m.data.length).toBe(W * H);
    expect(m.width).toBe(W);
    expect(m.height).toBe(H);
  });
});
