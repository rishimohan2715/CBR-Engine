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
import MaskToolOverlay from "@/components/MaskToolOverlay";
import { composeMask } from "@/lib/masking/compose";

interface Props {
  editorRef: RefObject<EditorCanvasHandle | null>;
  onFile: (file: File) => void;
  mobileWorkspace?: boolean;
}

export default function PreviewColumn({ editorRef, onFile, mobileWorkspace = false }: Props) {
  const phase = useEditorStore((s) => s.phase);
  const ingestion = useEditorStore((s) => s.ingestion);
  const stats = useEditorStore((s) => s.stats);
  const develop = useEditorStore((s) => s.develop);
  const curvePoints = useEditorStore((s) => s.curvePoints);
  const crop = useEditorStore((s) => s.crop);
  const setCrop = useEditorStore((s) => s.setCrop);
  const gradient = useEditorStore((s) => s.gradient);
  const effects = useEditorStore((s) => s.effects);
  const masking = useEditorStore((s) => s.masking);
  const activeTab = useEditorStore((s) => s.activeTab);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const pushHistory = useEditorStore((s) => s.pushHistory);
  const snapshot = useEditorStore((s) => s.snapshot);

  const cropMode = activeTab === "crop";
  const mask = useMemo(() => {
    const aspect = ingestion?.preview.height ? ingestion.preview.width / ingestion.preview.height : 1;
    const longSide = 256;
    const dims = aspect >= 1
      ? { width: longSide, height: Math.max(1, Math.round(longSide / aspect)) }
      : { width: Math.max(1, Math.round(longSide * aspect)), height: longSide };
    return composeMask(masking.components, dims.width, dims.height);
  }, [masking.components, ingestion]);
  const selected = masking.components.find((c) => c.id === masking.selectedId);
  const selectedShape = selected?.source.kind === "shape" ? selected.source.shape : null;
  const overlayColor: [number, number, number] = masking.overlayColor === "red"
    ? [1, 0.12, 0.12]
    : masking.overlayColor === "white" ? [1, 1, 1] : [0.1, 0.95, 0.75];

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
      ingestion.preview.fromEmbeddedThumbnail ? " · legacy embedded preview" : ""
    }`;
  }, [ingestion]);

  return (
    <section className={`preview-column space-y-6 lg:sticky lg:top-6 lg:self-start ${mobileWorkspace ? "mobile-preview-column" : ""}`}>
      <div className="preview-upload-card rounded-2xl border border-edge bg-panel/60 p-3 sm:p-5">
        {!ingestion ? (
          <>
            <SectionTitle step="A" title="Ingest" />
            <div className="mt-4">
              <UploadZone onFile={onFile} disabled={phase === "ingesting"} />
            </div>
            {phase === "ingesting" && (
              <p className="mt-3 animate-pulse text-xs text-neon">
                Developing full-resolution image &amp; computing histogram&hellip;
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
        <div className="preview-image-card rounded-2xl border border-edge bg-panel/60 p-3 sm:p-5">
          <SectionTitle
            step="Live"
            title={cropMode ? "Editor preview — cropping" : "Editor preview"}
          />
          <div className="mobile-preview-content mt-4 space-y-4">
            <div className="mobile-preview-stage relative">
              <EditorCanvas
                ref={editorRef}
                preview={ingestion.preview}
                settings={develop}
                curvePoints={curvePoints}
                gradient={gradient}
                effects={effects}
                crop={cropMode ? {
                  ...DEFAULT_CROP,
                  rotation: crop.rotation,
                  angle: crop.angle,
                  perspectiveVertical: crop.perspectiveVertical,
                  perspectiveHorizontal: crop.perspectiveHorizontal,
                  perspectiveAspect: crop.perspectiveAspect,
                  perspectiveScale: crop.perspectiveScale,
                  perspectiveX: crop.perspectiveX,
                  perspectiveY: crop.perspectiveY,
                } : crop}
                disableBeforeGesture={cropMode}
                mask={mask ?? undefined}
                localAdjustment={masking.adjustment}
                maskOverlay={activeTab === "local" && masking.showOverlay}
                maskOverlayColor={overlayColor}
              />
              {activeTab === "local" && masking.mode !== "say" && (
                <MaskToolOverlay
                  tool={masking.mode}
                  shape={selectedShape}
                  onShapeChange={(shape) => useEditorStore.getState().setMasking((s) => ({
                    ...s,
                    components: s.components.map((c) => c.id === s.selectedId && c.source.kind === "shape"
                      ? { ...c, source: { kind: "shape", shape } } : c),
                  }))}
                  imageAspect={(crop.rotation ?? 0) % 180 === 90
                    ? ingestion.preview.height / ingestion.preview.width
                    : ingestion.preview.width / ingestion.preview.height}
                  brushRadius={masking.brushRadius}
                  brushHardness={masking.brushHardness}
                  brushErase={masking.brushErase}
                />
              )}
              {cropMode && (
                <CropOverlay
                  crop={crop}
                  onChange={setCrop}
                  onCommit={commitCrop}
                  imageAspect={Math.abs(Math.round((crop.rotation ?? 0) / 90)) % 2 === 1
                    ? ingestion.preview.height / ingestion.preview.width
                    : ingestion.preview.width / ingestion.preview.height}
                  aspectRatio={aspectRatio}
                  rotation={crop.rotation}
                />
              )}
            </div>
            {!cropMode && (
              <p className="mobile-preview-instructions text-center text-[11px] text-gray-600">
                Press and hold the image to see the original.
              </p>
            )}
            <div className="mobile-preview-extras space-y-4">
              <ScopeView getCanvas={getCanvas} tick={develop} />
              <MetadataPanel metadata={ingestion.metadata} />
            </div>
          </div>
        </div>
      )}

      {stats && (
        <div className="mobile-preview-extras rounded-2xl border border-edge bg-panel/60 p-3 sm:p-5">
          <SectionTitle step="B" title="Luminance histogram (64×64 matrix)" />
          <div className="mt-4">
            <HistogramView stats={stats} />
          </div>
        </div>
      )}
    </section>
  );
}
