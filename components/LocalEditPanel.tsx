"use client";

/**
 * "Say it, don't mask it" — the spoken local-adjustment panel.
 *
 * The UX is built around one principle: the detector is probabilistic, so being
 * wrong must be CHEAP and VISIBLE rather than hidden. Nothing is applied until
 * the user has seen the region highlighted on their own photo, and a
 * low-confidence detection says so plainly instead of quietly applying a
 * garbage mask.
 */

import { useState } from "react";
import type { LocalAdjustment, RegionMask } from "@/lib/masking/types";
import type { MaskToolKind } from "@/lib/masking/tools";
import { COMBINE_MODES, type CombineMode, type MaskComponent } from "@/lib/masking/compose";
import { REGIONS, regionsByKind } from "@/lib/masking/registry";

const MODES: { id: "say" | MaskToolKind; label: string }[] = [
  { id: "say", label: "Say it" },
  { id: "radial", label: "Radial" },
  { id: "linear", label: "Graduated" },
  { id: "brush", label: "Brush" },
];

interface LocalEditPanelProps {
  /** Which way the mask is being made: spoken, or a manual tool. */
  mode: "say" | MaskToolKind;
  onModeChange(next: "say" | MaskToolKind): void;
  /** Brush settings (only used in brush mode). */
  brushRadius: number;
  onBrushRadiusChange(v: number): void;
  brushHardness: number;
  onBrushHardnessChange(v: number): void;
  brushErase: boolean;
  onBrushEraseChange(v: boolean): void;
  /** Edge softness of a radial mask. */
  radialFeather: number;
  onFeatherChange(v: number): void;
  /** Tilt of a radial mask, in degrees. */
  radialAngle: number;
  onAngleChange(v: number): void;
  /** Wipe the current manual shape. */
  onClearShape(): void;
  /** The mask stack. */
  components: MaskComponent[];
  selectedComponentId: string | null;
  onSelectComponent(id: string): void;
  onSetComponentMode(id: string, mode: CombineMode): void;
  onToggleComponent(id: string): void;
  onDeleteComponent(id: string): void;
  /** Overlay tint. */
  overlayColor: "teal" | "red" | "white";
  onOverlayColorChange(c: "teal" | "red" | "white"): void;
  /** The sentence the user typed. */
  phrase: string;
  onPhraseChange(next: string): void;
  /** Run detection + parse for the current phrase. */
  onFindRegion(): void;
  busy: boolean;
  /** Parse/detect failure message, if any. */
  error: string | null;
  /** The detected region, once found. */
  mask: RegionMask | null;
  /** What we understood the user to be asking for. */
  summary: string | null;
  adjustment: LocalAdjustment;
  onAdjustmentChange(next: LocalAdjustment): void;
  showOverlay: boolean;
  onToggleOverlay(next: boolean): void;
  onInvert(): void;
  /** Commit the local edit into history. */
  onApply(): void;
  /** Throw the mask away. */
  onDiscard(): void;
}

/** Confidence under this is reported as "not sure" and needs confirmation. */
const LOW_CONFIDENCE = 0.45;

