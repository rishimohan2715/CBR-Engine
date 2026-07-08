"use client";

import ToneSlider from "./ToneSlider";
import { PARAM_BOUNDS } from "@/lib/schema";
import type { DevelopSettings } from "@/lib/types";

interface DevelopPanelProps {
  settings: DevelopSettings;
  /** Fires on every drag tick — wire to the imperative GL render call. */
  onLiveChange: (next: DevelopSettings) => void;
  /** Fires on release — wire to committed React state (XMP export, etc.). */
  onCommit: (next: DevelopSettings) => void;
  disabled?: boolean;
}

const TONE_SLIDERS: Array<{ key: keyof DevelopSettings; label: string }> = [
  { key: "exposure", label: "Exposure" },
  { key: "contrast", label: "Contrast" },
  { key: "highlights", label: "Highlights" },
  { key: "shadows", label: "Shadows" },
  { key: "whites", label: "Whites" },
  { key: "blacks", label: "Blacks" },
  { key: "temperature", label: "Temperature" },
  { key: "tint", label: "Tint" },
  { key: "saturation", label: "Saturation" },
  { key: "vibrance", label: "Vibrance" },
];

const PRESENCE_SLIDERS: Array<{ key: keyof DevelopSettings; label: string }> = [
  { key: "texture", label: "Texture" },
  { key: "clarity", label: "Clarity" },
  { key: "dehaze", label: "Dehaze" },
  { key: "vignetteAmount", label: "Vignette" },
];

const DETAIL_SLIDERS: Array<{ key: keyof DevelopSettings; label: string }> = [
  { key: "sharpness", label: "Sharpness" },
  { key: "luminanceNR", label: "Luminance NR" },
  { key: "colorNR", label: "Color NR" },
];

const GRAIN_SLIDERS: Array<{ key: keyof DevelopSettings; label: string }> = [
  { key: "grainAmount", label: "Amount" },
  { key: "grainSize", label: "Size" },
  { key: "grainRoughness", label: "Roughness" },
];

/**
 * Interactive develop controls: drag/click-drag tone sliders + draggable
 * color-grading wheels, all editing the same `DevelopSettings` object that
 * the AI copilot also reads/writes.
 */
export default function DevelopPanel({
  settings,
  onLiveChange,
  onCommit,
  disabled,
}: DevelopPanelProps) {
  const setField = (key: keyof DevelopSettings, value: number): DevelopSettings => ({
    ...settings,
    [key]: value,
  });

  const renderSliders = (items: Array<{ key: keyof DevelopSettings; label: string }>) =>
    items.map(({ key, label }) => {
      const bound = PARAM_BOUNDS[key];
      return (
        <li key={key}>
          <ToneSlider
            label={label}
            value={settings[key]}
            min={bound.min}
            max={bound.max}
            step={bound.integer ? 1 : 0.01}
            disabled={disabled}
            onChange={(v) => onLiveChange(setField(key, v))}
            onCommit={(v) => onCommit(setField(key, v))}
          />
        </li>
      );
    });

  const grainOff = settings.grainAmount === 0;

  return (
    <div>
      <ul className="space-y-2.5">{renderSliders(TONE_SLIDERS)}</ul>

      <div className="mt-5 border-t border-edge pt-4">
        <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">
          Presence
        </p>
        <ul className="space-y-2.5">{renderSliders(PRESENCE_SLIDERS)}</ul>
      </div>

      {/* --- Detail: sharpening + noise reduction --- */}
      <div className="mt-5 border-t border-edge pt-4">
        <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">
          Detail — sharpening &amp; noise
        </p>
        <ul className="space-y-2.5">{renderSliders(DETAIL_SLIDERS)}</ul>
        <p className="mt-2 text-[11px] leading-relaxed text-gray-600">
          Sharpness enhances edges (edge-gated to avoid crunching noise). Color
          NR clears chroma speckle; Luminance NR smooths grainy luma while
          preserving edges. All export to the .xmp.
        </p>
      </div>

      {/* --- Grain: amount / size / roughness --- */}
      <div className="mt-5 border-t border-edge pt-4">
        <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">Grain</p>
        <ul className="space-y-2.5">
          {GRAIN_SLIDERS.map(({ key, label }) => {
            const bound = PARAM_BOUNDS[key];
            // Size / roughness do nothing until there's grain to shape.
            const dimmed = disabled || (grainOff && key !== "grainAmount");
            return (
              <li key={key}>
                <ToneSlider
                  label={label}
                  value={settings[key]}
                  min={bound.min}
                  max={bound.max}
                  step={1}
                  disabled={dimmed}
                  onChange={(v) => onLiveChange(setField(key, v))}
                  onCommit={(v) => onCommit(setField(key, v))}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
