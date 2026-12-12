"use client";

import { useMemo } from "react";
import QrShare from "@/components/QrShare";
import SectionTitle from "@/components/SectionTitle";
import { useEditorStore } from "@/lib/store";
import { buildXmp, toXmpFileName } from "@/lib/xmp";

interface Props {
  onDownload: () => void;
  onShareNow: () => void;
  onSaveImage: (format: "png" | "jpeg" | "webp") => void;
  onCopyXmp: () => void;
  onSaveToLibrary: () => void;
  onSavePreset: () => void;
}

export default function ExportPanel({
  onDownload,
  onShareNow,
  onSaveImage,
  onCopyXmp,
  onSaveToLibrary,
  onSavePreset,
}: Props) {
  const phase = useEditorStore((s) => s.phase);
  const ingestion = useEditorStore((s) => s.ingestion);
  const stats = useEditorStore((s) => s.stats);
  const develop = useEditorStore((s) => s.develop);
  const presetName = useEditorStore((s) => s.presetName);
  const setPresetName = useEditorStore((s) => s.setPresetName);
  const exportScale = useEditorStore((s) => s.exportScale);
  const setExportScale = useEditorStore((s) => s.setExportScale);
  const curvePoints = useEditorStore((s) => s.curvePoints);
  const crop = useEditorStore((s) => s.crop);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);
  const resetEdits = useEditorStore((s) => s.resetEdits);
  const share = useEditorStore((s) => s.share);
  const currentLibraryId = useEditorStore((s) => s.currentLibraryId);

  const hasImage = phase === "ready" && Boolean(ingestion && stats);

  const xmp = useMemo(() => {
    if (!hasImage) return null;
    return buildXmp(presetName, develop, { curvePoints, crop });
  }, [hasImage, presetName, develop, curvePoints, crop]);

  if (!hasImage || !xmp) return null;

  return (
    <div className="rounded-2xl border border-edge bg-panel/60 p-5">
      <div className="flex items-center justify-between gap-2">
        <SectionTitle step="Export" title="Save & preset" />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo()}
            title="Undo"
            className="rounded-lg border border-edge px-2.5 py-1.5 text-xs font-semibold text-gray-400 transition hover:border-neon/50 hover:text-neon disabled:cursor-not-allowed disabled:opacity-40"
          >
            ↶ Undo
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo()}
            title="Redo"
            className="rounded-lg border border-edge px-2.5 py-1.5 text-xs font-semibold text-gray-400 transition hover:border-neon/50 hover:text-neon disabled:cursor-not-allowed disabled:opacity-40"
          >
            ↷ Redo
          </button>
          <button
            type="button"
            onClick={resetEdits}
            disabled={!canUndo() && !canRedo()}
            title="Reset all edits"
            className="rounded-lg border border-edge px-2.5 py-1.5 text-xs font-semibold text-gray-400 transition hover:border-red-400/50 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Reset
          </button>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <input
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-edge bg-black/40 px-2.5 py-1.5 text-sm font-medium text-white outline-none focus:border-neon/60"
          aria-label="Preset name"
        />
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <div className="flex overflow-hidden rounded-lg bg-neon text-black">
          <div className="flex items-center bg-black/5 px-2 border-r border-black/10">
            <span className="text-sm font-semibold mr-1">Save</span>
            <select
              value={exportScale}
              onChange={(e) => setExportScale(Number(e.target.value))}
              className="bg-transparent text-xs font-semibold outline-none cursor-pointer"
              title="Export Size"
            >
              <option value={0.5} className="text-black">50%</option>
              <option value={1.0} className="text-black">100%</option>
              <option value={2.0} className="text-black">200%</option>
              <option value={4.0} className="text-black">400%</option>
            </select>
          </div>
          <button type="button" onClick={() => onSaveImage("png")} className="flex-1 px-2 py-2 text-xs font-bold transition hover:bg-amber-400">PNG</button>
          <button type="button" onClick={() => onSaveImage("jpeg")} className="flex-1 border-l border-black/10 px-2 py-2 text-xs font-bold transition hover:bg-amber-400">JPG</button>
          <button type="button" onClick={() => onSaveImage("webp")} className="flex-1 border-l border-black/10 px-2 py-2 text-xs font-bold transition hover:bg-amber-400">WEBP</button>
        </div>
        <button type="button" onClick={onDownload} className="rounded-lg border border-neon/60 bg-neon/10 px-3.5 py-2 text-sm font-semibold text-neon transition hover:bg-neon/20">
          Download .xmp
        </button>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        <button type="button" onClick={onSaveToLibrary} title="Cache this image + its edit in your library" className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-xs font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon">
          {currentLibraryId ? "Update library" : "Save to library"}
        </button>
        <button type="button" onClick={onSavePreset} title="Save this look to My Presets" className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-xs font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon">
          Save preset
        </button>
        <button type="button" onClick={onCopyXmp} title="Copy the .xmp preset text to your clipboard" className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-xs font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon">
          Copy .xmp
        </button>
      </div>

      {!share && (
        <button type="button" onClick={onShareNow} className="mt-3 text-xs text-gray-500 underline decoration-dotted hover:text-neon">
          Generate QR to send to phone
        </button>
      )}

      {share && (
        <div className="mt-5 rounded-xl border border-edge bg-black/30 p-4">
          <QrShare url={share.url} expiresInSeconds={share.expiresInSeconds} />
        </div>
      )}

      <details className="mt-5 group">
        <summary className="cursor-pointer select-none text-xs uppercase tracking-wide text-gray-500 hover:text-gray-300">
          View raw XMP
        </summary>
        <pre className="scroll-slim mt-3 max-h-72 overflow-auto rounded-lg bg-black/50 p-3 font-mono text-[11px] leading-relaxed text-gray-300">
          {xmp}
        </pre>
      </details>
    </div>
  );
}
