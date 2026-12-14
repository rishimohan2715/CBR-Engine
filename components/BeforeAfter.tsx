"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";

const SIZES = "(min-width: 1024px) 22rem, 100vw";
const STEP = 5;
const clamp = (v: number) => Math.min(100, Math.max(0, v));

export default function BeforeAfter() {
  const frame = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const pos = useRef(50);
  const dragging = useRef(false);

  const paint = useCallback((pct: number) => {
    pos.current = pct;
    const inv = 100 - pct;
    if (before.current) before.current.style.clipPath = `inset(0 ${inv}% 0 0)`;
    if (line.current) line.current.style.left = `${pct}%`;
    const el = frame.current;
    if (el) {
      el.setAttribute("aria-valuenow", String(Math.round(pct)));
      el.setAttribute("aria-valuetext", `${Math.round(pct)}% original`);
    }
  }, []);

  useEffect(() => paint(50), [paint]);

  const pctFromX = (clientX: number) => {
    const el = frame.current;
    if (!el) return 50;
    const rect = el.getBoundingClientRect();
    return clamp(((clientX - rect.left) / rect.width) * 100);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    paint(pctFromX(e.clientX));
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    paint(pctFromX(e.clientX));
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") paint(clamp(pos.current - STEP));
    else if (e.key === "ArrowRight") paint(clamp(pos.current + STEP));
    else if (e.key === "Home") paint(0);
    else if (e.key === "End") paint(100);
    else return;
    e.preventDefault();
  };

  return (
    <figure className="min-w-0">
      <div
        ref={frame}
        role="slider"
        tabIndex={0}
        aria-label="Drag the divider to compare original and graded photos"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={50}
        aria-valuetext="50% original"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className="group relative aspect-[3/4] w-full touch-none select-none overflow-hidden rounded-lg border border-edge cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
      >
        <Image
          src="/hero-after.jpg"
          alt=""
          fill
          priority
          sizes={SIZES}
          draggable={false}
          className="pointer-events-none object-cover"
        />
        <div ref={before} className="absolute inset-0" style={{ clipPath: "inset(0 50% 0 0)" }}>
          <Image
            src="/hero-before.jpg"
            alt=""
            fill
            priority
            sizes={SIZES}
            draggable={false}
            className="pointer-events-none object-cover"
          />
        </div>
        <div
          ref={line}
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-white/80"
          style={{ left: "50%" }}
        >
          <span className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/90 bg-ink/80 backdrop-blur-sm shadow-lg">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-white/90">
              <path d="M4 8L1 5.5V10.5L4 8Z" fill="currentColor" />
              <path d="M12 8L15 5.5V10.5L12 8Z" fill="currentColor" />
              <rect x="7" y="2" width="2" height="12" rx="1" fill="currentColor" opacity="0.5" />
            </svg>
          </span>
        </div>
      </div>
      <figcaption className="mt-3 flex items-center justify-between gap-4 text-xs text-gray-400">
        <span>Original</span>
        <span>Graded</span>
      </figcaption>
    </figure>
  );
}
