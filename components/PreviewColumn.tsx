"use client";

import { useCallback, useMemo, type RefObject } from "react";
import UploadZone from "@/components/UploadZone";
import MetadataPanel from "@/components/MetadataPanel";
import HistogramView from "@/components/HistogramView";
import ScopeView from "@/components/ScopeView";
import EditorCanvas, { type EditorCanvasHandle } from "@/components/EditorCanvas";
import { CropOverlay } from "@/components/CropTool";
import { DEFAULT_CROP } from "@/lib/defaults";
import { useEditorStore } from "@/lib/store";
import SectionTitle from "@/components/SectionTitle";

interface Props {
  editorRef: RefObject<EditorCanvasHandle | null>;
  onFile: (file: File) => void;
}

export default function PreviewColumn({ editorRef, onFile }: Props) {
  const phase = useEditorStore((s) => s.phase);
  const ingestion = useEditorStore((s) => s.ingestion);
  const stats = useEditorStore((s) => s.stats);
  const develop = useEditorStore((s) => s.develop);
  const curvePoints = useEditorStore((s) => s.curvePoints);
  const crop = useEditorStore((s) => s.crop);
  const setCrop = useEditorStore((s) => s.setCrop);
  const gradient = useEditorStore((s) => s.gradient);
  const effects = useEditorStore((s) => s.effects);
  const activeTab = useEditorStore((s) => s.activeTab);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const pushHistory = useEditorStore((s) => s.pushHistory);
  const snapshot = useEditorStore((s) => s.snapshot);

  const cropMode = activeTab === "crop";

  const commitCrop = (next: typeof crop) => {
    setCrop(next);
    pushHistory(snapshot({ crop: next }));
  };

  const getCanvas = useCallback(() => editorRef.current?.getCanvas() ?? null, [editorRef]);

  const fileMeta = useMemo(() => {
    if (!ingestion) return null;
    const kb = ingestion.fileSizeBytes / 1024;
    const size = kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(0)} KB`;
    return `${ingestion.fileName} · ${size}${
      ingestion.preview.fromEmbeddedThumbnail ? " · embedded preview" : ""
    }`;
  }, [ingestion]);

  return (
    <section className="space-y-6 lg:sticky lg:top-6 lg:self-start">
      <div className="rounded-2xl border border-edge bg-panel/60 p-5">
        {!ingestion ? (
          <>
            <SectionTitle step="A" title="Ingest" />
            <div className="mt-4">
              <UploadZone onFile={onFile} disabled={phase === "ingesting"} />
            </div>
            {phase === "ingesting" && (
              <p className="mt-3 animate-pulse text-xs text-neon">
                Extracting preview &amp; computing histogram&hellip;
              </p>
            )}
          </>
        ) : (
          <details className="group">
            <summary className="flex cursor-pointer select-none items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-6 min-w-6 items-center justify-center rounded-md border border-edge bg-black/40 px-1.5 font-mono text-[11px] text-neon">
                  A
                </span>
                <span className="truncate font-mono text-xs text-gray-500">{fileMeta}</span>
              </span>
              <span className="shrink-0 text-[11px] text-gray-500 group-open:text-neon">
                Replace
              </span>
            </summary>
            <div className="mt-4">
              <UploadZone onFile={onFile} disabled={phase === "ingesting"} />
            </div>
          </details>
        )}
      </div>

      {ingestion && (
        <div className="rounded-2xl border border-edge bg-panel/60 p-5">
          <SectionTitle
            step="Live"
            title={cropMode ? "Editor preview — cropping" : "Editor preview"}
          />
          <div className="mt-4 space-y-4">
            <div className="relative">
              <EditorCanvas
                ref={editorRef}
                preview={ingestion.preview}
                settings={develop}
                curvePoints={curvePoints}
                gradient={gradient}
                effects={effects}
                crop={cropMode ? { ...DEFAULT_CROP, angle: crop.angle } : crop}
                disableBeforeGesture={cropMode}
                boundHeight={!cropMode}
              />
              {cropMode && (
                <CropOverlay
                  crop={crop}
                  onChange={setCrop}
                  onCommit={commitCrop}
                  imageAspect={ingestion.preview.width / ingestion.preview.height}
                  aspectRatio={aspectRatio}
                />
              )}
            </div>
            {!cropMode && (
              <p className="text-center text-[11px] text-gray-600">
                Press and hold the image to see the original.
              </p>
            )}
            <ScopeView getCanvas={getCanvas} tick={develop} />
            <MetadataPanel metadata={ingestion.metadata} />
          </div>
        </div>
      )}

      {stats && (
        <div className="rounded-2xl border border-edge bg-panel/60 p-5">
          <SectionTitle step="B" title="Luminance histogram (64×64 matrix)" />
          <div className="mt-4">
            <HistogramView stats={stats} />
          </div>
        </div>
      )}
    </section>
  );
}
