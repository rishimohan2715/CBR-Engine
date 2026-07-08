"use client";

import ToneSlider from "./ToneSlider";
import ColorWheel from "./ColorWheel";
import { PARAM_BOUNDS } from "@/lib/schema";
import { highlightWeight, midtoneWeight, shadowWeight } from "@/lib/webgl/uniforms";
import type { DevelopSettings } from "@/lib/types";

interface ColorGradePanelProps {
  settings: DevelopSettings;
  onLiveChange: (next: DevelopSettings) => void;
  onCommit: (next: DevelopSettings) => void;
  disabled?: boolean;
}

type WeightFn = (luma: number, blending: number, balance: number) => number;

interface RegionKeys {
  label: string;
  hint: string;
  hue: keyof DevelopSettings;
  sat: keyof DevelopSettings;
  lum: keyof DevelopSettings;
  blending: keyof DevelopSettings;
  balance: keyof DevelopSettings;
  weightFn: WeightFn;
}

const REGIONS: RegionKeys[] = [
  {
    label: "Shadows",
    hint: "darkest tones",
    hue: "shadowHue",
    sat: "shadowSat",
    lum: "shadowLum",
    blending: "shadowBlending",
    balance: "shadowBalance",
    weightFn: shadowWeight,
  },
  {
    label: "Midtones",
    hint: "mid tones",
    hue: "midtoneHue",
    sat: "midtoneSat",
    lum: "midtoneLum",
    blending: "midtoneBlending",
    balance: "midtoneBalance",
    weightFn: midtoneWeight,
  },
  {
    label: "Highlights",
    hint: "brightest tones",
    hue: "highlightHue",
    sat: "highlightSat",
    lum: "highlightLum",
    blending: "highlightBlending",
    balance: "highlightBalance",
    weightFn: highlightWeight,
  },
];

const SPARK_W = 168;
const SPARK_H = 30;
const SPARK_SAMPLES = 32;

/** Tiny SVG sparkline plotting a region's tonal mask (weight vs. luma 0..1). */
function MaskSparkline({ weightFn, blending, balance }: { weightFn: WeightFn; blending: number; balance: number }) {
  const b = blending / 100;
  const bal = balance / 100;
  const points = Array.from({ length: SPARK_SAMPLES }, (_, i) => {
    const luma = i / (SPARK_SAMPLES - 1);
    const w = weightFn(luma, b, bal);
    const x = luma * SPARK_W;
    const y = SPARK_H - w * (SPARK_H - 3) - 1.5;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <svg
      width={SPARK_W}
      height={SPARK_H}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      className="rounded bg-black/30"
      aria-hidden
    >
      {/* Luma gradient backdrop so the mask reads against the tonal range. */}
      <defs>
        <linearGradient id="lumaRamp" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000" />
          <stop offset="100%" stopColor="#fff" />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={SPARK_W} height={SPARK_H} fill="url(#lumaRamp)" opacity={0.12} />
      <polyline
        points={points}
        fill="none"
        stroke="#f59e0b"
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Per-region color grading. Unlike Lightroom's single shared Blending/Balance,
 * each of Shadows / Midtones / Highlights gets its OWN wheel plus its own
 * Luminance, Blending (how wide its tonal mask reaches) and Balance (where along
 * the tonal range that mask sits) — so every region is independently tunable.
 * A live sparkline shows exactly where each region's mask currently sits.
 */
export default function ColorGradePanel({
  settings,
  onLiveChange,
  onCommit,
  disabled,
}: ColorGradePanelProps) {
  const setField =
    (emit: (next: DevelopSettings) => void) =>
    (key: keyof DevelopSettings, value: number) =>
      emit({ ...settings, [key]: value });

  const live = setField(onLiveChange);
  const commit = setField(onCommit);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-gray-500">
          Color grading
        </p>
        <span className="text-[10px] text-gray-600">double-click a wheel to reset</span>
      </div>

      {REGIONS.map((r) => {
        const blendBound = PARAM_BOUNDS[r.blending];
        const balanceBound = PARAM_BOUNDS[r.balance];
        const isNeutral =
          settings[r.sat] === 0 &&
          settings[r.lum] === 0 &&
          settings[r.blending] === 50 &&
          settings[r.balance] === 0;
        const resetRegion = () =>
          onCommit({
            ...settings,
            [r.hue]: 0,
            [r.sat]: 0,
            [r.lum]: 0,
            [r.blending]: 50,
            [r.balance]: 0,
          });
        return (
          <div
            key={r.label}
            className="rounded-xl border border-edge bg-black/25 p-4"
          >
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="text-sm font-semibold text-gray-100">{r.label}</h3>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-600">{r.hint}</span>
                <button
                  type="button"
                  onClick={resetRegion}
                  disabled={disabled || isNeutral}
                  title={`Reset ${r.label}`}
                  className="text-[10px] text-gray-500 underline decoration-dotted hover:text-neon disabled:cursor-not-allowed disabled:opacity-30"
                >
                  reset
                </button>
              </div>
            </div>
            <div className="grid grid-cols-[148px_1fr] items-start gap-4">
              <ColorWheel
                label=""
                hue={settings[r.hue]}
                sat={settings[r.sat]}
                lum={settings[r.lum]}
                disabled={disabled}
                onChange={({ hue, sat, lum }) =>
                  onLiveChange({
                    ...settings,
                    [r.hue]: hue,
                    [r.sat]: sat,
                    [r.lum]: lum,
                  })
                }
                onCommit={({ hue, sat, lum }) =>
                  onCommit({
                    ...settings,
                    [r.hue]: hue,
                    [r.sat]: sat,
                    [r.lum]: lum,
                  })
                }
              />
              <div className="space-y-2.5">
                <ToneSlider
                  label="Blending"
                  value={settings[r.blending]}
                  min={blendBound.min}
                  max={blendBound.max}
                  disabled={disabled}
                  onChange={(v) => live(r.blending, v)}
                  onCommit={(v) => commit(r.blending, v)}
                />
                <ToneSlider
                  label="Balance"
                  value={settings[r.balance]}
                  min={balanceBound.min}
                  max={balanceBound.max}
                  disabled={disabled}
                  onChange={(v) => live(r.balance, v)}
                  onCommit={(v) => commit(r.balance, v)}
                />
                <div className="flex justify-end">
                  <MaskSparkline
                    weightFn={r.weightFn}
                    blending={settings[r.blending]}
                    balance={settings[r.balance]}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
