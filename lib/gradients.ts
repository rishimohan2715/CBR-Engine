/**
 * Photoshop-style gradient maps. Each preset is a list of colour stops keyed by
 * position t (0 = darkest input tone, 1 = brightest). `buildGradientLut` samples
 * a preset into a 256-entry RGBA ramp the shader indexes by pixel luminance.
 *
 * Pure + dependency-free so it's shared by the shader upload path and tests.
 */

export interface GradientStop {
  /** Position along the ramp, 0..1. */
  t: number;
  /** sRGB colour, each channel 0..255. */
  rgb: [number, number, number];
}

export interface GradientPreset {
  id: string;
  label: string;
  stops: GradientStop[];
}

/**
 * Curated ramps. "Thermal" and "Infrared" give the other-worldly heat-map feel;
 * the rest are cinematic duotone/tritone looks. Ordered darkest→brightest.
 */
export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: "thermal",
    label: "Thermal",
    stops: [
      { t: 0.0, rgb: [0, 0, 8] },
      { t: 0.25, rgb: [60, 0, 120] },
      { t: 0.5, rgb: [220, 30, 60] },
      { t: 0.72, rgb: [255, 140, 0] },
      { t: 0.88, rgb: [255, 230, 70] },
      { t: 1.0, rgb: [255, 255, 255] },
    ],
  },
  {
    id: "infrared",
    label: "Infrared",
    stops: [
      { t: 0.0, rgb: [10, 20, 40] },
      { t: 0.35, rgb: [0, 180, 200] },
      { t: 0.6, rgb: [220, 40, 200] },
      { t: 0.85, rgb: [255, 180, 40] },
      { t: 1.0, rgb: [255, 250, 210] },
    ],
  },
  {
    id: "sunset",
    label: "Sunset",
    stops: [
      { t: 0.0, rgb: [20, 10, 50] },
      { t: 0.4, rgb: [150, 40, 110] },
      { t: 0.7, rgb: [240, 90, 70] },
      { t: 0.9, rgb: [255, 180, 90] },
      { t: 1.0, rgb: [255, 235, 180] },
    ],
  },
  {
    id: "teal-orange",
    label: "Teal / Orange",
    stops: [
      { t: 0.0, rgb: [8, 30, 40] },
      { t: 0.5, rgb: [40, 110, 120] },
      { t: 0.75, rgb: [200, 140, 90] },
      { t: 1.0, rgb: [255, 210, 150] },
    ],
  },
  {
    id: "viridis",
    label: "Viridis",
    stops: [
      { t: 0.0, rgb: [68, 1, 84] },
      { t: 0.35, rgb: [59, 82, 139] },
      { t: 0.6, rgb: [33, 145, 140] },
      { t: 0.8, rgb: [94, 201, 98] },
      { t: 1.0, rgb: [253, 231, 37] },
    ],
  },
  {
    id: "noir",
    label: "Cyan Noir",
    stops: [
      { t: 0.0, rgb: [4, 8, 20] },
      { t: 0.5, rgb: [60, 80, 110] },
      { t: 1.0, rgb: [235, 245, 255] },
    ],
  },
  {
    id: "gold-dust",
    label: "Gold Dust",
    stops: [
      { t: 0.0, rgb: [20, 14, 6] },
      { t: 0.5, rgb: [120, 80, 30] },
      { t: 0.8, rgb: [220, 170, 70] },
      { t: 1.0, rgb: [255, 245, 210] },
    ],
  },
];

export function getGradientPreset(id: string): GradientPreset | undefined {
  return GRADIENT_PRESETS.find((p) => p.id === id);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Sample a preset into a 256×1 RGBA ramp (Uint8Array of length 1024). Stops are
 * sorted defensively (user-authored custom stops may arrive out of order);
 * positions between them are linearly interpolated, ends held flat beyond the
 * first/last stop.
 */
export function buildGradientLut(preset: GradientPreset): Uint8Array {
  const stops = [...preset.stops].sort((a, b) => a.t - b.t);
  const first = stops[0]!;
  const last = stops[stops.length - 1]!;
  const out = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let rgb: [number, number, number];
    if (t <= first.t) {
      // Hold the first stop flat — never extrapolate below the ramp (doing so
      // produced wild out-of-gamut colors when a stop was dragged inward).
      rgb = first.rgb;
    } else if (t >= last.t) {
      rgb = last.rgb;
    } else {
      // Find the bracketing pair; guaranteed to exist given the two cases above.
      let lo = first;
      let hi = last;
      for (let s = 0; s < stops.length - 1; s++) {
        if (t >= stops[s]!.t && t <= stops[s + 1]!.t) {
          lo = stops[s]!;
          hi = stops[s + 1]!;
          break;
        }
      }
      const span = hi.t - lo.t;
      const f = span <= 0 ? 0 : Math.min(1, Math.max(0, (t - lo.t) / span));
      rgb = [
        lerp(lo.rgb[0], hi.rgb[0], f),
        lerp(lo.rgb[1], hi.rgb[1], f),
        lerp(lo.rgb[2], hi.rgb[2], f),
      ];
    }
    out[i * 4] = Math.round(rgb[0]);
    out[i * 4 + 1] = Math.round(rgb[1]);
    out[i * 4 + 2] = Math.round(rgb[2]);
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** CSS `linear-gradient(...)` string for rendering a swatch preview. */
export function gradientCss(preset: GradientPreset): string {
  const stops = preset.stops
    .map((s) => `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]}) ${Math.round(s.t * 100)}%`)
    .join(", ");
  return `linear-gradient(90deg, ${stops})`;
}

/** CSS gradient string straight from a raw stop list (used for custom ramps). */
export function gradientCssFromStops(stops: GradientStop[]): string {
  const sorted = [...stops].sort((a, b) => a.t - b.t);
  const parts = sorted.map(
    (s) => `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]}) ${Math.round(s.t * 100)}%`
  );
  return `linear-gradient(90deg, ${parts.join(", ")})`;
}

/** #rrggbb -> [r,g,b] (0..255). Falls back to black on malformed input. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** [r,g,b] (0..255) -> #rrggbb. */
export function rgbToHex([r, g, b]: [number, number, number]): string {
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}
