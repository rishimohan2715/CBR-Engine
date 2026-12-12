"use client";

import { useCallback, useRef } from "react";
import type { EditorCanvasHandle } from "@/components/EditorCanvas";
import { useEditorStore, type Snapshot } from "@/lib/store";
import { ingestFile } from "@/lib/exif";
import { analyzePreview } from "@/lib/histogram";
import { buildXmp, toXmpFileName } from "@/lib/xmp";
import { downloadBlob, downloadXmp } from "@/lib/download";
import { saveLibraryEntry, type LibraryEntry } from "@/lib/library";
import {
  DEFAULT_CROP,
  DEFAULT_CURVE_POINTS,
  DEFAULT_DEVELOP_SETTINGS,
  DEFAULT_EFFECTS,
  DEFAULT_GRADIENT_MAP,
} from "@/lib/defaults";
import type {
  CopilotChatRequest,
  ImagePreview,
  IngestionResult,
  ShareRequest,
  ShareResult,
} from "@/lib/types";

function bitmapToCanvas(bmp: ImageBitmap, maxSide: number | null): HTMLCanvasElement {
  const scale = maxSide ? Math.min(1, maxSide / Math.max(bmp.width, bmp.height)) : 1;
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.drawImage(bmp, 0, 0, w, h);
  return canvas;
}

function bitmapToDataUrl(bmp: ImageBitmap, maxSide: number | null, quality: number): string {
  return bitmapToCanvas(bmp, maxSide).toDataURL("image/jpeg", quality);
}

function bitmapToPngBlob(bmp: ImageBitmap): Promise<Blob> {
  return new Promise((resolve, reject) => {
    bitmapToCanvas(bmp, null).toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Lossless image export failed."))),
      "image/png"
    );
  });
}

