"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
export function fitAspect(
  ratio: number | null,
  imageAspect: number,
  angle: number,
  rotation: number = 0
): CropState {
  if (ratio === null) return { ...DEFAULT_CROP, angle };
  // Crop coordinates are in source-image space. A quarter turn swaps output
  // dimensions, so the source-space crop ratio is the reciprocal of the
  // desired output ratio after accounting for the image's display aspect.
  const quarterTurn = Math.abs(Math.round(rotation / 90)) % 2 === 1;
  const normRatio = quarterTurn
    ? 1 / (imageAspect * ratio)
    : ratio / imageAspect;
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
  | { kind: "move"; startX: number; startY: number; orig: CropRect }
  | { kind: "resize"; corner: "nw" | "ne" | "sw" | "se"; orig: CropRect };

type CropRect = Pick<CropState, "x" | "y" | "w" | "h">;

function cropToDisplay(crop: CropRect, rotation: number): CropRect {
  const turn = ((Math.round(rotation / 90) % 4) + 4) % 4;
  if (turn === 1) return { x: crop.y, y: 1 - crop.x - crop.w, w: crop.h, h: crop.w };
  if (turn === 2) return { x: 1 - crop.x - crop.w, y: 1 - crop.y - crop.h, w: crop.w, h: crop.h };
  if (turn === 3) return { x: 1 - crop.y - crop.h, y: crop.x, w: crop.h, h: crop.w };
  return crop;
}

function displayToCrop(rect: CropRect, rotation: number): CropRect {
  const turn = ((Math.round(rotation / 90) % 4) + 4) % 4;
  if (turn === 1) return { x: 1 - rect.y - rect.h, y: rect.x, w: rect.h, h: rect.w };
  if (turn === 2) return { x: 1 - rect.x - rect.w, y: 1 - rect.y - rect.h, w: rect.w, h: rect.h };
  if (turn === 3) return { x: rect.y, y: 1 - rect.x - rect.w, w: rect.h, h: rect.w };
  return rect;
}

interface CropOverlayProps {
  crop: CropState;
  onChange: (crop: CropState) => void;
  /** Fires on drag end — the undo-history commit point. */
  onCommit?: (crop: CropState) => void;
  /** Source image pixel aspect (width / height) for ratio-locked resizing. */
  imageAspect: number;
  /** Locked output ratio, or null for free-form. */
  aspectRatio: number | null;
  rotation?: number;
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
  rotation = 0,
}: CropOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragMode | null>(null);
  const [imageFrame, setImageFrame] = useState({ left: 0, top: 0, width: 0, height: 0 });

  useEffect(() => {
    const stage = containerRef.current;
    const image = stage?.parentElement?.querySelector<HTMLCanvasElement>(".editor-photo-canvas");
    if (!stage || !image) return;

    const measure = () => {
      const stageRect = stage.getBoundingClientRect();
      const imageRect = image.getBoundingClientRect();
      setImageFrame({
        left: imageRect.left - stageRect.left,
        top: imageRect.top - stageRect.top,
        width: imageRect.width,
        height: imageRect.height,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    observer.observe(image);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const toNorm = useCallback((e: React.PointerEvent): { x: number; y: number } => {
    const stage = containerRef.current;
    const image = stage?.parentElement?.querySelector<HTMLCanvasElement>(".editor-photo-canvas");
    if (!stage || !image) return { x: 0, y: 0 };
    const rect = image.getBoundingClientRect();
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
      const displayed = cropToDisplay(crop, rotation);
      drag.current = { kind: "move", startX: p.x - displayed.x, startY: p.y - displayed.y, orig: displayed };
    },
    [crop, rotation, toNorm]
  );

  const startResize = useCallback(
    (corner: "nw" | "ne" | "sw" | "se") => (e: React.PointerEvent) => {
      e.stopPropagation();
      (e.target as Element).setPointerCapture(e.pointerId);
      drag.current = { kind: "resize", corner, orig: cropToDisplay(crop, rotation) };
    },
    [crop, rotation]
  );

  const handleMove = useCallback(
    (e: React.PointerEvent) => {
      const mode = drag.current;
      if (!mode) return;
      const p = toNorm(e);
      const displayed = cropToDisplay(crop, rotation);

      if (mode.kind === "move") {
        const x = Math.min(1 - displayed.w, Math.max(0, p.x - mode.startX));
        const y = Math.min(1 - displayed.h, Math.max(0, p.y - mode.startY));
        onChange({ ...crop, ...displayToCrop({ ...displayed, x, y }, rotation) });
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
      onChange({ ...crop, ...displayToCrop({ x, y, w, h }, rotation) });
    },
    [crop, rotation, onChange, toNorm, aspectRatio, imageAspect]
  );

  const endDrag = useCallback(() => {
    if (drag.current) onCommit?.(crop);
    drag.current = null;
  }, [onCommit, crop]);

  const handleClass =
    "absolute h-3.5 w-3.5 rounded-full border-2 border-white bg-neon shadow-[0_0_6px_rgba(0,0,0,0.8)]";
  const displayed = cropToDisplay(crop, rotation);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 touch-none select-none"
      onPointerMove={handleMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div
        className="absolute touch-none cursor-move border border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]"
        style={{
          left: imageFrame.width ? imageFrame.left + displayed.x * imageFrame.width : `${displayed.x * 100}%`,
          top: imageFrame.height ? imageFrame.top + displayed.y * imageFrame.height : `${displayed.y * 100}%`,
          width: imageFrame.width ? displayed.w * imageFrame.width : `${displayed.w * 100}%`,
          height: imageFrame.height ? displayed.h * imageFrame.height : `${displayed.h * 100}%`,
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
