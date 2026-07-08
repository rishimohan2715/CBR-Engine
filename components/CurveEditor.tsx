"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { buildCurveLut, normalizePoints } from "@/lib/curve";
import { DEFAULT_CURVE_POINTS } from "@/lib/defaults";
import type { CurvePoint } from "@/lib/types";

interface CurveEditorProps {
  points: CurvePoint[];
  /** Fires continuously while shaping — drives the live preview. */
  onChange: (points: CurvePoint[]) => void;
  /** Fires when a gesture completes — the undo-history commit point. */
  onCommit?: (points: CurvePoint[]) => void;
  /** Optional 256-bin luminance histogram drawn behind the curve. */
  histogram?: number[];
  disabled?: boolean;
}

const W = 256;
const H = 256;
/** Grab radius (in curve units) for picking an existing point. */
const PICK_RADIUS = 14;
const MAX_POINTS = 12;

/**
 * Lightroom-style point tone curve. X = input level, Y = output level (both
 * 0..255, origin bottom-left). Drag a point to move it, click empty space to
 * add one, double-click a point to remove it. The rendered path is sampled
 * from the same monotone-cubic LUT the WebGL shader applies, so the graph is
 * exactly what the preview does.
 */
export default function CurveEditor({
  points,
  onChange,
  onCommit,
  histogram,
  disabled,
}: CurveEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const sorted = useMemo(() => normalizePoints(points), [points]);

  const curvePath = useMemo(() => {
    const lut = buildCurveLut(sorted);
    let d = `M 0 ${H - lut[0]!}`;
    for (let x = 4; x < 256; x += 4) d += ` L ${x} ${H - lut[x]!}`;
    d += ` L 255 ${H - lut[255]!}`;
    return d;
  }, [sorted]);

  const histogramPath = useMemo(() => {
    if (!histogram || histogram.length !== 256) return null;
    const max = Math.max(1, ...histogram);
    let d = `M 0 ${H}`;
    for (let x = 0; x < 256; x += 2) {
      const v = (histogram[x] ?? 0) / max;
      d += ` L ${x} ${H - v * H * 0.85}`;
    }
    d += ` L 255 ${H} Z`;
    return d;
  }, [histogram]);

  /** Convert a pointer event to curve-space coordinates (y flipped). */
  const toCurveSpace = useCallback((e: React.PointerEvent): CurvePoint => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 255;
    const y = 255 - ((e.clientY - rect.top) / rect.height) * 255;
    return {
      x: Math.min(255, Math.max(0, x)),
      y: Math.min(255, Math.max(0, y)),
    };
  }, []);

  const nearestIndex = useCallback(
    (p: CurvePoint): number | null => {
      let best: number | null = null;
      let bestDist = PICK_RADIUS;
      sorted.forEach((pt, i) => {
        const d = Math.hypot(pt.x - p.x, pt.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      return best;
    },
    [sorted]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (disabled) return;
      const p = toCurveSpace(e);
      const hit = nearestIndex(p);
      (e.target as Element).setPointerCapture(e.pointerId);
      if (hit !== null) {
        setDragIndex(hit);
        return;
      }
      if (sorted.length >= MAX_POINTS) return;
      const next = normalizePoints([...sorted, p]);
      onChange(next);
      setDragIndex(next.findIndex((pt) => Math.abs(pt.x - p.x) < 1));
    },
    [disabled, toCurveSpace, nearestIndex, sorted, onChange]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (dragIndex === null || disabled) return;
      const p = toCurveSpace(e);
      const next = sorted.map((pt, i) => {
        if (i !== dragIndex) return pt;
        // Endpoints stay pinned to their x extremes; interior points can't
        // cross their neighbours (keeps the curve a function of x).
        const isFirst = i === 0;
        const isLast = i === sorted.length - 1;
        const minX = isFirst ? 0 : sorted[i - 1]!.x + 2;
        const maxX = isLast ? 255 : sorted[i + 1]!.x - 2;
        return {
          x: isFirst ? 0 : isLast ? 255 : Math.min(maxX, Math.max(minX, p.x)),
          y: p.y,
        };
      });
      onChange(next);
    },
    [dragIndex, disabled, toCurveSpace, sorted, onChange]
  );

  const handlePointerUp = useCallback(() => {
    if (dragIndex !== null) onCommit?.(sorted);
    setDragIndex(null);
  }, [dragIndex, onCommit, sorted]);

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if (disabled) return;
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const p = {
        x: ((e.clientX - rect.left) / rect.width) * 255,
        y: 255 - ((e.clientY - rect.top) / rect.height) * 255,
      };
      const hit = nearestIndex(p);
      // Endpoints are not removable.
      if (hit === null || hit === 0 || hit === sorted.length - 1) return;
      const next = sorted.filter((_, i) => i !== hit);
      onChange(next);
      onCommit?.(next);
    },
    [disabled, nearestIndex, sorted, onChange, onCommit]
  );

  return (
    <div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className={[
          "aspect-square w-full touch-none rounded-lg border border-edge bg-black/40",
          disabled ? "opacity-50" : "cursor-crosshair",
        ].join(" ")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        {/* Quarter-tone grid */}
        {[64, 128, 192].map((g) => (
          <g key={g} stroke="rgba(255,255,255,0.06)" strokeWidth="1">
            <line x1={g} y1={0} x2={g} y2={H} />
            <line x1={0} y1={g} x2={W} y2={g} />
          </g>
        ))}
        {/* Identity diagonal reference */}
        <line x1={0} y1={H} x2={W} y2={0} stroke="rgba(255,255,255,0.1)" strokeDasharray="4 4" />
        {histogramPath && <path d={histogramPath} fill="rgba(148,163,184,0.15)" />}
        <path d={curvePath} fill="none" stroke="#f59e0b" strokeWidth="2" />
        {sorted.map((pt, i) => (
          <circle
            key={`${i}-${pt.x}`}
            cx={pt.x}
            cy={H - pt.y}
            r={dragIndex === i ? 7 : 5}
            fill="#0a0a0f"
            stroke="#f59e0b"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div className="mt-2 flex items-center justify-between">
        <p className="text-[11px] text-gray-600">
          Click to add · drag to shape · double-click to remove
        </p>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onChange(DEFAULT_CURVE_POINTS);
            onCommit?.(DEFAULT_CURVE_POINTS);
          }}
          className="text-[11px] text-gray-500 underline decoration-dotted hover:text-neon disabled:opacity-40"
        >
          Reset curve
        </button>
      </div>
    </div>
  );
}
