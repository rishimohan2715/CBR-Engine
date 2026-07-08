"use client";

import { useEffect, useRef } from "react";
import type { ImageStatistics } from "@/lib/types";

interface HistogramViewProps {
  stats: ImageStatistics;
}

const WIDTH = 512;
const HEIGHT = 140;

/** Canvas-rendered luminance histogram + key clipping/balance readouts (Layer B). */
export default function HistogramView({ stats }: HistogramViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    const bins = stats.luminanceHistogram;
    const maxCount = Math.max(1, ...bins);
    const barW = WIDTH / bins.length;

    // Subtle baseline grid.
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.moveTo(0, HEIGHT - 0.5);
    ctx.lineTo(WIDTH, HEIGHT - 0.5);
    ctx.stroke();

    const gradient = ctx.createLinearGradient(0, 0, WIDTH, 0);
    gradient.addColorStop(0, "#111827");
    gradient.addColorStop(0.5, "#64748b");
    gradient.addColorStop(1, "#e5e7eb");
    ctx.fillStyle = gradient;

    for (let i = 0; i < bins.length; i++) {
      const h = ((bins[i] ?? 0) / maxCount) * (HEIGHT - 6);
      ctx.fillRect(i * barW, HEIGHT - h, Math.max(1, barW - 0.3), h);
    }

    // Overlay a thin cyan line at the mean luminance.
    const meanX = (stats.meanLuminance / 255) * WIDTH;
    ctx.strokeStyle = "#f59e0b";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(meanX, 0);
    ctx.lineTo(meanX, HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);
  }, [stats]);

  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

  return (
    <div>
      <canvas
        ref={canvasRef}
        style={{ width: WIDTH, height: HEIGHT }}
        className="w-full rounded-lg bg-black/30"
      />
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
        <Readout label="Shadow clip" value={pct(stats.shadowClipping)} />
        <Readout label="Highlight clip" value={pct(stats.highlightClipping)} />
        <Readout label="Mean luma" value={`${stats.meanLuminance.toFixed(0)}/255`} />
        <Readout label="Dyn. range" value={pct(stats.dynamicRange)} />
      </div>
      <div className="mt-2 flex items-center gap-3 text-[11px] text-gray-500">
        <span>Channel balance</span>
        <Swatch label="R" value={stats.channelBalance.red} color="#f87171" />
        <Swatch label="G" value={stats.channelBalance.green} color="#4ade80" />
        <Swatch label="B" value={stats.channelBalance.blue} color="#60a5fa" />
      </div>
    </div>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-gray-500">
        {label}
      </div>
      <div className="font-mono text-sm text-gray-100">{value}</div>
    </div>
  );
}

function Swatch({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 font-mono">
      <span
        className="inline-block h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
      {label} {value.toFixed(2)}
    </span>
  );
}
