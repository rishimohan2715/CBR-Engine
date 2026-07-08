"use client";

import { useCallback, useRef } from "react";
import { DEFAULT_CROP } from "@/lib/defaults";
import type { CropState } from "@/lib/types";

// ---------------------------------------------------------------------------
// Aspect presets. `null` = free-form. Values are output width/height ratios
// in PIXEL terms (1:1 means a square result), converted to normalized crop
// units using the source image's own aspect.
// ---------------------------------------------------------------------------

export interface AspectPreset {
  label: string;
  ratio: number | null;
}

export const ASPECT_PRESETS: AspectPreset[] = [
  { label: "Free", ratio: null },
  { label: "1:1", ratio: 1 },
  { label: "4:5", ratio: 4 / 5 },
  { label: "3:2", ratio: 3 / 2 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "9:16", ratio: 9 / 16 },
];

/** Largest centered crop window matching `ratio`, in normalized units. */
export function fitAspect(ratio: number | null, imageAspect: number, angle: number): CropState {
  if (ratio === null) return { ...DEFAULT_CROP, angle };
  // normalized w/h must equal ratio/imageAspect for the pixel result to hit `ratio`.
  const normRatio = ratio / imageAspect;
  let w = 1;
  let h = 1;
  if (normRatio >= 1) h = 1 / normRatio;
  else w = normRatio;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h, angle };
}

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

type DragMode =
  | { kind: "move"; startX: number; startY: number; orig: CropState }
  | { kind: "resize"; corner: "nw" | "ne" | "sw" | "se"; orig: CropState };

interface CropOverlayProps {
  crop: CropState;
  onChange: (crop: CropState) => void;
  /** Fires on drag end — the undo-history commit point. */
  onCommit?: (crop: CropState) => void;
  /** Source image pixel aspect (width / height) for ratio-locked resizing. */
  imageAspect: number;
  /** Locked output ratio, or null for free-form. */
  aspectRatio: number | null;
}

const MIN_SIZE = 0.08;

/**
 * Draggable crop window rendered absolutely over the editor canvas (the
 * parent must be `position: relative` and match the canvas bounds). Drag the
 * body to move, corner handles to resize; the surround is dimmed via a huge
 * box-shadow on the window itself.
 */
export function CropOverlay({
  crop,
  onChange,
  onCommit,
  imageAspect,
  aspectRatio,
}: CropOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragMode | null>(null);

  const toNorm = useCallback((e: React.PointerEvent): { x: number; y: number } => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  }, []);

  const startMove = useCallback(
    (e: React.PointerEvent) => {
      e.stopPropagation();
      (e.target as Element).setPointerCapture(e.pointerId);
      const p = toNorm(e);
      drag.current = { kind: "move", startX: p.x - crop.x, startY: p.y - crop.y, orig: crop };
    },
    [crop, toNorm]
  );

  const startResize = useCallback(
    (corner: "nw" | "ne" | "sw" | "se") => (e: React.PointerEvent) => {
      e.stopPropagation();
      (e.target as Element).setPointerCapture(e.pointerId);
      drag.current = { kind: "resize", corner, orig: crop };
    },
    [crop]
  );

  const handleMove = useCallback(
    (e: React.PointerEvent) => {
      const mode = drag.current;
      if (!mode) return;
      const p = toNorm(e);

      if (mode.kind === "move") {
        const x = Math.min(1 - crop.w, Math.max(0, p.x - mode.startX));
        const y = Math.min(1 - crop.h, Math.max(0, p.y - mode.startY));
        onChange({ ...crop, x, y });
        return;
      }

      // Resize: the corner opposite the grabbed one stays anchored.
      const { orig, corner } = mode;
      const anchorX = corner === "nw" || corner === "sw" ? orig.x + orig.w : orig.x;
      const anchorY = corner === "nw" || corner === "ne" ? orig.y + orig.h : orig.y;

      let w = Math.max(MIN_SIZE, Math.abs(p.x - anchorX));
      let h = Math.max(MIN_SIZE, Math.abs(p.y - anchorY));
      if (aspectRatio !== null) {
        // Lock: normalized w/h = ratio/imageAspect. Derive h from w, then
        // re-derive w if h overflows its available room.
        const normRatio = aspectRatio / imageAspect;
        h = w / normRatio;
        const maxH = corner === "nw" || corner === "ne" ? anchorY : 1 - anchorY;
        if (h > maxH) {
          h = maxH;
          w = h * normRatio;
        }
      }
      const maxW = corner === "nw" || corner === "sw" ? anchorX : 1 - anchorX;
      if (w > maxW) {
        w = maxW;
        if (aspectRatio !== null) h = w / (aspectRatio / imageAspect);
      }

      const x = corner === "nw" || corner === "sw" ? anchorX - w : anchorX;
      const y = corner === "nw" || corner === "ne" ? anchorY - h : anchorY;
      onChange({ ...crop, x, y, w, h });
    },
    [crop, onChange, toNorm, aspectRatio, imageAspect]
  );

  const endDrag = useCallback(() => {
    if (drag.current) onCommit?.(crop);
    drag.current = null;
  }, [onCommit, crop]);

  const handleClass =
    "absolute h-3.5 w-3.5 rounded-full border-2 border-white bg-neon shadow-[0_0_6px_rgba(0,0,0,0.8)]";

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 touch-none select-none"
      onPointerMove={handleMove}
      onPointerUp={endDrag}
    >
      <div
        className="absolute cursor-move border border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]"
        style={{
          left: `${crop.x * 100}%`,
          top: `${crop.y * 100}%`,
          width: `${crop.w * 100}%`,
          height: `${crop.h * 100}%`,
        }}
        onPointerDown={startMove}
      >
        {/* Rule-of-thirds guides */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/3 top-0 h-full w-px bg-white/25" />
          <div className="absolute left-2/3 top-0 h-full w-px bg-white/25" />
          <div className="absolute left-0 top-1/3 h-px w-full bg-white/25" />
          <div className="absolute left-0 top-2/3 h-px w-full bg-white/25" />
        </div>
        <div
          className={`${handleClass} -left-1.5 -top-1.5 cursor-nwse-resize`}
          onPointerDown={startResize("nw")}
        />
        <div
          className={`${handleClass} -right-1.5 -top-1.5 cursor-nesw-resize`}
          onPointerDown={startResize("ne")}
        />
        <div
          className={`${handleClass} -bottom-1.5 -left-1.5 cursor-nesw-resize`}
          onPointerDown={startResize("sw")}
        />
        <div
          className={`${handleClass} -bottom-1.5 -right-1.5 cursor-nwse-resize`}
          onPointerDown={startResize("se")}
        />
      </div>
    </div>
  );
}
