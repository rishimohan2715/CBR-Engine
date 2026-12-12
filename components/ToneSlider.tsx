"use client";

interface ToneSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Fires on every drag tick — wire this to the imperative GL render call. */
  onChange: (value: number) => void;
  /** Fires once on release/blur — wire this to the committed React state. */
  onCommit: (value: number) => void;
  disabled?: boolean;
}

/**
 * A native range input (free accessibility/keyboard/touch support) styled to
 * match the app's neon-dot look. `onChange` drives the live WebGL preview
 * imperatively; `onCommit` is when the value should land in React state
 * (XMP export, other readouts) — see EditorCanvas.tsx for why these are split.
 */
export default function ToneSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  onCommit,
  disabled,
}: ToneSliderProps) {
  const fraction = (value - min) / (max - min);
  const display = step < 1 ? value.toFixed(2) : String(Math.round(value));

  return (
    <div className="grid min-w-0 grid-cols-[76px_minmax(0,1fr)_42px] items-center gap-1.5 sm:grid-cols-[130px_minmax(0,1fr)_56px] sm:gap-3">
      <span className="text-xs leading-tight text-gray-400">{label}</span>
      <div className="relative flex items-center">
        <span
          className="pointer-events-none absolute h-1.5 w-full rounded-full bg-white/10"
          aria-hidden
        />
        <span
          className="pointer-events-none absolute h-1.5 rounded-full bg-neon/40"
          style={{ width: `${(fraction * 100).toFixed(1)}%` }}
          aria-hidden
        />
        <input
          type="range"
          className="tone-slider-input relative z-10 w-full appearance-none bg-transparent"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerUp={(e) => onCommit(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => onCommit(Number((e.target as HTMLInputElement).value))}
          aria-label={label}
        />
      </div>
      <span className="text-right font-mono text-sm text-gray-100">{display}</span>
    </div>
  );
}
