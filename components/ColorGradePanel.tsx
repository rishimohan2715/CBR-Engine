"use client";

import { useState } from "react";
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
type Region = {
  label: string;
  hint: string;
  hue: keyof DevelopSettings;
  sat: keyof DevelopSettings;
  lum: keyof DevelopSettings;
  weightFn?: WeightFn;
};

const REGIONS: Region[] = [
  { label: "Shadows", hint: "dark tones", hue: "shadowHue", sat: "shadowSat", lum: "shadowLum", weightFn: shadowWeight },
  { label: "Midtones", hint: "middle tones", hue: "midtoneHue", sat: "midtoneSat", lum: "midtoneLum", weightFn: midtoneWeight },
  { label: "Highlights", hint: "bright tones", hue: "highlightHue", sat: "highlightSat", lum: "highlightLum", weightFn: highlightWeight },
  { label: "Global", hint: "all tones", hue: "globalHue", sat: "globalSat", lum: "globalLum" },
];

const MASK_W = 168;
const MASK_H = 30;

function MaskSparkline({ id, weightFn, blending, balance }: { id: string; weightFn: WeightFn; blending: number; balance: number }) {
  const points = Array.from({ length: 32 }, (_, i) => {
    const luma = i / 31;
    const weight = weightFn(luma, blending / 100, balance / 100);
    return `${(luma * MASK_W).toFixed(1)},${(MASK_H - weight * (MASK_H - 3) - 1.5).toFixed(1)}`;
  }).join(" ");

  return (
    <svg viewBox={`0 0 ${MASK_W} ${MASK_H}`} className="h-[30px] w-full rounded bg-black/30" aria-hidden>
      <defs>
        <linearGradient id={`grade-luma-ramp-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000" />
          <stop offset="100%" stopColor="#fff" />
        </linearGradient>
      </defs>
      <rect width={MASK_W} height={MASK_H} fill={`url(#grade-luma-ramp-${id})`} opacity={0.12} />
      <polyline points={points} fill="none" stroke="#f59e0b" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function mean(a: number, b: number, c: number) {
  return Math.round((a + b + c) / 3);
}

/** Lightroom-style color grading: tonal wheels, global tint, and shared tonal overlap controls. */
export default function ColorGradePanel({ settings, onLiveChange, onCommit, disabled }: ColorGradePanelProps) {
  const [activeRegion, setActiveRegion] = useState(0);
  const region = REGIONS[activeRegion] ?? REGIONS[0]!;
  const blending = mean(settings.shadowBlending, settings.midtoneBlending, settings.highlightBlending);
  const balance = mean(settings.shadowBalance, settings.midtoneBalance, settings.highlightBalance);

  const setWheel = (emit: (next: DevelopSettings) => void, value: { hue: number; sat: number; lum: number }) =>
    emit({ ...settings, [region.hue]: value.hue, [region.sat]: value.sat, [region.lum]: value.lum });

  const setShared = (emit: (next: DevelopSettings) => void, field: "Blending" | "Balance", value: number) => {
    emit({
      ...settings,
      shadowBlending: field === "Blending" ? value : settings.shadowBlending,
      midtoneBlending: field === "Blending" ? value : settings.midtoneBlending,
      highlightBlending: field === "Blending" ? value : settings.highlightBlending,
      shadowBalance: field === "Balance" ? value : settings.shadowBalance,
      midtoneBalance: field === "Balance" ? value : settings.midtoneBalance,
      highlightBalance: field === "Balance" ? value : settings.highlightBalance,
    });
  };

  const resetRegion = () => onCommit({ ...settings, [region.hue]: 0, [region.sat]: 0, [region.lum]: 0 });
  const neutral = settings[region.hue] === 0 && settings[region.sat] === 0 && settings[region.lum] === 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-gray-500">Color grading</p>
        <button type="button" onClick={resetRegion} disabled={disabled || neutral} className="text-[10px] text-gray-500 underline decoration-dotted hover:text-neon disabled:opacity-30">
          reset {region.label.toLowerCase()}
        </button>
      </div>

      <div role="tablist" aria-label="Color grading range" className="grid grid-cols-4 gap-1 rounded-lg bg-black/30 p-1">
        {REGIONS.map((item, index) => (
          <button
            key={item.label}
            type="button"
            role="tab"
            aria-selected={activeRegion === index}
            aria-controls="color-grade-wheel-panel"
            onClick={() => setActiveRegion(index)}
            className={`min-h-10 rounded-md px-1.5 text-[11px] font-medium transition sm:px-2 ${activeRegion === index ? "bg-neon text-black" : "text-gray-400 hover:text-white"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div id="color-grade-wheel-panel" role="tabpanel" aria-label={`${region.label} color grading`} className="rounded-xl border border-edge bg-black/25 p-3 sm:p-4">
        <div className="grid min-w-0 grid-cols-1 items-center gap-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5">
          <div className="flex min-w-0 justify-center">
            <ColorWheel
              label={region.label}
              hue={settings[region.hue]}
              sat={settings[region.sat]}
              lum={settings[region.lum]}
              disabled={disabled}
              onChange={(value) => setWheel(onLiveChange, value)}
              onCommit={(value) => setWheel(onCommit, value)}
            />
          </div>
          <div className="min-w-0 space-y-3">
            <p className="text-[10px] uppercase tracking-wider text-gray-600">{region.hint}</p>
            <ToneSlider label="Blending" value={blending} min={PARAM_BOUNDS.shadowBlending.min} max={PARAM_BOUNDS.shadowBlending.max} disabled={disabled} onChange={(v) => setShared(onLiveChange, "Blending", v)} onCommit={(v) => setShared(onCommit, "Blending", v)} />
            <ToneSlider label="Balance" value={balance} min={PARAM_BOUNDS.shadowBalance.min} max={PARAM_BOUNDS.shadowBalance.max} disabled={disabled} onChange={(v) => setShared(onLiveChange, "Balance", v)} onCommit={(v) => setShared(onCommit, "Balance", v)} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2" aria-label="Tonal range overlap preview">
        {REGIONS.slice(0, 3).map((item) => (
          <div key={item.label} className="min-w-0 space-y-1">
            <p className="truncate text-[9px] uppercase tracking-wide text-gray-600">{item.label}</p>
            <MaskSparkline id={item.label.toLowerCase()} weightFn={item.weightFn!} blending={blending} balance={balance} />
          </div>
        ))}
      </div>
      <p className="text-[10px] leading-relaxed text-gray-600">Blending controls the overlap between tonal ranges; Balance shifts emphasis between shadows and highlights.</p>
    </div>
  );
}