function Row({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange(v: number): void;
  format?(v: number): string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="text-gray-400">{label}</span>
        <span className="font-mono text-gray-300">
          {format ? format(value) : value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-neon"
      />
    </div>
  );
}

export default function LocalEditPanel({
  mode,
  onModeChange,
  brushRadius,
  onBrushRadiusChange,
  brushHardness,
  onBrushHardnessChange,
  brushErase,
  onBrushEraseChange,
  radialFeather,
  onFeatherChange,
  radialAngle,
  onAngleChange,
  onClearShape,
  components,
  selectedComponentId,
  onSelectComponent,
  onSetComponentMode,
  onToggleComponent,
  onDeleteComponent,
  overlayColor,
  onOverlayColorChange,
  phrase,
  onPhraseChange,
  onFindRegion,
  busy,
  error,
  mask,
  summary,
  adjustment,
  onAdjustmentChange,
  showOverlay,
  onToggleOverlay,
  onInvert,
  onApply,
  onDiscard,
}: LocalEditPanelProps) {
  const [showHelp, setShowHelp] = useState(false);
  // Only a detected region can be "low confidence" — the others are exact.
  const lowConfidence =
    mask !== null && mask.kind === "detected" && mask.confidence < LOW_CONFIDENCE;
  // Caveats worth stating up front (e.g. that "skin tones" is a hue range, not
  // face detection).
  const regionNote = mask
    ? REGIONS.find((r) => r.label === mask.label)?.note ?? null
    : null;
  const set = (patch: Partial<LocalAdjustment>) =>
    onAdjustmentChange({ ...adjustment, ...patch });

  return (
    <div className="space-y-4">
      {/* Mode switcher: spoken regions, or an ordinary mask tool. */}
      <div className="flex gap-1 rounded-lg bg-black/30 p-1">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onModeChange(m.id)}
            className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
              mode === m.id
                ? "bg-neon text-black"
                : "text-gray-400 hover:text-neon"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode !== "say" && (
        <div className="space-y-3">
          <p className="text-[11px] leading-relaxed text-gray-400">
            {mode === "radial"
              ? "Drag on the photo to place a radial mask. Drag it to move, or the handles to resize."
              : mode === "linear"
              ? "Drag across the photo to place a graduated mask. Drag either endpoint to adjust."
              : "Paint on the photo to build a mask. Hold Alt to erase."}
          </p>

          {mode === "radial" && mask && (
            <div className="space-y-2.5">
              <Row
                label="Feather"
                value={radialFeather}
                min={0}
                max={1}
                step={0.05}
                onChange={onFeatherChange}
                format={(v) => `${Math.round(v * 100)}%`}
              />
              <Row
                label="Tilt"
                value={radialAngle}
                min={-180}
                max={180}
                step={1}
                onChange={onAngleChange}
                format={(v) => `${Math.round(v)}°`}
              />
            </div>
          )}

          {mode === "brush" && (
            <div className="space-y-2.5">
              <Row
                label="Brush size"
                value={brushRadius}
                min={0.02}
                max={0.4}
                step={0.01}
                onChange={onBrushRadiusChange}
                format={(v) => `${Math.round(v * 100)}%`}
              />
              <Row
                label="Hardness"
                value={brushHardness}
                min={0}
                max={1}
                step={0.05}
                onChange={onBrushHardnessChange}
                format={(v) => `${Math.round(v * 100)}%`}
              />
              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-gray-300">
                <input
                  type="checkbox"
                  checked={brushErase}
                  onChange={(e) => onBrushEraseChange(e.target.checked)}
                  className="accent-neon"
                />
                Erase mode <span className="text-gray-600">(or hold Alt)</span>
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={onClearShape}
            className="w-full rounded-lg border border-edge bg-black/20 px-2 py-2 text-[11px] font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon"
          >
            Clear mask
          </button>
        </div>
      )}

      {mode === "say" && (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-neon">Say it, don&apos;t mask it</h3>
          <button
            type="button"
            onClick={() => setShowHelp((s) => !s)}
            className="text-[10px] text-gray-500 underline decoration-dotted hover:text-neon"
          >
            {showHelp ? "hide" : "what can I say?"}
          </button>
        </div>
        {showHelp && (
          <div className="mb-2 space-y-1.5 rounded-lg border border-edge bg-black/30 p-2.5 text-[10px] leading-relaxed text-gray-400">
            <p>
              Describe a local edit in plain words. It all runs{" "}
              <span className="text-neon">on your device</span> — no upload, no
              API cost, no model download.
            </p>
            <p>
              <span className="text-gray-300">Found in the photo:</span>{" "}
              {regionsByKind().detected.join(", ")}
            </p>
            <p>
              <span className="text-gray-300">By brightness (exact):</span>{" "}
              {regionsByKind().tonal.join(", ")}
            </p>
            <p>
              <span className="text-gray-300">By position (exact):</span>{" "}
              {regionsByKind().geometric.join(", ")}
            </p>
            <p className="pt-0.5">
              <span className="text-gray-300">Changes:</span> darken · brighten ·
              warm · cool · punch · mute · add contrast · soften — plus “a bit” /
              “a lot”, and “the top third / half / quarter”.
            </p>
            <p className="text-gray-500">
              <span className="text-gray-300">Try:</span> darken the sky a bit ·
              warm up the skin tones · lift the shadows · add contrast to the
              water · mute the foliage · darken the edges · soften the highlights
            </p>
          </div>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={phrase}
            onChange={(e) => onPhraseChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !busy && phrase.trim()) onFindRegion();
            }}
            placeholder="darken the sky a bit"
            className="min-w-0 flex-1 rounded-lg border border-edge bg-black/30 px-2.5 py-2 text-xs text-gray-200 placeholder:text-gray-600 focus:border-neon/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={onFindRegion}
            disabled={busy || !phrase.trim()}
            className="shrink-0 rounded-lg border border-neon/60 bg-neon/10 px-3 py-2 text-xs font-semibold text-neon transition hover:bg-neon/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "…" : "Find"}
          </button>
        </div>

        {error && (
          <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[10px] leading-relaxed text-amber-200/90">
            {error}
          </p>
        )}
      </div>
      )}

      {/* --- The mask stack --- */}
      {components.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-semibold text-gray-300">
              Mask stack <span className="text-gray-600">({components.length})</span>
            </h4>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-gray-600">overlay</span>
              {(["teal", "red", "white"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onOverlayColorChange(c)}
                  title={`${c} overlay`}
                  className={`h-3.5 w-3.5 rounded-full border transition ${
                    overlayColor === c ? "border-white" : "border-white/25"
                  }`}
                  style={{
                    background:
                      c === "teal" ? "#1af2bf" : c === "red" ? "#f23340" : "#ffffff",
                  }}
                />
              ))}
            </div>
          </div>

          {components.map((c, i) => {
            const selected = c.id === selectedComponentId;
            return (
              <div
                key={c.id}
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition ${
                  selected
                    ? "border-neon/60 bg-neon/10"
                    : "border-edge bg-black/20 hover:border-neon/30"
                }`}
              >
                <input
                  type="checkbox"
                  checked={c.enabled}
                  onChange={() => onToggleComponent(c.id)}
                  title={c.enabled ? "Hide this mask" : "Show this mask"}
                  className="accent-neon"
                />
                <button
                  type="button"
                  onClick={() => onSelectComponent(c.id)}
                  className={`min-w-0 flex-1 truncate text-left text-[11px] font-medium ${
                    selected ? "text-neon" : "text-gray-300"
                  } ${c.enabled ? "" : "opacity-40 line-through"}`}
                >
                  {c.label}
                </button>

                {/* The first component seeds the stack, so its mode is moot. */}
                {i === 0 ? (
                  <span className="px-1 text-[10px] text-gray-600" title="Base of the stack">
                    base
                  </span>
                ) : (
                  <div className="flex overflow-hidden rounded border border-edge">
                    {COMBINE_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSetComponentMode(c.id, m.id)}
                        title={m.hint}
                        className={`px-1.5 py-0.5 text-[11px] leading-none transition ${
                          c.mode === m.id
                            ? "bg-neon text-black"
                            : "text-gray-500 hover:text-neon"
                        }`}
                      >
                        {m.symbol}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onDeleteComponent(c.id)}
                  title="Delete this mask"
                  className="px-1 text-gray-600 transition hover:text-red-400"
                >
                  ×
                </button>
              </div>
            );
          })}
          <p className="text-[10px] leading-relaxed text-gray-600">
            Pick a tool or say a region to add to the stack. + adds, − cuts away,
            ∩ keeps only the overlap.
          </p>
        </div>
      )}

      {mask && (
        <div className="space-y-3 rounded-lg border border-edge bg-black/20 p-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-200">
                Found: <span className="text-neon">{mask.label}</span>
              </span>
              <span className="font-mono text-[10px] text-gray-500">
                {Math.round(mask.coverage * 100)}% of frame
              </span>
            </div>
            {summary && (
              <p className="mt-0.5 text-[10px] italic text-gray-500">
                understood as “{summary}”
              </p>
            )}
          </div>

          {/* Confidence is only a meaningful question for a DETECTED region.
              A geometric or tonal region is defined, not inferred, so claiming
              a confidence score for it would be theatre. */}
          <div
            className={`rounded-md border p-2 text-[10px] leading-relaxed ${
              lowConfidence
                ? "border-amber-500/40 bg-amber-500/10 text-amber-200/90"
                : "border-edge bg-black/20 text-gray-500"
            }`}
          >
            {mask.kind !== "detected" ? (
              <>
                Exact region — {mask.kind === "geometric" ? "defined by position" : "defined by brightness"}, nothing was guessed.
              </>
            ) : lowConfidence ? (
              <>
                <span className="font-semibold">Not very sure about this one.</span>{" "}
                Check the overlay before applying — or invert / discard it.
              </>
            ) : (
              <>Confidence {Math.round(mask.confidence * 100)}% — check the overlay to confirm.</>
            )}
          </div>

          {regionNote && (
            <p className="text-[10px] leading-relaxed text-gray-500">{regionNote}</p>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-gray-300">
            <input
              type="checkbox"
              checked={showOverlay}
              onChange={(e) => onToggleOverlay(e.target.checked)}
              className="accent-neon"
            />
            Show the region on the photo
          </label>

          <div className="space-y-2.5 border-t border-edge pt-3">
            <Row
              label="Exposure"
              value={adjustment.exposure}
              min={-2}
              max={2}
              step={0.05}
              onChange={(v) => set({ exposure: v })}
              format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(2)} EV`}
            />
            <Row
              label="Warm / Cool"
              value={adjustment.tempShift}
              min={-1}
              max={1}
              step={0.05}
              onChange={(v) => set({ tempShift: v })}
            />
            <Row
              label="Saturation"
              value={adjustment.saturation}
              min={-1}
              max={1}
              step={0.05}
              onChange={(v) => set({ saturation: v })}
            />
            <Row
              label="Contrast"
              value={adjustment.contrast}
              min={-1}
              max={1}
              step={0.05}
              onChange={(v) => set({ contrast: v })}
            />
            <Row
              label="Strength"
              value={adjustment.strength}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => set({ strength: v })}
              format={(v) => `${Math.round(v * 100)}%`}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 border-t border-edge pt-3">
            <button
              type="button"
              onClick={onInvert}
              title="Apply to everything EXCEPT this region"
              className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-[11px] font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon"
            >
              Invert
            </button>
            <button
              type="button"
              onClick={onDiscard}
              className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-[11px] font-semibold text-gray-300 transition hover:border-red-500/50 hover:text-red-300"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={onApply}
              className="rounded-lg border border-neon/60 bg-neon/10 px-2 py-2 text-[11px] font-semibold text-neon transition hover:bg-neon/20"
            >
              Apply
            </button>
          </div>
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-gray-600">
        Local edits are baked into the preview and exported image. They are not
        written into the <span className="font-mono">.xmp</span> preset, which
        stays a global look.
      </p>
    </div>
  );
}
