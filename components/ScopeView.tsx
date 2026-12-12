"use client";

/**
 * Live RGB Parade — a Resolve/Photoshop-style scope that reads the GRADED
 * canvas (not the ingest-time preview) at ~8fps and renders a per-channel
 * histogram, so clipping and channel balance are visible on the current edit
 * in real time as sliders move. Nothing like this ships in Lightroom's own
 * web/mobile viewers.
 */

import { useEffect, useRef, useState } from "react";
import { computeRgbHistogram, type RgbHistogram } from "@/lib/scope";

interface Props {
  getCanvas: () => HTMLCanvasElement | null;
  /** Bump this to force an immediate re-sample (e.g. right after a render). */
  tick: unknown;
}

const POLL_MS = 120; // ~8fps — plenty for a scope, cheap enough to run continuously

function pathFor(channel: Float32Array): string {
  const w = 256;
  const h = 64;
  let d = `M0,${h}`;
  for (let i = 0; i < 256; i++) {
    d += ` L${i},${h - channel[i]! * h}`;
  }
  d += ` L${w},${h} Z`;
  return d;
}

export default function ScopeView({ getCanvas, tick }: Props) {
  const [hist, setHist] = useState<RgbHistogram | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const sample = () => {
      const canvas = getCanvas();
      if (!canvas) return;
      const next = computeRgbHistogram(canvas);
      if (next) setHist(next);
    };
    sample();
    timerRef.current = setInterval(sample, POLL_MS);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [getCanvas, tick]);

  if (!hist) {
    return (
      <div className="flex h-16 items-center justify-center text-[11px] text-gray-600">
        Waiting for preview&hellip;
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
          RGB Parade
        </span>
        <div className="flex items-center gap-2 text-[10px]">
          {hist.clippedShadows && (
            <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-blue-300">
              Shadows clipping
            </span>
          )}
          {hist.clippedHighlights && (
            <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-red-300">
              Highlights clipping
            </span>
          )}
        </div>
      </div>
      <svg
        viewBox="0 0 256 64"
        preserveAspectRatio="none"
        className="h-16 w-full rounded-md bg-black/50"
      >
        <path d={pathFor(hist.r)} fill="rgba(255,70,70,0.55)" />
        <path d={pathFor(hist.g)} fill="rgba(70,255,120,0.5)" />
        <path d={pathFor(hist.b)} fill="rgba(70,140,255,0.5)" />
      </svg>
    </div>
  );
}
