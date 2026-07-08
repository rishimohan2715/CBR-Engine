"use client";

import { useState } from "react";
import type { DevelopSettings } from "@/lib/types";
import ToneSlider from "./ToneSlider";

const HSL_COLORS = [
  { id: "Red", color: "#ef4444" },
  { id: "Orange", color: "#f97316" },
  { id: "Yellow", color: "#eab308" },
  { id: "Green", color: "#22c55e" },
  { id: "Aqua", color: "#06b6d4" },
  { id: "Blue", color: "#3b82f6" },
  { id: "Purple", color: "#a855f7" },
  { id: "Magenta", color: "#ec4899" },
] as const;

type HslColorId = typeof HSL_COLORS[number]["id"];

interface HslPanelProps {
  settings: DevelopSettings;
  onLiveChange: (next: DevelopSettings) => void;
  onCommit: (next: DevelopSettings) => void;
}

export default function HslPanel({ settings, onLiveChange, onCommit }: HslPanelProps) {
  const [activeColor, setActiveColor] = useState<HslColorId>("Red");

  return (
    <div className="space-y-6">
      {/* Color Selector */}
      <div className="flex justify-between px-2">
        {HSL_COLORS.map(({ id, color }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveColor(id)}
            className={`h-6 w-6 rounded-full border-2 transition-all ${
              activeColor === id ? "scale-125 border-white shadow-lg" : "border-transparent hover:scale-110"
            }`}
            style={{ backgroundColor: color }}
            aria-label={id}
          />
        ))}
      </div>

      {/* Active Color Sliders */}
      <div className="space-y-4 rounded-xl border border-edge bg-black/20 p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-200">{activeColor}</span>
          <button
            type="button"
            onClick={() => {
              const next = { ...settings };
              next[`hsl${activeColor}Hue` as keyof DevelopSettings] = 0;
              next[`hsl${activeColor}Sat` as keyof DevelopSettings] = 0;
              next[`hsl${activeColor}Lum` as keyof DevelopSettings] = 0;
              onCommit(next);
            }}
            className="text-[10px] uppercase tracking-wider text-gray-500 hover:text-white"
          >
            Reset
          </button>
        </div>

        <ToneSlider
          label="Hue"
          min={-100}
          max={100}
          value={settings[`hsl${activeColor}Hue` as keyof DevelopSettings] as number}
          onChange={(v) => onLiveChange({ ...settings, [`hsl${activeColor}Hue`]: v })}
          onCommit={(v) => onCommit({ ...settings, [`hsl${activeColor}Hue`]: v })}
        />
        <ToneSlider
          label="Saturation"
          min={-100}
          max={100}
          value={settings[`hsl${activeColor}Sat` as keyof DevelopSettings] as number}
          onChange={(v) => onLiveChange({ ...settings, [`hsl${activeColor}Sat`]: v })}
          onCommit={(v) => onCommit({ ...settings, [`hsl${activeColor}Sat`]: v })}
        />
        <ToneSlider
          label="Luminance"
          min={-100}
          max={100}
          value={settings[`hsl${activeColor}Lum` as keyof DevelopSettings] as number}
          onChange={(v) => onLiveChange({ ...settings, [`hsl${activeColor}Lum`]: v })}
          onCommit={(v) => onCommit({ ...settings, [`hsl${activeColor}Lum`]: v })}
        />
      </div>
    </div>
  );
}
