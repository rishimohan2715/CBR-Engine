import { describe, expect, it } from "vitest";
import {
  composeMask,
  newComponentId,
  type CombineMode,
  type MaskComponent,
} from "../masking/compose";
import { finalizeMask } from "../masking/grid";
import type { RegionMask } from "../masking/types";

const W = 64;
const H = 64;

/** A mask that is 1 over a rectangular area and 0 elsewhere. */
function rect(x0: number, y0: number, x1: number, y1: number, w = W, h = H): RegionMask {
  const score = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = x / (w - 1);
      const fy = y / (h - 1);
      score[y * w + x] = fx >= x0 && fx <= x1 && fy >= y0 && fy <= y1 ? 1 : 0;
    }
  }
  return finalizeMask("rect", "geometric", score, w, h);
}

function comp(mask: RegionMask, mode: CombineMode = "add", label = "r"): MaskComponent {
  return { id: newComponentId(), mode, enabled: true, label, source: { kind: "region", mask } };
}

function at(m: RegionMask, fx: number, fy: number): number {
  const x = Math.round(fx * (m.width - 1));
  const y = Math.round(fy * (m.height - 1));
  return m.data[y * m.width + x]! / 255;
}

// Left half, right half, and a band overlapping both.
const LEFT = rect(0, 0, 0.5, 1);
const RIGHT = rect(0.5, 0, 1, 1);
const MIDDLE = rect(0.25, 0, 0.75, 1);

describe("composeMask", () => {
  it("returns null when there is nothing to compose", () => {
    expect(composeMask([], W, H)).toBeNull();
    expect(composeMask([{ ...comp(LEFT), enabled: false }], W, H)).toBeNull();
  });

  it("a single component passes through unchanged", () => {
    const m = composeMask([comp(LEFT)], W, H)!;
    expect(at(m, 0.2, 0.5)).toBeGreaterThan(0.9);
    expect(at(m, 0.8, 0.5)).toBeLessThan(0.1);
  });

  it("add is a union", () => {
    const m = composeMask([comp(LEFT), comp(RIGHT, "add")], W, H)!;
    expect(at(m, 0.2, 0.5)).toBeGreaterThan(0.9);
    expect(at(m, 0.8, 0.5)).toBeGreaterThan(0.9);
    expect(m.coverage).toBeGreaterThan(0.95);
  });

  it("subtract cuts the second out of the first", () => {
    const m = composeMask([comp(MIDDLE), comp(RIGHT, "subtract")], W, H)!;
    // Middle band survives only where it does not overlap the right half.
    expect(at(m, 0.3, 0.5)).toBeGreaterThan(0.9);
    expect(at(m, 0.6, 0.5)).toBeLessThan(0.1);
    expect(at(m, 0.9, 0.5)).toBeLessThan(0.1);
  });

  it("intersect keeps only the overlap", () => {
    const m = composeMask([comp(MIDDLE), comp(RIGHT, "intersect")], W, H)!;
    expect(at(m, 0.6, 0.5)).toBeGreaterThan(0.9); // in both
    expect(at(m, 0.3, 0.5)).toBeLessThan(0.1); // middle only
    expect(at(m, 0.9, 0.5)).toBeLessThan(0.1); // right only
  });

  it("the FIRST component seeds the stack whatever its mode", () => {
    // Subtracting from nothing would otherwise yield an empty mask and make
    // the stack look broken the moment you set the base to 'subtract'.
    const m = composeMask([comp(LEFT, "subtract")], W, H)!;
    expect(at(m, 0.2, 0.5)).toBeGreaterThan(0.9);
  });

  it("disabled components are skipped", () => {
    const m = composeMask(
      [comp(MIDDLE), { ...comp(RIGHT, "subtract"), enabled: false }],
      W,
      H
    )!;
    expect(at(m, 0.6, 0.5)).toBeGreaterThan(0.9); // subtraction didn't happen
  });

  it("applies components in order", () => {
    // add RIGHT then subtract RIGHT -> gone; subtract then add -> present.
    const gone = composeMask([comp(LEFT), comp(RIGHT, "add"), comp(RIGHT, "subtract")], W, H)!;
    expect(at(gone, 0.8, 0.5)).toBeLessThan(0.1);
    const present = composeMask([comp(LEFT), comp(RIGHT, "subtract"), comp(RIGHT, "add")], W, H)!;
    expect(at(present, 0.8, 0.5)).toBeGreaterThan(0.9);
  });

  it("resamples components that live on a different grid", () => {
    // Detectors run at a coarser grid than the manual tools; mixing the two
    // must still line up spatially.
    const coarse = rect(0, 0, 0.5, 1, 20, 15);
    const m = composeMask([comp(coarse), comp(RIGHT, "add")], W, H)!;
    expect(m.width).toBe(W);
    expect(m.height).toBe(H);
    expect(at(m, 0.15, 0.5)).toBeGreaterThan(0.85); // from the coarse mask
    expect(at(m, 0.85, 0.5)).toBeGreaterThan(0.85); // from the fine mask
  });

  it("preserves soft edges rather than clipping them at the overlap", () => {
    const soft = finalizeMask(
      "soft",
      "geometric",
      Float32Array.from({ length: W * H }, () => 0.5),
      W,
      H
    );
    const m = composeMask([comp(soft), comp(soft, "add")], W, H)!;
    // max(0.5, 0.5) stays 0.5 — adding a mask to itself must not double it.
    expect(at(m, 0.5, 0.5)).toBeCloseTo(0.5, 1);
  });

  it("labels a multi-component stack", () => {
    expect(composeMask([comp(LEFT, "add", "Sky")], W, H)!.label).toBe("Sky");
    expect(composeMask([comp(LEFT), comp(RIGHT)], W, H)!.label).toBe("2 masks");
  });

  it("produces a correctly sized buffer", () => {
    const m = composeMask([comp(LEFT)], W, H)!;
    expect(m.data.length).toBe(W * H);
  });
});

describe("newComponentId", () => {
  it("is unique across rapid calls", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newComponentId()));
    expect(ids.size).toBe(200);
  });
});
