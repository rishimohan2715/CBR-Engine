"use client";

import ToneSlider from "./ToneSlider";
import {
  GRADIENT_PRESETS,
  gradientCss,
  gradientCssFromStops,
  hexToRgb,
  rgbToHex,
} from "@/lib/gradients";
import type { GradientMapState, GradientMapStop } from "@/lib/types";

interface GradientPanelProps {
  value: GradientMapState;
  onLiveChange: (next: GradientMapState) => void;
  onCommit: (next: GradientMapState) => void;
  disabled?: boolean;
}

const MAX_STOPS = 6;

/**
 * Photoshop-style gradient map controls: pick a curated ramp OR build a fully
 * custom one (color picker + position per stop), dial the blend strength, and
 * optionally keep the scene's own luminance (recolour instead of flatten).
 * Purely creative — baked into the preview + saved PNG, never the XMP.
 */
export default function GradientPanel({
  value,
  onLiveChange,
  onCommit,
  disabled,
}: GradientPanelProps) {
  const isCustom = value.preset === "custom";

  const selectPreset = (id: string) => {
    // Selecting a ramp with the effect off gives it a sensible default strength.
    const opacity = value.opacity === 0 ? 70 : value.opacity;
    onCommit({ ...value, preset: id, opacity });
  };

  const clear = () =>
    onCommit({ ...value, preset: "none", opacity: 0 });

  const sortedStops = [...value.customStops].sort((a, b) => a.t - b.t);

  const commitStops = (stops: GradientMapStop[]) => {
    const opacity = value.opacity === 0 ? 70 : value.opacity;
    onCommit({ ...value, preset: "custom", customStops: stops, opacity });
  };

  const updateStopColor = (index: number, hex: string) => {
    const stops = sortedStops.map((s, i) => (i === index ? { ...s, rgb: hexToRgb(hex) } : s));
    commitStops(stops);
  };

  const updateStopPosLive = (index: number, t: number) => {
    const stops = sortedStops.map((s, i) => (i === index ? { ...s, t: t / 100 } : s));
    onLiveChange({ ...value, preset: "custom", customStops: stops });
  };

  const updateStopPosCommit = (index: number, t: number) => {
    const stops = sortedStops.map((s, i) => (i === index ? { ...s, t: t / 100 } : s));
    commitStops(stops);
  };

  const addStop = () => {
    if (sortedStops.length >= MAX_STOPS) return;
    // Insert at the widest gap's midpoint with an interpolated color.
    let bestGap = -1;
    let bestIdx = 0;
    for (let i = 0; i < sortedStops.length - 1; i++) {
      const gap = sortedStops[i + 1]!.t - sortedStops[i]!.t;
      if (gap > bestGap) {
        bestGap = gap;
        bestIdx = i;
      }
    }
    const a = sortedStops[bestIdx]!;
    const b = sortedStops[bestIdx + 1]!;
    const t = (a.t + b.t) / 2;
    const rgb: [number, number, number] = [
      Math.round((a.rgb[0] + b.rgb[0]) / 2),
      Math.round((a.rgb[1] + b.rgb[1]) / 2),
      Math.round((a.rgb[2] + b.rgb[2]) / 2),
    ];
    commitStops([...sortedStops, { id: `stop-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`, t, rgb }]);
  };

  const removeStop = (index: number) => {
    if (sortedStops.length <= 2) return;
    commitStops(sortedStops.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-gray-500">Gradient map</p>
        {value.opacity > 0 && (
          <button
            type="button"
            onClick={clear}
            disabled={disabled}
            className="text-[10px] text-gray-500 underline decoration-dotted hover:text-neon disabled:opacity-40"
          >
            clear
          </button>
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-gray-600">
        Remaps the image&apos;s brightness onto a colour ramp for a thermal /
        other-worldly look. Baked into the saved image, not the .xmp.
      </p>

      <div className="grid grid-cols-2 gap-2">
        {GRADIENT_PRESETS.map((preset) => {
          const selected = value.preset === preset.id && value.opacity > 0;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => selectPreset(preset.id)}
              className={[
                "group flex flex-col gap-1.5 rounded-lg border p-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40",
                selected
                  ? "border-neon bg-neon/10"
                  : "border-edge hover:border-neon/50",
              ].join(" ")}
            >
              <span
                className="h-6 w-full rounded"
                style={{ background: gradientCss(preset) }}
              />
              <span
                className={[
                  "text-[11px] font-medium",
                  selected ? "text-neon" : "text-gray-300",
                ].join(" ")}
              >
                {preset.label}
              </span>
            </button>
          );
        })}

        {/* Custom ramp tile */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => commitStops(sortedStops)}
          className={[
            "group flex flex-col gap-1.5 rounded-lg border p-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40",
            isCustom && value.opacity > 0
              ? "border-neon bg-neon/10"
              : "border-edge hover:border-neon/50",
          ].join(" ")}
        >
          <span
            className="h-6 w-full rounded"
            style={{ background: gradientCssFromStops(sortedStops) }}
          />
          <span
            className={[
              "text-[11px] font-medium",
              isCustom && value.opacity > 0 ? "text-neon" : "text-gray-300",
            ].join(" ")}
          >
            Custom…
          </span>
        </button>
      </div>

      {isCustom && (
        <div className="space-y-2.5 rounded-lg border border-edge bg-black/25 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wide text-gray-500">
              Stops
            </span>
            <button
              type="button"
              onClick={addStop}
              disabled={disabled || sortedStops.length >= MAX_STOPS}
              className="text-[10px] text-neon underline decoration-dotted disabled:cursor-not-allowed disabled:opacity-40"
            >
              + add stop
            </button>
          </div>
          {sortedStops.map((stop, i) => (
            <div key={stop.id || i} className="flex items-center gap-2.5">
              <input
                type="color"
                value={rgbToHex(stop.rgb)}
                disabled={disabled}
                onChange={(e) => updateStopColor(i, e.target.value)}
                className="h-7 w-9 shrink-0 cursor-pointer rounded border border-edge bg-transparent p-0.5"
                aria-label={`Stop ${i + 1} colour`}
              />
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(stop.t * 100)}
                disabled={disabled}
                onChange={(e) => updateStopPosLive(i, Number(e.target.value))}
                onPointerUp={(e) =>
                  updateStopPosCommit(i, Number((e.target as HTMLInputElement).value))
                }
                className="tone-slider-input w-full appearance-none bg-transparent"
                aria-label={`Stop ${i + 1} position`}
              />
              <span className="w-8 text-right font-mono text-[10px] text-gray-400">
                {Math.round(stop.t * 100)}%
              </span>
              <button
                type="button"
                onClick={() => removeStop(i)}
                disabled={disabled || sortedStops.length <= 2}
                className="text-gray-600 transition hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-30"
                aria-label={`Remove stop ${i + 1}`}
                title="Remove stop"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3 border-t border-edge pt-4">
        <ToneSlider
          label="Strength"
          value={value.opacity}
          min={0}
          max={100}
          disabled={disabled || value.preset === "none"}
          onChange={(v) => onLiveChange({ ...value, opacity: v })}
          onCommit={(v) => onCommit({ ...value, opacity: v })}
        />
        <label className="flex items-center gap-2.5 text-xs text-gray-300">
          <input
            type="checkbox"
            checked={value.preserveLuma}
            disabled={disabled}
            onChange={(e) => onCommit({ ...value, preserveLuma: e.target.checked })}
            className="h-3.5 w-3.5 accent-neon"
          />
          Preserve original luminance (recolour only)
        </label>
      </div>
    </div>
  );
}
