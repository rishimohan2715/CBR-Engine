"use client";

import { useCallback, useRef } from "react";

interface ColorWheelProps {
  label: string;
  hue: number; // 0..359
  sat: number; // 0..100
  lum: number; // -100..100
  onChange: (next: { hue: number; sat: number; lum: number }) => void;
  onCommit: (next: { hue: number; sat: number; lum: number }) => void;
  disabled?: boolean;
}

function clampInt(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, Math.round(v)));
}

/**
 * Lightroom-style color grading wheel: puck angle = hue, puck distance from
 * center = saturation. Luminance isn't part of the 2D geometry (same as real
 * Lightroom), so it gets a small sub-slider beneath the wheel. A live swatch
 * shows the resultant tint, and Hue/Sat are also editable as exact numbers for
 * precision entry — both straight out of Lightroom's own Color Grading panel.
 * Double-click the wheel to reset that region's tint back to neutral.
 */
export default function ColorWheel({
  label,
  hue,
  sat,
  lum,
  onChange,
  onCommit,
  disabled,
}: ColorWheelProps) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const activePointer = useRef<number | null>(null);

  const fromPointer = useCallback(
    (clientX: number, clientY: number): { hue: number; sat: number } => {
      const el = wheelRef.current;
      if (!el) return { hue, sat };
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      const maxRadius = Math.min(rect.width, rect.height) / 2;
      const radius = Math.min(1, Math.sqrt(dx * dx + dy * dy) / maxRadius);
      return { hue: Math.round(angle), sat: Math.round(radius * 100) };
    },
    [hue, sat]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (!e.isPrimary) return;
      e.preventDefault();
      dragging.current = true;
      activePointer.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      onChange({ ...fromPointer(e.clientX, e.clientY), lum });
    },
    [disabled, fromPointer, lum, onChange]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current || e.pointerId !== activePointer.current) return;
      onChange({ ...fromPointer(e.clientX, e.clientY), lum });
    },
    [fromPointer, lum, onChange]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current || e.pointerId !== activePointer.current) return;
      dragging.current = false;
      activePointer.current = null;
      onCommit({ ...fromPointer(e.clientX, e.clientY), lum });
    },
    [fromPointer, lum, onCommit]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current || e.pointerId !== activePointer.current) return;
      dragging.current = false;
      activePointer.current = null;
      onCommit({ hue, sat, lum });
    },
    [hue, sat, lum, onCommit]
  );

  const reset = useCallback(() => {
    if (disabled) return;
    onCommit({ hue: 0, sat: 0, lum: 0 });
  }, [disabled, onCommit]);

  const active = sat > 0;
  const puckAngleRad = (hue * Math.PI) / 180;
  // Keep the puck position proportional so the wheel can shrink on phones.
  const puckRadius = (sat / 100) * 43;
  const puckX = 50 + Math.cos(puckAngleRad) * puckRadius;
  const puckY = 50 + Math.sin(puckAngleRad) * puckRadius;

  return (
    <div className="flex flex-col items-center">
      <div
        ref={wheelRef}
        role="slider"
        aria-label={`${label} color wheel`}
        aria-valuenow={hue}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuetext={`${hue} degrees, ${sat} percent saturation`}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 1;
          const next = { hue, sat, lum };
          if (e.key === "ArrowLeft") next.hue = clampInt(hue - step, 0, 359);
          else if (e.key === "ArrowRight") next.hue = clampInt(hue + step, 0, 359);
          else if (e.key === "ArrowDown") next.sat = clampInt(sat - step, 0, 100);
          else if (e.key === "ArrowUp") next.sat = clampInt(sat + step, 0, 100);
          else return;
          e.preventDefault();
          onChange(next);
          onCommit(next);
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onDoubleClick={reset}
        className={[
          "relative aspect-square w-[min(140px,42vw)] touch-none select-none rounded-full",
          disabled ? "cursor-not-allowed opacity-50" : "cursor-crosshair",
        ].join(" ")}
        style={{
          background:
            "conic-gradient(from 90deg, #ff4d4d, #ffd24d, #7bff4d, #4dffd2, #4d7bff, #d24dff, #ff4d4d)",
          boxShadow:
            "inset 0 0 0 1px rgba(255,255,255,0.12), 0 2px 10px rgba(0,0,0,0.45)",
        }}
      >
        {/* Desaturating center so the wheel reads as a hue+sat picker. */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(20,20,28,0.86) 0%, rgba(20,20,28,0.46) 38%, rgba(20,20,28,0.08) 76%, rgba(0,0,0,0.28) 100%)",
          }}
        />
        {/* Crosshair guides. */}
        <div className="pointer-events-none absolute left-1/2 top-2 bottom-2 w-px -translate-x-1/2 bg-white/10" />
        <div className="pointer-events-none absolute top-1/2 left-2 right-2 h-px -translate-y-1/2 bg-white/10" />
        {/* Neutral center dot. */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/30" />
        {/* Draggable puck, with a live-tint swatch fill (Lightroom-style). */}
        <div
          className="pointer-events-none absolute h-[14%] w-[14%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_8px_rgba(0,0,0,0.9)]"
          style={{
            left: `${puckX}%`,
            top: `${puckY}%`,
            background: active ? `hsl(${hue} 95% 55%)` : "rgba(255,255,255,0.18)",
          }}
        />
      </div>

      {label && (
        <p className="mt-2.5 text-xs font-semibold text-gray-100">{label}</p>
      )}

      {/* Numeric H / S entry — exact-value precision, mirrors Lightroom's fields. */}
      <div className="mt-2 flex items-center gap-1.5">
        <NumberField
          value={hue}
          min={0}
          max={359}
          suffix="°"
          disabled={disabled}
          ariaLabel={`${label} hue`}
          onCommit={(v) => onCommit({ hue: clampInt(v, 0, 359), sat, lum })}
        />
        <NumberField
          value={sat}
          min={0}
          max={100}
          suffix="%"
          disabled={disabled}
          ariaLabel={`${label} saturation`}
          onCommit={(v) => onCommit({ hue, sat: clampInt(v, 0, 100), lum })}
        />
      </div>

      <div className="mt-2 flex w-full items-center gap-2">
        <span className="text-[10px] uppercase tracking-wide text-gray-600">Lum</span>
        <input
          type="range"
          min={-100}
          max={100}
          value={lum}
          disabled={disabled}
          onChange={(e) => onChange({ hue, sat, lum: Number(e.target.value) })}
          onPointerUp={(e) =>
            onCommit({ hue, sat, lum: Number((e.target as HTMLInputElement).value) })
          }
          className="tone-slider-input w-full appearance-none bg-transparent"
          aria-label={`${label} luminance`}
        />
        <span className="w-7 text-right font-mono text-[10px] text-gray-400">{lum}</span>
      </div>
    </div>
  );
}

interface NumberFieldProps {
  value: number;
  min: number;
  max: number;
  suffix: string;
  disabled?: boolean;
  ariaLabel: string;
  onCommit: (value: number) => void;
}

/** Small inline numeric entry — commits on blur/Enter, like Lightroom's fields. */
function NumberField({ value, min, max, suffix, disabled, ariaLabel, onCommit }: NumberFieldProps) {
  return (
    <span className="flex items-center rounded-md border border-edge bg-black/40 px-1.5 py-0.5">
      <input
        type="number"
        defaultValue={value}
        key={value}
        min={min}
        max={max}
        disabled={disabled}
        aria-label={ariaLabel}
        className="w-9 bg-transparent text-right font-mono text-[11px] text-gray-100 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        onBlur={(e) => onCommit(Number(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      <span className="ml-0.5 text-[10px] text-gray-600">{suffix}</span>
    </span>
  );
}
