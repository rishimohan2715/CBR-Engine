"use client";

import { useMemo, useState } from "react";
import LocalEditPanel from "@/components/LocalEditPanel";
import { useEditorStore } from "@/lib/store";
import { composeMask, describeShape, newComponentId, type CombineMode, type MaskComponent } from "@/lib/masking/compose";
import { createBrushBuffer, manualGrid, type MaskShape, type MaskToolKind } from "@/lib/masking/tools";
import { resolveMaskSource } from "@/lib/masking/registry";
import { invertMask } from "@/lib/masking/skyMask";
import { parseLocalEdit as parsePhrase } from "@/lib/masking/parse";
import { NEUTRAL_LOCAL_ADJUSTMENT } from "@/lib/masking/types";

function readPixels(bitmap: ImageBitmap) {
  const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height };
}

export default function MaskingPanel() {
  const ingestion = useEditorStore((s) => s.ingestion);
  const masking = useEditorStore((s) => s.masking);
  const setMasking = useEditorStore((s) => s.setMasking);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const aspect = ingestion?.preview.width && ingestion.preview.height ? ingestion.preview.width / ingestion.preview.height : 1;
  const dims = useMemo(() => manualGrid(aspect), [aspect]);
  const mask = useMemo(() => composeMask(masking.components, dims.width, dims.height), [masking.components, dims]);
  const selected = masking.components.find((c) => c.id === masking.selectedId) ?? null;
  const shape = selected?.source.kind === "shape" ? selected.source.shape : null;

  const update = (fn: (s: typeof masking) => typeof masking) => setMasking(fn);
  const add = (source: MaskComponent["source"], label: string) => {
    const id = newComponentId();
    update((s) => ({ ...s, components: [...s.components, { id, mode: "add", enabled: true, label, source }], selectedId: id }));
    return id;
  };
  const blank = (kind: MaskToolKind): MaskShape => kind === "brush"
    ? createBrushBuffer(dims.width, dims.height)
    : kind === "radial"
      ? { kind, cx: 0.5, cy: 0.5, rx: 0.0001, ry: 0.0001, angle: 0, feather: 0.5, invert: false }
      : { kind, x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, invert: false };

  const changeMode = (mode: "say" | MaskToolKind) => {
    update((s) => ({ ...s, mode, showOverlay: true }));
    setError(null);
    if (mode === "say") return;
    if (!(selected?.source.kind === "shape" && selected.source.shape.kind === mode)) add({ kind: "shape", shape: blank(mode) }, describeShape(blank(mode)));
  };
  const changeShape = (next: MaskShape) => update((s) => ({
    ...s,
    components: s.components.map((c) => c.id === s.selectedId && c.source.kind === "shape" ? { ...c, source: { kind: "shape", shape: next } } : c),
  }));
  const findRegion = () => {
    const bitmap = ingestion?.preview.bitmap;
    if (!bitmap) return;
    setBusy(true); setError(null);
    try {
      const parsed = parsePhrase(masking.phrase);
      if (!parsed) { setError("Try a request like ‘darken the sky a bit’."); return; }
      const source = readPixels(bitmap);
      if (!source) { setError("Could not read this image in the browser."); return; }
      const detector = resolveMaskSource(parsed.region, parsed.extent);
      if (!detector) { setError(`“${parsed.region}” is not selectable yet.`); return; }
      const found = detector(source);
      if (found.coverage < 0.005) { setError(`Could not find ${parsed.region} in this photo.`); return; }
      add({ kind: "region", mask: found }, found.label);
      setSummary(parsed.summary);
      update((s) => ({ ...s, adjustment: { ...parsed.adjustment }, showOverlay: true }));
    } catch (e) { setError(e instanceof Error ? e.message : "Region detection failed."); }
    finally { setBusy(false); }
  };
  const selectedMask = selected?.source.kind === "region" ? selected.source.mask : mask;
  const invert = () => update((s) => ({ ...s, components: s.components.map((c) => {
    if (c.id !== s.selectedId) return c;
    if (c.source.kind === "shape") return { ...c, source: { kind: "shape", shape: { ...c.source.shape, invert: !c.source.shape.invert } } };
    const inv = invertMask(c.source.mask); return { ...c, source: { kind: "region", mask: inv }, label: inv.label };
  }) }));
  const clear = () => update((s) => ({ ...s, components: [], selectedId: null, adjustment: NEUTRAL_LOCAL_ADJUSTMENT }));

  return <LocalEditPanel
    mode={masking.mode} onModeChange={changeMode}
    brushRadius={masking.brushRadius} onBrushRadiusChange={(v) => update((s) => ({ ...s, brushRadius: v }))}
    brushHardness={masking.brushHardness} onBrushHardnessChange={(v) => update((s) => ({ ...s, brushHardness: v }))}
    brushErase={masking.brushErase} onBrushEraseChange={(v) => update((s) => ({ ...s, brushErase: v }))}
    radialFeather={shape?.kind === "radial" ? shape.feather : 0.5}
    onFeatherChange={(v) => shape?.kind === "radial" && changeShape({ ...shape, feather: v })}
    radialAngle={shape?.kind === "radial" ? shape.angle : 0}
    onAngleChange={(v) => shape?.kind === "radial" && changeShape({ ...shape, angle: v })}
    onClearShape={() => shape && changeShape(blank(shape.kind))}
    components={masking.components} selectedComponentId={masking.selectedId}
    onSelectComponent={(id) => update((s) => ({ ...s, selectedId: id }))}
    onSetComponentMode={(id, mode: CombineMode) => update((s) => ({ ...s, components: s.components.map((c) => c.id === id ? { ...c, mode } : c) }))}
    onToggleComponent={(id) => update((s) => ({ ...s, components: s.components.map((c) => c.id === id ? { ...c, enabled: !c.enabled } : c) }))}
    onDeleteComponent={(id) => update((s) => ({ ...s, components: s.components.filter((c) => c.id !== id), selectedId: s.selectedId === id ? null : s.selectedId }))}
    overlayColor={masking.overlayColor} onOverlayColorChange={(c) => update((s) => ({ ...s, overlayColor: c }))}
    phrase={masking.phrase} onPhraseChange={(phrase) => update((s) => ({ ...s, phrase }))}
    onFindRegion={findRegion} busy={busy} error={error} mask={selectedMask} summary={summary}
    adjustment={masking.adjustment} onAdjustmentChange={(adjustment) => update((s) => ({ ...s, adjustment }))}
    showOverlay={masking.showOverlay} onToggleOverlay={(showOverlay) => update((s) => ({ ...s, showOverlay }))}
    onInvert={invert} onApply={() => update((s) => ({ ...s, showOverlay: false }))} onDiscard={clear}
  />;
}
