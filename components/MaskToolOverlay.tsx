"use client";

/**
 * Direct-manipulation overlay for the manual mask tools, rendered absolutely
 * over the editor canvas (the parent must be `position: relative` and match the
 * canvas bounds — same contract as CropOverlay).
 *
 * Modelled on Lightroom's mask tools:
 *   Radial    — drag to place; body to move, side handles to resize each axis,
 *               a rotation handle to tilt. Shift constrains to a circle while
 *               creating, and snaps rotation to 15°.
 *   Graduated — drag to place. Shown as three parallel lines (full effect,
 *               midpoint, zero effect) so the falloff is legible at a glance,
 *               with a centre pin to move the whole thing and end handles that
 *               rotate and set the spread. Shift snaps the angle.
 *   Brush     — paint directly, with a live cursor ring showing the exact size.
 *               Hold Alt to erase.
 *
 * Every angle is computed in SCREEN space (x scaled by the image aspect), to
 * match the rasterizer — otherwise a tilt would mean two different things to
 * the handle and to the mask.
 */

import { useCallback, useRef, useState } from "react";
import type {
  BrushShape,
  LinearShape,
  MaskShape,
  MaskToolKind,
  RadialShape,
} from "@/lib/masking/tools";
import { paintBrushStroke } from "@/lib/masking/tools";

interface MaskToolOverlayProps {
  tool: MaskToolKind;
  shape: MaskShape | null;
  onShapeChange(next: MaskShape): void;
  onGestureEnd?(): void;
  /** Source image aspect (w/h) — needed so angles match the rasterizer. */
  imageAspect: number;
  brushRadius: number;
  brushHardness: number;
  brushErase: boolean;
}

type Drag =
  | { kind: "radial-create"; cx: number; cy: number }
  | { kind: "radial-move"; dx: number; dy: number }
  | { kind: "radial-rx" }
  | { kind: "radial-ry" }
  | { kind: "radial-rotate" }
  | { kind: "linear-create" }
  | { kind: "linear-move"; dx1: number; dy1: number; dx2: number; dy2: number }
  | { kind: "linear-p1" }
  | { kind: "linear-p2" }
  | { kind: "brush"; lastX: number; lastY: number; erase: boolean };

const HANDLE =
  "absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-neon shadow-[0_0_6px_rgba(0,0,0,0.8)]";

/** Snap to the nearest `step` degrees — used while Shift is held. */
function snapAngle(deg: number, step = 15): number {
  return Math.round(deg / step) * step;
}