export function useEditorActions() {
  const editorRef = useRef<EditorCanvasHandle>(null);
  const store = useEditorStore;

  const stashShare = useCallback(async (xml: string, name: string) => {
    try {
      const shareBody: ShareRequest = { fileName: toXmpFileName(name), xml };
      const shareRes = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(shareBody),
      });
      const shareJson = (await shareRes.json()) as ShareResult;
      if (shareJson.ok) store.getState().setShare(shareJson);
    } catch {
      // QR is a convenience; swallow and leave `share` null.
    }
  }, [store]);

  const handleFile = useCallback(async (file: File) => {
    const s = store.getState();
    s.resetForNewFile();
    try {
      const ingested = await ingestFile(file);
      const computed = analyzePreview(ingested.preview);
      s.setIngestion(ingested);
      s.setStats(computed);
      s.pushHistory({
        develop: DEFAULT_DEVELOP_SETTINGS,
        curvePoints: DEFAULT_CURVE_POINTS,
        crop: DEFAULT_CROP,
        gradient: DEFAULT_GRADIENT_MAP,
        effects: DEFAULT_EFFECTS,
      });
      s.setPhase("ready");
    } catch (err) {
      s.setError(
        err instanceof Error
          ? `Could not process file: ${err.message}`
          : "Could not process file."
      );
      s.setPhase("idle");
    }
  }, [store]);

  const handleCopilotChat = useCallback(async () => {
    const s = store.getState();
    if (!s.ingestion || !s.stats || !s.copilotConfig || !s.chatInput.trim()) return;
    s.setError(null);
    s.setShare(null);
    s.setCopilotBusy(true);

    const userMsg = { id: Date.now().toString(), role: "user" as const, content: s.chatInput.trim() };
    const newMessages = [...s.chatMessages, userMsg];
    s.setChatMessages(newMessages);
    s.setChatInput("");

    try {
      let imageThumb: string | undefined;
      if (s.ingestion.preview?.bitmap) {
        try {
          const bitmap = s.ingestion.preview.bitmap;
          const canvas = document.createElement("canvas");
          const MAX_SIZE = 512;
          let width = bitmap.width;
          let height = bitmap.height;
          if (width > height && width > MAX_SIZE) {
            height *= MAX_SIZE / width;
            width = MAX_SIZE;
          } else if (height > MAX_SIZE) {
            width *= MAX_SIZE / height;
            height = MAX_SIZE;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, width, height);
            imageThumb = canvas.toDataURL("image/jpeg", 0.7);
          }
        } catch (e) {
          console.error("Failed to generate base64 thumbnail from bitmap", e);
        }
      }

      const payload: CopilotChatRequest = {
        provider: s.copilotConfig.provider,
        model: s.copilotConfig.model,
        messages: newMessages,
        currentSettings: s.develop,
        metadata: s.ingestion.metadata,
        statistics: s.stats,
        imageThumb,
      };

      const res = await fetch("/api/copilot-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!json.ok) {
        throw new Error(json.error || "Failed to communicate with API.");
      }

      const { reply, settings, curvePoints: aiCurve, gradient: aiGradient } = json.data;
      const assistantMsg = { id: (Date.now() + 1).toString(), role: "assistant" as const, content: reply };
      s.setChatMessages([...newMessages, assistantMsg]);

      if (settings) {
        const st = store.getState();
        s.setDevelop(settings);
        const newCurve = aiCurve || st.curvePoints;
        const newGradient = aiGradient || st.gradient;
        if (aiCurve) s.setCurvePoints(aiCurve);
        if (aiGradient) s.setGradient(aiGradient);

        s.pushHistory({
          develop: settings,
          curvePoints: newCurve,
          crop: st.crop,
          gradient: newGradient,
          effects: st.effects,
        });

        const xml = buildXmp(st.presetName, settings, { curvePoints: newCurve, crop: st.crop });
        void stashShare(xml, st.presetName);
      }
    } catch (err) {
      store.getState().setError(err instanceof Error ? err.message : "Failed to chat with Copilot.");
    } finally {
      store.getState().setCopilotBusy(false);
    }
  }, [store, stashShare]);

  const handleDownload = useCallback(() => {
    const s = store.getState();
    if (!s.ingestion || !s.stats) return;
    const xmp = buildXmp(s.presetName, s.develop, { curvePoints: s.curvePoints, crop: s.crop });
    downloadXmp(xmp, toXmpFileName(s.presetName));
  }, [store]);

  const handleShareNow = useCallback(() => {
    const s = store.getState();
    if (!s.ingestion || !s.stats) return;
    const xmp = buildXmp(s.presetName, s.develop, { curvePoints: s.curvePoints, crop: s.crop });
    void stashShare(xmp, s.presetName);
  }, [store, stashShare]);

  const handleSaveImage = useCallback(async (format: "png" | "jpeg" | "webp") => {
    const s = store.getState();
    try {
      const mimeType = `image/${format}`;
      // Keep lossy exports at the browser encoder's maximum quality. PNG remains
      // the lossless option for users who want every rendered pixel preserved.
      const blob = await editorRef.current?.capture(mimeType, format === "jpeg" || format === "webp" ? 1 : undefined);
      if (!blob) return;
      const base = toXmpFileName(s.presetName).replace(/\.xmp$/, "");
      const ext = format === "jpeg" ? "jpg" : format;
      downloadBlob(blob, `${base}.${ext}`);
    } catch (err) {
      s.setError(err instanceof Error ? err.message : "Could not save the image.");
    }
  }, [store]);

  const handleCopyXmp = useCallback(async () => {
    const s = store.getState();
    if (!s.ingestion || !s.stats) return;
    const xmp = buildXmp(s.presetName, s.develop, { curvePoints: s.curvePoints, crop: s.crop });
    try {
      await navigator.clipboard.writeText(xmp);
      s.flashNotice("Preset .xmp copied to clipboard");
    } catch {
      s.setError("Clipboard access was blocked by the browser.");
    }
  }, [store]);

  const handleSaveToLibrary = useCallback(async () => {
    const s = store.getState();
    if (!s.ingestion || !s.stats) return;
    try {
      const base = s.ingestion.preview.bitmap;
      // The library's editable source must retain native dimensions and avoid
      // another lossy JPEG pass; thumbnails are separate and can stay small.
      const baseBlob = await bitmapToPngBlob(base);
      let thumb = bitmapToDataUrl(base, 480, 0.8);
      try {
        const blob = await editorRef.current?.capture();
        if (blob) {
          const rendered = await createImageBitmap(blob);
          thumb = bitmapToDataUrl(rendered, 480, 0.82);
          rendered.close?.();
        }
      } catch {
        // Fall back to un-graded thumbnail.
      }

      const now = Date.now();
      const id = s.currentLibraryId ?? `lib-${now}`;
      const entry: LibraryEntry = {
        id,
        createdAt: now,
        updatedAt: now,
        presetName: s.presetName,
        fileName: s.ingestion.fileName,
        fileSizeBytes: s.ingestion.fileSizeBytes,
        thumb,
        base: baseBlob,
        baseWidth: base.width,
        baseHeight: base.height,
        fromEmbeddedThumbnail: s.ingestion.preview.fromEmbeddedThumbnail,
        metadata: s.ingestion.metadata,
        develop: s.develop,
        curvePoints: s.curvePoints,
        crop: s.crop,
        gradient: s.gradient,
        effects: s.effects,
      };
      await saveLibraryEntry(entry);
      s.setCurrentLibraryId(id);
      s.bumpLibraryVersion();
      s.flashNotice(s.currentLibraryId ? "Library entry updated" : "Saved to library");
    } catch (err) {
      s.setError(err instanceof Error ? err.message : "Could not save to library.");
    }
  }, [store]);

  const handleOpenLibraryEntry = useCallback(async (entry: LibraryEntry) => {
    const s = store.getState();
    s.setError(null);
    s.setShare(null);
    s.setLibraryOpen(false);
    s.setPhase("ingesting");
    try {
      const bitmap = await createImageBitmap(entry.base);
      const preview: ImagePreview = {
        bitmap,
        width: entry.baseWidth,
        height: entry.baseHeight,
        fromEmbeddedThumbnail: entry.fromEmbeddedThumbnail,
      };
      const ing: IngestionResult = {
        fileName: entry.fileName,
        fileSizeBytes: entry.fileSizeBytes,
        metadata: entry.metadata,
        preview,
      };
      s.setIngestion(ing);
      s.setStats(analyzePreview(preview));
      s.setDevelop(entry.develop);
      s.setCurvePoints(entry.curvePoints);
      s.setCrop(entry.crop);
      s.setGradient(entry.gradient);
      s.setEffects(entry.effects);
      s.setPresetName(entry.presetName);
      s.setActivePreset(null);
      s.setPresetIntensity(100);
      s.setActiveTab("develop");
      s.setAspectRatio(null);
      s.setCurrentLibraryId(entry.id);
      const snap: Snapshot = {
        develop: entry.develop,
        curvePoints: entry.curvePoints,
        crop: entry.crop,
        gradient: entry.gradient,
        effects: entry.effects,
      };
      store.setState({ history: { stack: [snap], cursor: 0 } });
      s.setPhase("ready");
      s.flashNotice(`Reopened "${entry.presetName}"`);
    } catch (err) {
      s.setError(err instanceof Error ? err.message : "Could not reopen that image.");
      s.setPhase("idle");
    }
  }, [store]);

  return {
    editorRef,
    handleFile,
    handleCopilotChat,
    handleDownload,
    handleShareNow,
    handleSaveImage,
    handleCopyXmp,
    handleSaveToLibrary,
    handleOpenLibraryEntry,
    stashShare,
  };
}