export default function MaskToolOverlay({
  tool,
  shape,
  onShapeChange,
  onGestureEnd,
  imageAspect,
  brushRadius,
  brushHardness,
  brushErase,
}: MaskToolOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const toNorm = useCallback((e: React.PointerEvent) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  }, []);

  const radial = shape && shape.kind === "radial" ? (shape as RadialShape) : null;
  const linear = shape && shape.kind === "linear" ? (shape as LinearShape) : null;
  const brush = shape && shape.kind === "brush" ? (shape as BrushShape) : null;

  const onBackdropDown = useCallback(
    (e: React.PointerEvent) => {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      const p = toNorm(e);

      if (tool === "radial") {
        drag.current = { kind: "radial-create", cx: p.x, cy: p.y };
        onShapeChange({
          kind: "radial",
          cx: p.x,
          cy: p.y,
          rx: 0.01,
          ry: 0.01,
          angle: radial?.angle ?? 0,
          feather: radial?.feather ?? 0.5,
          invert: radial?.invert ?? false,
        });
        return;
      }

      if (tool === "linear") {
        drag.current = { kind: "linear-create" };
        onShapeChange({
          kind: "linear",
          x1: p.x,
          y1: p.y,
          x2: p.x,
          y2: p.y + 0.001,
          invert: linear?.invert ?? false,
        });
        return;
      }

      if (tool === "brush" && brush) {
        const erase = brushErase || e.altKey;
        drag.current = { kind: "brush", lastX: p.x, lastY: p.y, erase };
        paintBrushStroke(brush, p.x, p.y, p.x, p.y, brushRadius, brushHardness, erase);
        onShapeChange({ ...brush });
      }
    },
    [tool, toNorm, onShapeChange, radial, linear, brush, brushRadius, brushHardness, brushErase]
  );

  const onMove = useCallback(
    (e: React.PointerEvent) => {
      const p = toNorm(e);
      if (tool === "brush") setCursor(p);

      const d = drag.current;
      if (!d) return;

      switch (d.kind) {
        case "radial-create": {
          let rx = Math.max(0.01, Math.abs(p.x - d.cx));
          let ry = Math.max(0.01, Math.abs(p.y - d.cy));
          if (e.shiftKey) {
            // Constrain to a circle ON SCREEN, which means equal pixel radii.
            const r = Math.max(rx * imageAspect, ry);
            rx = r / imageAspect;
            ry = r;
          }
          if (radial) onShapeChange({ ...radial, cx: d.cx, cy: d.cy, rx, ry });
          break;
        }
        case "radial-move":
          if (radial) onShapeChange({ ...radial, cx: p.x - d.dx, cy: p.y - d.dy });
          break;
        case "radial-rx":
        case "radial-ry": {
          if (!radial) break;
          // Project the pointer onto the ellipse's OWN axes, so resizing still
          // feels right once it's been tilted.
          const rad = (radial.angle * Math.PI) / 180;
          const px = (p.x - radial.cx) * imageAspect;
          const py = p.y - radial.cy;
          const lx = px * Math.cos(rad) + py * Math.sin(rad);
          const ly = -px * Math.sin(rad) + py * Math.cos(rad);
          if (d.kind === "radial-rx") {
            onShapeChange({ ...radial, rx: Math.max(0.01, Math.abs(lx) / imageAspect) });
          } else {
            onShapeChange({ ...radial, ry: Math.max(0.01, Math.abs(ly)) });
          }
          break;
        }
        case "radial-rotate": {
          if (!radial) break;
          const px = (p.x - radial.cx) * imageAspect;
          const py = p.y - radial.cy;
          // Handle sits at the top, so straight up must read as 0°.
          let deg = (Math.atan2(py, px) * 180) / Math.PI + 90;
          if (e.shiftKey) deg = snapAngle(deg);
          onShapeChange({ ...radial, angle: deg });
          break;
        }
        case "linear-create":
        case "linear-p2": {
          if (!linear) break;
          let { x: nx, y: ny } = p;
          if (e.shiftKey) {
            const px = (nx - linear.x1) * imageAspect;
            const py = ny - linear.y1;
            const len = Math.sqrt(px * px + py * py);
            const deg = snapAngle((Math.atan2(py, px) * 180) / Math.PI);
            const rad = (deg * Math.PI) / 180;
            nx = linear.x1 + (Math.cos(rad) * len) / imageAspect;
            ny = linear.y1 + Math.sin(rad) * len;
          }
          onShapeChange({ ...linear, x2: nx, y2: ny });
          break;
        }
        case "linear-p1":
          if (linear) onShapeChange({ ...linear, x1: p.x, y1: p.y });
          break;
        case "linear-move":
          if (linear)
            onShapeChange({
              ...linear,
              x1: p.x - d.dx1,
              y1: p.y - d.dy1,
              x2: p.x - d.dx2,
              y2: p.y - d.dy2,
            });
          break;
        case "brush": {
          if (!brush) break;
          paintBrushStroke(brush, d.lastX, d.lastY, p.x, p.y, brushRadius, brushHardness, d.erase);
          d.lastX = p.x;
          d.lastY = p.y;
          onShapeChange({ ...brush });
          break;
        }
      }
    },
    [tool, toNorm, onShapeChange, radial, linear, brush, brushRadius, brushHardness, imageAspect]
  );

  const onUp = useCallback(() => {
    if (drag.current) onGestureEnd?.();
    drag.current = null;
  }, [onGestureEnd]);

  const startHandle = (kind: Drag) => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = kind;
  };

  // --- Graduated geometry: three parallel lines perpendicular to the axis ---
  let gradLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  let gradMid = { x: 0, y: 0 };
  if (linear) {
    const vx = linear.x2 - linear.x1;
    const vy = linear.y2 - linear.y1;
    // Perpendicular, extended well past the frame so the lines span it fully.
    const px = -vy;
    const py = vx;
    const len = Math.sqrt(px * px + py * py) || 1;
    const ex = (px / len) * 3;
    const ey = (py / len) * 3;
    gradLines = [0, 0.5, 1].map((t) => {
      const cxp = linear.x1 + vx * t;
      const cyp = linear.y1 + vy * t;
      return { x1: cxp - ex, y1: cyp - ey, x2: cxp + ex, y2: cyp + ey };
    });
    gradMid = { x: linear.x1 + vx * 0.5, y: linear.y1 + vy * 0.5 };
  }

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 cursor-crosshair touch-none select-none"
      onPointerDown={onBackdropDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => setCursor(null)}
    >
      {/* --- Radial --- */}
      {tool === "radial" && radial && (
        <div
          className="absolute"
          style={{
            left: `${(radial.cx - radial.rx) * 100}%`,
            top: `${(radial.cy - radial.ry) * 100}%`,
            width: `${radial.rx * 200}%`,
            height: `${radial.ry * 200}%`,
            transform: `rotate(${radial.angle}deg)`,
            transformOrigin: "center",
          }}
        >
          <div
            className="absolute inset-0 cursor-move rounded-full border border-white/85 shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              const p = toNorm(e);
              drag.current = { kind: "radial-move", dx: p.x - radial.cx, dy: p.y - radial.cy };
            }}
          />
          {/* Centre pin */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90" />
          <div
            className={`${HANDLE} left-full top-1/2 cursor-ew-resize`}
            onPointerDown={startHandle({ kind: "radial-rx" })}
          />
          <div
            className={`${HANDLE} left-1/2 top-full cursor-ns-resize`}
            onPointerDown={startHandle({ kind: "radial-ry" })}
          />
          {/* Rotation handle, on a stalk above the ellipse */}
          <div className="pointer-events-none absolute left-1/2 top-0 h-5 w-px -translate-x-1/2 -translate-y-full bg-white/70" />
          <div
            className="absolute left-1/2 top-0 h-3.5 w-3.5 -translate-x-1/2 cursor-grab rounded-full border-2 border-neon bg-white shadow-[0_0_6px_rgba(0,0,0,0.8)]"
            style={{ transform: "translate(-50%, calc(-100% - 20px))" }}
            onPointerDown={startHandle({ kind: "radial-rotate" })}
            title="Drag to tilt (hold Shift to snap to 15°)"
          />
        </div>
      )}

      {/* --- Graduated: Lightroom's three-line presentation --- */}
      {tool === "linear" && linear && (
        <>
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
          >
            {gradLines.map((l, i) => (
              <line
                key={i}
                x1={l.x1}
                y1={l.y1}
                x2={l.x2}
                y2={l.y2}
                stroke="white"
                strokeOpacity={i === 1 ? 0.95 : 0.6}
                strokeWidth={1}
                strokeDasharray={i === 1 ? undefined : "4 3"}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <line
              x1={linear.x1}
              y1={linear.y1}
              x2={linear.x2}
              y2={linear.y2}
              stroke="white"
              strokeOpacity={0.45}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {/* Centre pin moves the whole gradient */}
          <div
            className={`${HANDLE} cursor-move !bg-white`}
            style={{ left: `${gradMid.x * 100}%`, top: `${gradMid.y * 100}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              const p = toNorm(e);
              drag.current = {
                kind: "linear-move",
                dx1: p.x - linear.x1,
                dy1: p.y - linear.y1,
                dx2: p.x - linear.x2,
                dy2: p.y - linear.y2,
              };
            }}
            title="Drag to move the gradient"
          />
          <div
            className={`${HANDLE} cursor-grab`}
            style={{ left: `${linear.x1 * 100}%`, top: `${linear.y1 * 100}%` }}
            onPointerDown={startHandle({ kind: "linear-p1" })}
            title="Full-effect edge"
          />
          <div
            className={`${HANDLE} cursor-grab !bg-black`}
            style={{ left: `${linear.x2 * 100}%`, top: `${linear.y2 * 100}%` }}
            onPointerDown={startHandle({ kind: "linear-p2" })}
            title="Zero-effect edge (hold Shift to snap the angle)"
          />
        </>
      )}

      {/* --- Brush cursor: shows the exact size you're about to paint --- */}
      {tool === "brush" && cursor && (
        <div
          className={`pointer-events-none absolute rounded-full border ${
            brushErase ? "border-red-400/90" : "border-white/90"
          }`}
          style={{
            left: `${(cursor.x - brushRadius / imageAspect) * 100}%`,
            top: `${(cursor.y - brushRadius) * 100}%`,
            width: `${(brushRadius / imageAspect) * 200}%`,
            height: `${brushRadius * 200}%`,
          }}
        />
      )}

      {!shape && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <span className="rounded-full bg-black/70 px-3 py-1.5 text-[11px] text-white/90">
            {tool === "radial"
              ? "Drag to place a radial mask · Shift for a circle"
              : "Drag across the photo to place a graduated mask · Shift to snap"}
          </span>
        </div>
      )}
    </div>
  );
}
