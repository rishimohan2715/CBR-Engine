"use client";

import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import UploadZone from "@/components/UploadZone";
import MetadataPanel from "@/components/MetadataPanel";
import HistogramView from "@/components/HistogramView";
import EditorCanvas, { type EditorCanvasHandle } from "@/components/EditorCanvas";
import DevelopPanel from "@/components/DevelopPanel";
import ColorGradePanel from "@/components/ColorGradePanel";
import GradientPanel from "@/components/GradientPanel";
import CurveEditor from "@/components/CurveEditor";
import HslPanel from "@/components/HslPanel";
import Logo from "@/components/Logo";
import ToneSlider from "@/components/ToneSlider";
import { ASPECT_PRESETS, CropOverlay, fitAspect } from "@/components/CropTool";
import QrShare from "@/components/QrShare";
import { ingestFile } from "@/lib/exif";
import { analyzePreview } from "@/lib/histogram";
import {
  DEFAULT_CROP,
  DEFAULT_CURVE_POINTS,
  DEFAULT_DEVELOP_SETTINGS,
  DEFAULT_EFFECTS,
  DEFAULT_GRADIENT_MAP,
} from "@/lib/defaults";
import { buildXmp, toXmpFileName } from "@/lib/xmp";
import { downloadBlob, downloadXmp } from "@/lib/download";
import CopilotSettings from "@/components/CopilotSettings";
import LibraryDrawer from "@/components/LibraryDrawer";
import { PRESET_COLLECTIONS } from "@/lib/presets";
import { loadCopilotConfig, saveCopilotConfig } from "@/lib/storage";
import { saveLibraryEntry, type LibraryEntry } from "@/lib/library";
import {
  deleteCustomPreset,
  loadCustomPresets,
  saveCustomPreset,
  type CustomPreset,
} from "@/lib/customPresets";
import type {
  ChatMessage,
  CopilotConfig,
  CopilotChatRequest,
  CopilotRequest,
  CopilotResult,
  CropState,
  CurvePoint,
  DevelopSettings,
  EffectSettings,
  EnhanceResult,
  GradientMapState,
  ImagePreview,
  ImageStatistics,
  IngestionResult,
  ShareRequest,
  ShareResult,
  ShareSuccess,
} from "@/lib/types";

/** A full editor snapshot for the undo/redo history. */
interface Snapshot {
  develop: DevelopSettings;
  curvePoints: CurvePoint[];
  crop: CropState;
  gradient: GradientMapState;
  effects: EffectSettings;
}

/** Undo history as a stack + cursor, so redo is just moving the cursor forward. */
interface History {
  stack: Snapshot[];
  cursor: number;
}

type Phase = "idle" | "ingesting" | "ready";
type EditTab = "develop" | "mixer" | "grade" | "gradient" | "curve" | "crop" | "presets" | "copilot";

const TABS: Array<{ id: EditTab; label: string }> = [
  { id: "develop", label: "Develop" },
  { id: "mixer", label: "Mixer" },
  { id: "grade", label: "Color" },
  { id: "gradient", label: "Gradient" },
  { id: "curve", label: "Curve" },
  { id: "crop", label: "Crop" },
  { id: "presets", label: "Presets" },
  { id: "copilot", label: "Copilot" },
];

/** Short capability chips shown under the header tagline. */
const HEADER_BADGES = [
  "WebGL2 live preview",
  "AI copilot grading",
  "Lightroom .xmp export",
  "Image & preset library",
];

const SAMPLE_INSTRUCTIONS = [
  "Moody cyberpunk vibe with neon cyans and deep crushed shadows",
  "Warm, airy film look with soft highlights and pastel skin tones",
  "High-contrast monochrome-leaning street photography grade",
  "Muted teal & orange cinematic color grade",
];

/** Draw an ImageBitmap to a jpeg data URL, optionally capped to `maxSide` px. */
function bitmapToDataUrl(
  bmp: ImageBitmap,
  maxSide: number | null,
  quality: number
): string {
  const scale = maxSide ? Math.min(1, maxSide / Math.max(bmp.width, bmp.height)) : 1;
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.drawImage(bmp, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", quality);
}

function interpolateDevelopSettings(base: DevelopSettings, target: DevelopSettings, intensity: number): DevelopSettings {
  const result = { ...target };
  const mix = Math.max(0, intensity) / 100;
  for (const k of Object.keys(target) as Array<keyof DevelopSettings>) {
    if (typeof target[k] === "number" && typeof base[k] === "number") {
      result[k] = (base[k] as number) + ((target[k] as number) - (base[k] as number)) * mix;
    }
  }
  return result;
}

export default function Home() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [ingestion, setIngestion] = useState<IngestionResult | null>(null);
  const [stats, setStats] = useState<ImageStatistics | null>(null);

  // Persistent, continuously-editable develop state — both the manual
  // controls AND the AI copilot read/write this same object.
  const [develop, setDevelop] = useState<DevelopSettings>(DEFAULT_DEVELOP_SETTINGS);
  const [presetName, setPresetName] = useState("Untitled Edit");
  const [exportScale, setExportScale] = useState<number>(1.0);
  const [rationale, setRationale] = useState<string | null>(null);

  // Manual-only edit state, layered on the same live render + XMP export but
  // not exposed to the AI (see lib/types.ts for why).
  const [curvePoints, setCurvePoints] = useState<CurvePoint[]>(DEFAULT_CURVE_POINTS);
  const [crop, setCrop] = useState<CropState>(DEFAULT_CROP);
  const [gradient, setGradient] = useState<GradientMapState>(DEFAULT_GRADIENT_MAP);
  // Only `bloomAmount` is exposed in the UI (Develop tab); the rest of
  // EffectSettings stays dormant/default, kept for a possible future lab.
  const [effects, setEffects] = useState<EffectSettings>(DEFAULT_EFFECTS);
  
  // Preset Intensity feature
  const [activePreset, setActivePreset] = useState<Snapshot | null>(null);
  const [presetIntensity, setPresetIntensity] = useState<number>(100);

  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<EditTab>("develop");
  const cropMode = activeTab === "crop";

  // Undo/redo history: a stack of full snapshots + a cursor. Live drags don't
  // push; only commits (slider release, AI edit, etc.). Undo/redo just move the
  // cursor; a fresh commit truncates any redo tail.
  const [history, setHistory] = useState<History>({ stack: [], cursor: -1 });
  const editorRef = useRef<EditorCanvasHandle>(null);
  const canUndo = history.cursor > 0;
  const canRedo = history.cursor < history.stack.length - 1;

  const applySnapshot = useCallback((snap: Snapshot) => {
    setDevelop(snap.develop);
    setCurvePoints(snap.curvePoints);
    setCrop(snap.crop);
    setGradient(snap.gradient);
    setEffects(snap.effects);
  }, []);

  const pushHistory = useCallback((snap: Snapshot) => {
    setHistory((h) => {
      const stack = h.stack.slice(0, h.cursor + 1);
      stack.push(snap);
      return { stack, cursor: stack.length - 1 };
    });
  }, []);

  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [copilotConfig, setCopilotConfig] = useState<CopilotConfig | null>(null);
  const [showCopilotSettings, setShowCopilotSettings] = useState(false);

  useEffect(() => {
    setCopilotConfig(loadCopilotConfig());
    setChatMessages([
      { 
        id: "init", 
        role: "assistant", 
        content: "Hey! Let's edit this photo. To help me dial in the perfect look, tell me:\n\n1. **What kind of edit?** (e.g., vintage, clean, cinematic, moody)\n2. **What overall mood?** (e.g., warm & nostalgic, cool & modern, dark & dramatic)\n3. **What color aesthetic?** (e.g., earthy tones, teal/orange, vibrant pops, faded matte shadows)\n\nJust answer these in one message and I'll generate the edit for you!" 
      }
    ]);
  }, []);

  const [share, setShare] = useState<ShareSuccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Transient status toast (e.g. "Saved to library"), auto-clears.
  const [notice, setNotice] = useState<string | null>(null);

  // Edited-image library (IndexedDB) + user-saved presets (localStorage).
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [currentLibraryId, setCurrentLibraryId] = useState<string | null>(null);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>([]);

  useEffect(() => {
    setCustomPresets(loadCustomPresets());
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((n) => (n === msg ? null : n)), 2600);
  }, []);

  const busy = phase === "ingesting" || copilotBusy;
  const hasImage = phase === "ready" && Boolean(ingestion && stats);

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setShare(null);
    setStats(null);
    setIngestion(null);
    setDevelop(DEFAULT_DEVELOP_SETTINGS);
    setPresetName("Untitled Edit");
    setRationale(null);
    setCurvePoints(DEFAULT_CURVE_POINTS);
    setCrop(DEFAULT_CROP);
    setGradient(DEFAULT_GRADIENT_MAP);
    setEffects(DEFAULT_EFFECTS);
    setActiveTab("develop");
    setAspectRatio(null);
    setHistory({ stack: [], cursor: -1 });
    setCurrentLibraryId(null);
    setPhase("ingesting");
    try {
      const ingested = await ingestFile(file);
      const computed = analyzePreview(ingested.preview);
      setIngestion(ingested);
      setStats(computed);
      // Seed history with the neutral starting state.
      setHistory({
        stack: [
          {
            develop: DEFAULT_DEVELOP_SETTINGS,
            curvePoints: DEFAULT_CURVE_POINTS,
            crop: DEFAULT_CROP,
            gradient: DEFAULT_GRADIENT_MAP,
            effects: DEFAULT_EFFECTS,
          },
        ],
        cursor: 0,
      });
      setPhase("ready");
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not process file: ${err.message}`
          : "Could not process file."
      );
      setPhase("idle");
    }
  }, []);

  // A snapshot of the current committed editor state, with one domain replaced.
  const snapshot = (over: Partial<Snapshot>): Snapshot => ({
    develop,
    curvePoints,
    crop,
    gradient,
    effects,
    ...over,
  });

  // Live handlers update state for an immediate re-render/preview but do NOT
  // push history (would flood it during a drag). Commit handlers (fired on
  // pointer release) push a single undo step.
  const liveDevelop = (next: DevelopSettings) => setDevelop(next);
  const commitDevelop = (next: DevelopSettings) => {
    setDevelop(next);
    pushHistory(snapshot({ develop: next }));
  };
  const commitCurve = (next: CurvePoint[]) => {
    setCurvePoints(next);
    pushHistory(snapshot({ curvePoints: next }));
  };
  const commitCrop = (next: CropState) => {
    setCrop(next);
    pushHistory(snapshot({ crop: next }));
  };
  const liveGradient = (next: GradientMapState) => setGradient(next);
  const commitGradient = (next: GradientMapState) => {
    setGradient(next);
    pushHistory(snapshot({ gradient: next }));
  };
  const liveEffects = (next: EffectSettings) => setEffects(next);
  const commitEffects = (next: EffectSettings) => {
    setEffects(next);
    pushHistory(snapshot({ effects: next }));
  };

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.cursor <= 0) return h;
      const cursor = h.cursor - 1;
      applySnapshot(h.stack[cursor]!);
      return { ...h, cursor };
    });
  }, [applySnapshot]);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.cursor >= h.stack.length - 1) return h;
      const cursor = h.cursor + 1;
      applySnapshot(h.stack[cursor]!);
      return { ...h, cursor };
    });
  }, [applySnapshot]);

  const resetEdits = useCallback(() => {
    const snap: Snapshot = {
      develop: DEFAULT_DEVELOP_SETTINGS,
      curvePoints: DEFAULT_CURVE_POINTS,
      crop: DEFAULT_CROP,
      gradient: DEFAULT_GRADIENT_MAP,
      effects: DEFAULT_EFFECTS,
    };
    applySnapshot(snap);
    setAspectRatio(null);
    pushHistory(snap);
  }, [applySnapshot, pushHistory]);

  const stashShare = useCallback(async (xml: string, name: string) => {
    try {
      const shareBody: ShareRequest = { fileName: toXmpFileName(name), xml };
      const shareRes = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(shareBody),
      });
      const shareJson = (await shareRes.json()) as ShareResult;
      if (shareJson.ok) setShare(shareJson);
    } catch {
      // QR is a convenience; swallow and leave `share` null.
    }
  }, []);

  const handleSaveCopilotConfig = useCallback((config: CopilotConfig) => {
    setCopilotConfig(config);
    saveCopilotConfig(config);
    setShowCopilotSettings(false);
  }, []);

  const handleCopilotChat = useCallback(async () => {
    if (!ingestion || !stats || !copilotConfig || !chatInput.trim()) return;
    setError(null);
    setShare(null);
    setCopilotBusy(true);
    
    const userMsg: ChatMessage = { id: Date.now().toString(), role: "user", content: chatInput.trim() };
    const newMessages = [...chatMessages, userMsg];
    setChatMessages(newMessages);
    setChatInput(""); // clear input early for UX

    try {
      let imageThumb: string | undefined;
      if (ingestion && ingestion.preview && ingestion.preview.bitmap) {
        try {
          const bitmap = ingestion.preview.bitmap;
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
        config: copilotConfig,
        messages: newMessages,
        currentSettings: develop,
        metadata: ingestion.metadata,
        statistics: stats,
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

      const assistantMsg: ChatMessage = { id: (Date.now()+1).toString(), role: "assistant", content: reply };
      setChatMessages([...newMessages, assistantMsg]);

      if (settings) {
        setDevelop(settings);
        
        const newCurve = aiCurve || curvePoints;
        const newGradient = aiGradient || gradient;
        
        if (aiCurve) setCurvePoints(aiCurve);
        if (aiGradient) setGradient(aiGradient);
        
        pushHistory({
          develop: settings,
          curvePoints: newCurve,
          crop,
          gradient: newGradient,
          effects,
        });

        const xml = buildXmp(presetName, settings, { curvePoints: newCurve, crop });
        void stashShare(xml, presetName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to chat with Copilot.");
    } finally {
      setCopilotBusy(false);
    }
  }, [ingestion, stats, develop, copilotConfig, chatInput, chatMessages, presetName, curvePoints, crop, gradient, effects, pushHistory, stashShare]);

  const xmp = useMemo(() => {
    if (!hasImage) return null;
    return buildXmp(presetName, develop, { curvePoints, crop });
  }, [hasImage, presetName, develop, curvePoints, crop]);

  const handleDownload = useCallback(() => {
    if (!xmp) return;
    downloadXmp(xmp, toXmpFileName(presetName));
  }, [xmp, presetName]);

  const handleShareNow = useCallback(() => {
    if (!xmp) return;
    void stashShare(xmp, presetName);
  }, [xmp, presetName, stashShare]);

  const handleSaveImage = useCallback(async (format: "png" | "jpeg" | "webp") => {
    try {
      const mimeType = `image/${format}`;
      const blob = await editorRef.current?.capture(mimeType, format === "jpeg" || format === "webp" ? 0.92 : undefined, exportScale);
      if (!blob) return;
      const base = toXmpFileName(presetName).replace(/\.xmp$/, "");
      const ext = format === "jpeg" ? "jpg" : format;
      downloadBlob(blob, `${base}.${ext}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the image.");
    }
  }, [presetName, exportScale]);

  const handleCopyXmp = useCallback(async () => {
    if (!xmp) return;
    try {
      await navigator.clipboard.writeText(xmp);
      flashNotice("Preset .xmp copied to clipboard");
    } catch {
      setError("Clipboard access was blocked by the browser.");
    }
  }, [xmp, flashNotice]);

  // Save the current look (develop + curve + gradient) as a reusable preset.
  const handleSavePreset = useCallback(() => {
    const list = saveCustomPreset({
      name: presetName,
      develop,
      curvePoints,
      gradient,
    });
    setCustomPresets(list);
    flashNotice(`Saved “${presetName.trim() || "Untitled preset"}” to My Presets`);
  }, [presetName, develop, curvePoints, gradient, flashNotice]);

  const applyCustomPreset = useCallback(
    (p: CustomPreset) => {
      setDevelop(p.develop);
      if (p.curvePoints) setCurvePoints(p.curvePoints);
      if (p.gradient) setGradient(p.gradient);
      setPresetName(p.name);
      const snap = snapshot({
        develop: p.develop,
        ...(p.curvePoints ? { curvePoints: p.curvePoints } : {}),
        ...(p.gradient ? { gradient: p.gradient } : {}),
      });
      pushHistory(snap);
      setActivePreset(snap);
      setPresetIntensity(100);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pushHistory, develop, curvePoints, crop, gradient, effects]
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets(deleteCustomPreset(id));
  }, []);

  const handleSaveToLibrary = useCallback(async () => {
    if (!ingestion || !stats) return;
    try {
      const base = ingestion.preview.bitmap;
      // Original preview, so a reopen re-applies settings fresh (not doubled).
      const baseDataUrl = bitmapToDataUrl(base, 1600, 0.85);

      // Gallery thumbnail: the actual edited render if we can grab it.
      let thumb = bitmapToDataUrl(base, 480, 0.8);
      try {
        const blob = await editorRef.current?.capture();
        if (blob) {
          const rendered = await createImageBitmap(blob);
          thumb = bitmapToDataUrl(rendered, 480, 0.82);
          rendered.close?.();
        }
      } catch {
        // Fall back to the un-graded thumbnail already computed.
      }

      const now = Date.now();
      const id = currentLibraryId ?? `lib-${now}`;
      const entry: LibraryEntry = {
        id,
        createdAt: now,
        updatedAt: now,
        presetName,
        fileName: ingestion.fileName,
        fileSizeBytes: ingestion.fileSizeBytes,
        thumb,
        baseDataUrl,
        baseWidth: base.width,
        baseHeight: base.height,
        fromEmbeddedThumbnail: ingestion.preview.fromEmbeddedThumbnail,
        metadata: ingestion.metadata,
        develop,
        curvePoints,
        crop,
        gradient,
        effects,
      };
      await saveLibraryEntry(entry);
      setCurrentLibraryId(id);
      setLibraryVersion((v) => v + 1);
      flashNotice(currentLibraryId ? "Library entry updated" : "Saved to library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save to library.");
    }
  }, [
    ingestion,
    stats,
    presetName,
    develop,
    curvePoints,
    crop,
    gradient,
    effects,
    currentLibraryId,
    flashNotice,
  ]);

  const handleOpenLibraryEntry = useCallback(
    async (entry: LibraryEntry) => {
      setError(null);
      setShare(null);
      setLibraryOpen(false);
      setPhase("ingesting");
      try {
        const blob = await (await fetch(entry.baseDataUrl)).blob();
        const bitmap = await createImageBitmap(blob);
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
        setIngestion(ing);
        setStats(analyzePreview(preview));
        setDevelop(entry.develop);
        setCurvePoints(entry.curvePoints);
        setCrop(entry.crop);
        setGradient(entry.gradient);
        setEffects(entry.effects);
        setPresetName(entry.presetName);
        setActivePreset(null);
        setPresetIntensity(100);
        setActiveTab("develop");
        setAspectRatio(null);
        setCurrentLibraryId(entry.id);
        const snap: Snapshot = {
          develop: entry.develop,
          curvePoints: entry.curvePoints,
          crop: entry.crop,
          gradient: entry.gradient,
          effects: entry.effects,
        };
        setHistory({ stack: [snap], cursor: 0 });
        setPhase("ready");
        flashNotice(`Reopened “${entry.presetName}”`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not reopen that image.");
        setPhase("idle");
      }
    },
    [flashNotice]
  );

  const fileMeta = useMemo(() => {
    if (!ingestion) return null;
    const kb = ingestion.fileSizeBytes / 1024;
    const size = kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(0)} KB`;
    return `${ingestion.fileName} · ${size}${
      ingestion.preview.fromEmbeddedThumbnail ? " · embedded preview" : ""
    }`;
  }, [ingestion]);

  return (
    <main className="mx-auto max-w-[1500px] px-5 py-10 sm:py-14">
      <header className="mb-10">
        <div className="flex items-start gap-4">
          {/* Aperture logo tile — amber iris on a softly-glowing panel. */}
          <div className="relative mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-neon/25 bg-gradient-to-br from-neon/15 to-transparent shadow-[0_0_30px_-8px_rgba(245,158,11,0.6)]">
            <span className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/5" />
            <Logo size={28} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="bg-gradient-to-r from-white via-white to-amber-200/80 bg-clip-text text-3xl font-semibold tracking-tight text-transparent sm:text-[2.25rem] sm:leading-none">
                CBR Engine
              </h1>
              <span className="rounded-full border border-neon/30 bg-neon/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-neon">
                RAW · Live · AI
              </span>
            </div>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-gray-400">
              A live color-grading studio for RAW photos. Drag sliders and color
              wheels or just{" "}
              <span className="text-gray-200">describe the look you want</span>{" "}
              and let the AI copilot grade it — every edit renders in real time
              on the GPU. Export the result as a ready-to-install Adobe Lightroom{" "}
              <span className="font-mono text-amber-200/90">.xmp</span> preset,
              or save your images and looks to your library.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {HEADER_BADGES.map((b) => (
                <span
                  key={b}
                  className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-black/30 px-2.5 py-1 text-[11px] text-gray-400"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-neon/70" />
                  {b}
                </span>
              ))}
            </div>
          </div>

          {/* Library entry point — opens the slide-over gallery of past edits. */}
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="mt-0.5 flex shrink-0 items-center gap-2 rounded-xl border border-edge bg-black/30 px-3 py-2 text-sm font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
            Library
          </button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.8fr_0.9fr]">
        {/* LEFT: ingestion + live preview + analysis. Sticky so the photo
            stays in view while scrolling the controls on the right. */}
        <section className="space-y-6 lg:sticky lg:top-6 lg:self-start">

          <div className="rounded-2xl border border-edge bg-panel/60 p-5">
            {!ingestion ? (
              <>
                <SectionTitle step="A" title="Ingest" />
                <div className="mt-4">
                  <UploadZone onFile={handleFile} disabled={phase === "ingesting"} />
                </div>
                {phase === "ingesting" && (
                  <p className="mt-3 animate-pulse text-xs text-neon">
                    Extracting preview & computing histogram…
                  </p>
                )}
              </>
            ) : (
              // Collapsed once an image is loaded, so the preview below gets
              // the vertical room instead of a full dropzone sitting idle.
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
                  <UploadZone onFile={handleFile} disabled={phase === "ingesting"} />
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
                    // In crop mode, render the full (rotated) frame so the
                    // overlay can select a region of it.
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

        {/* RIGHT: tabbed develop controls + AI copilot + export */}
        <section className="space-y-6">
          <div className="rounded-2xl border border-edge bg-panel/60 p-5">
            <div className="flex gap-1 overflow-x-auto rounded-lg bg-black/30 p-1">
              {TABS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  disabled={!hasImage}
                  onClick={() => setActiveTab(id)}
                  className={[
                    "flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40",
                    activeTab === id
                      ? "bg-neon text-black"
                      : "text-gray-400 hover:text-neon",
                  ].join(" ")}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-5">
              {activeTab === "develop" && (
                <div>
                  <DevelopPanel
                    settings={develop}
                    onLiveChange={liveDevelop}
                    onCommit={commitDevelop}
                    disabled={!hasImage}
                  />
                  <div className="mt-5 border-t border-edge pt-4">
                    <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">
                      Glow
                    </p>
                    <ToneSlider
                      label="Halo (Pro-Mist)"
                      value={effects.bloomAmount}
                      min={0}
                      max={100}
                      disabled={!hasImage}
                      onChange={(v) => liveEffects({ ...effects, bloomAmount: v })}
                      onCommit={(v) => commitEffects({ ...effects, bloomAmount: v })}
                    />
                    <p className="mt-2 text-[11px] leading-relaxed text-gray-600">
                      Heavenly, milky glow bleeding from extreme highlights. Baked into
                      the saved image, not the .xmp.
                    </p>
                  </div>
                </div>
              )}

              {activeTab === "grade" && (
                <ColorGradePanel
                  settings={develop}
                  onLiveChange={liveDevelop}
                  onCommit={commitDevelop}
                  disabled={!hasImage}
                />
              )}

              {activeTab === "mixer" && (
                <HslPanel
                  settings={develop}
                  onLiveChange={liveDevelop}
                  onCommit={commitDevelop}
                />
              )}

              {activeTab === "gradient" && (
                <GradientPanel
                  value={gradient}
                  onLiveChange={liveGradient}
                  onCommit={commitGradient}
                  disabled={!hasImage}
                />
              )}

              {activeTab === "curve" && (
                <CurveEditor
                  points={curvePoints}
                  onChange={setCurvePoints}
                  onCommit={commitCurve}
                  histogram={stats?.luminanceHistogram}
                  disabled={!hasImage}
                />
              )}

              {activeTab === "crop" && ingestion && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {ASPECT_PRESETS.map(({ label, ratio }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setAspectRatio(ratio);
                          commitCrop(
                            fitAspect(
                              ratio,
                              ingestion.preview.width / ingestion.preview.height,
                              crop.angle
                            )
                          );
                        }}
                        className={[
                          "rounded-full border px-3 py-1 text-[11px] transition",
                          aspectRatio === ratio
                            ? "border-neon bg-neon/15 text-neon"
                            : "border-edge text-gray-400 hover:border-neon/50 hover:text-neon",
                        ].join(" ")}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-[80px_1fr_48px] items-center gap-3">
                    <span className="text-xs text-gray-400">Straighten</span>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={0.5}
                      value={crop.angle}
                      onChange={(e) => setCrop({ ...crop, angle: Number(e.target.value) })}
                      onPointerUp={(e) =>
                        commitCrop({
                          ...crop,
                          angle: Number((e.target as HTMLInputElement).value),
                        })
                      }
                      className="tone-slider-input w-full appearance-none bg-transparent"
                      aria-label="Straighten angle"
                    />
                    <span className="text-right font-mono text-xs text-gray-100">
                      {crop.angle.toFixed(1)}°
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAspectRatio(null);
                      commitCrop(DEFAULT_CROP);
                    }}
                    className="text-[11px] text-gray-500 underline decoration-dotted hover:text-neon"
                  >
                    Reset crop & rotation
                  </button>
                </div>
              )}

              {activeTab === "presets" && (
                <div className="flex flex-col h-[500px]">
                  {activePreset && (
                    <div className="mb-4 rounded-xl border border-edge bg-black/20 p-4">
                      <ToneSlider
                        label={`Intensity (${presetIntensity}%)`}
                        min={0}
                        max={200}
                        value={presetIntensity}
                        onChange={(v) => {
                          setPresetIntensity(v);
                          const nextDev = interpolateDevelopSettings(DEFAULT_DEVELOP_SETTINGS, activePreset.develop, v);
                          setDevelop(nextDev);
                        }}
                        onCommit={(v) => {
                          setPresetIntensity(v);
                          const nextDev = interpolateDevelopSettings(DEFAULT_DEVELOP_SETTINGS, activePreset.develop, v);
                          setDevelop(nextDev);
                          pushHistory(snapshot({ develop: nextDev }));
                        }}
                      />
                    </div>
                  )}
                  <div className="space-y-5 overflow-y-auto scroll-slim flex-1 pr-2">
                    {customPresets.length > 0 && (
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-neon">My Presets</h3>
                          <span className="text-[10px] text-gray-600">saved on this device</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {customPresets.map((p) => (
                            <div
                              key={p.id}
                              className="group relative rounded-lg border border-edge bg-black/20 p-3 transition hover:border-neon/40 hover:bg-neon/5"
                            >
                              <button
                                type="button"
                                onClick={() => applyCustomPreset(p)}
                                className="block w-full text-left"
                              >
                                <span className="block truncate pr-5 text-xs font-semibold text-gray-200 transition group-hover:text-neon">
                                  {p.name}
                                </span>
                                <span className="mt-1 block text-[10px] leading-tight text-gray-500">
                                  {new Date(p.createdAt).toLocaleDateString()}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCustomPreset(p.id)}
                                title="Delete preset"
                                className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-gray-600 opacity-0 transition hover:bg-red-500/80 hover:text-white group-hover:opacity-100"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {PRESET_COLLECTIONS.map((collection) => (
                      <div key={collection.id}>
                        <h3 className="text-sm font-semibold text-neon mb-3">{collection.label}</h3>
                        <div className="grid grid-cols-2 gap-2">
                          {collection.presets.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setDevelop(p.settings);
                                if (p.curvePoints) setCurvePoints(p.curvePoints);
                                if (p.gradient) setGradient(p.gradient);
                                setPresetName(p.name);
                                const snap = snapshot({
                                  develop: p.settings,
                                  ...(p.curvePoints ? { curvePoints: p.curvePoints } : {}),
                                  ...(p.gradient ? { gradient: p.gradient } : {}),
                                });
                                pushHistory(snap);
                                setActivePreset(snap);
                                setPresetIntensity(100);
                              }}
                              className="group rounded-lg border border-edge bg-black/20 p-3 text-left transition hover:border-neon/40 hover:bg-neon/5"
                            >
                              <span className="block text-xs font-semibold text-gray-200 group-hover:text-neon transition">
                                {p.name}
                              </span>
                              <span className="mt-1 block text-[10px] text-gray-500 leading-tight">
                                {p.description}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === "copilot" && (
                <div className="flex h-[500px] flex-col">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-gray-200">Copilot Chat</h3>
                    <button
                      onClick={() => setShowCopilotSettings(!showCopilotSettings)}
                      className="text-gray-400 hover:text-white"
                      title="Copilot Settings"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
                        <path d="M8 4.754a3.246 3.246 0 1 0 0 6.492 3.246 3.246 0 0 0 0-6.492zM5.754 8a2.246 2.246 0 1 1 4.492 0 2.246 2.246 0 0 1-4.492 0z"/>
                        <path d="M9.796 1.343c-.527-1.79-3.065-1.79-3.592 0l-.094.319a.873.873 0 0 1-1.255.52l-.292-.16c-1.64-.892-3.433.902-2.54 2.541l.159.292a.873.873 0 0 1-.52 1.255l-.319.094c-1.79.527-1.79 3.065 0 3.592l.319.094a.873.873 0 0 1 .52 1.255l-.16.292c-.892 1.64.901 3.434 2.541 2.54l.292-.159a.873.873 0 0 1 1.255.52l.094.319c.527 1.79 3.065 1.79 3.592 0l.094-.319a.873.873 0 0 1 1.255-.52l.292.16c1.64.893 3.434-.902 2.54-2.541l-.159-.292a.873.873 0 0 1 .52-1.255l.319-.094c1.79-.527 1.79-3.065 0-3.592l-.319-.094a.873.873 0 0 1-.52-1.255l.16-.292c.893-1.64-.902-3.433-2.541-2.54l-.292.159a.873.873 0 0 1-1.255-.52l-.094-.319zm-2.633.283c.246-.835 1.428-.835 1.674 0l.094.319a1.873 1.873 0 0 0 2.693 1.115l.291-.16c.764-.415 1.6.42 1.184 1.185l-.159.292a1.873 1.873 0 0 0 1.116 2.692l.318.094c.835.246.835 1.428 0 1.674l-.319.094a1.873 1.873 0 0 0-1.115 2.693l.16.291c.415.764-.42 1.6-1.185 1.184l-.291-.159a1.873 1.873 0 0 0-2.693 1.116l-.094.318c-.246.835-1.428.835-1.674 0l-.094-.319a1.873 1.873 0 0 0-2.692-1.115l-.292.16c-.764.415-1.6-.42-1.184-1.185l.159-.291A1.873 1.873 0 0 0 1.945 8.93l-.319-.094c-.835-.246-.835-1.428 0-1.674l.319-.094A1.873 1.873 0 0 0 3.06 4.377l-.16-.292c-.415-.764.42-1.6 1.185-1.184l.292.159a1.873 1.873 0 0 0 2.692-1.115l.094-.319z"/>
                      </svg>
                    </button>
                  </div>

                  {showCopilotSettings ? (
                    <CopilotSettings
                      config={copilotConfig!}
                      onSave={handleSaveCopilotConfig}
                      onCancel={() => setShowCopilotSettings(false)}
                    />
                  ) : (
                    <>
                      <div className="flex-1 overflow-y-auto pr-2 scroll-slim space-y-3 mb-4">
                        {chatMessages.map((msg) => (
                          <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                            <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${msg.role === "user" ? "bg-neon text-black" : "bg-black/60 text-gray-200 border border-edge"}`}>
                              {msg.content}
                            </div>
                          </div>
                        ))}
                        {copilotBusy && (
                          <div className="flex justify-start">
                            <div className="max-w-[85%] rounded-xl px-3 py-2 text-sm bg-black/60 text-gray-400 border border-edge italic">
                              <Spinner /> Thinking...
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="mt-auto">
                        <textarea
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              handleCopilotChat();
                            }
                          }}
                          disabled={!hasImage || copilotBusy || !copilotConfig}
                          rows={2}
                          placeholder="Tell Copilot what you want..."
                          className="w-full resize-none rounded-lg border border-edge bg-black/40 px-3 py-2.5 text-sm text-gray-100 outline-none placeholder:text-gray-600 focus:border-neon/60 disabled:opacity-50"
                        />
                        <button
                          type="button"
                          onClick={handleCopilotChat}
                          disabled={!hasImage || copilotBusy || !chatInput.trim() || !copilotConfig}
                          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-neon px-4 py-2 text-sm font-semibold text-black transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Send
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {!hasImage && (
                <p className="text-center text-xs text-gray-600">
                  Load an image first to enable editing.
                </p>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-300">
              {error}
            </div>
          )}

          {hasImage && xmp && (
            <div className="rounded-2xl border border-edge bg-panel/60 p-5">
              <div className="flex items-center justify-between gap-2">
                <SectionTitle step="Export" title="Save & preset" />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={undo}
                    disabled={!canUndo}
                    title="Undo"
                    className="rounded-lg border border-edge px-2.5 py-1.5 text-xs font-semibold text-gray-400 transition hover:border-neon/50 hover:text-neon disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    ↶ Undo
                  </button>
                  <button
                    type="button"
                    onClick={redo}
                    disabled={!canRedo}
                    title="Redo"
                    className="rounded-lg border border-edge px-2.5 py-1.5 text-xs font-semibold text-gray-400 transition hover:border-neon/50 hover:text-neon disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    ↷ Redo
                  </button>
                  <button
                    type="button"
                    onClick={resetEdits}
                    disabled={!canUndo && !canRedo}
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
                  <button
                    type="button"
                    onClick={() => handleSaveImage("png")}
                    className="flex-1 px-2 py-2 text-xs font-bold transition hover:bg-amber-400"
                  >
                    PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveImage("jpeg")}
                    className="flex-1 border-l border-black/10 px-2 py-2 text-xs font-bold transition hover:bg-amber-400"
                  >
                    JPG
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveImage("webp")}
                    className="flex-1 border-l border-black/10 px-2 py-2 text-xs font-bold transition hover:bg-amber-400"
                  >
                    WEBP
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="rounded-lg border border-neon/60 bg-neon/10 px-3.5 py-2 text-sm font-semibold text-neon transition hover:bg-neon/20"
                >
                  Download .xmp
                </button>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleSaveToLibrary}
                  title="Cache this image + its edit in your library"
                  className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-xs font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon"
                >
                  {currentLibraryId ? "Update library" : "Save to library"}
                </button>
                <button
                  type="button"
                  onClick={handleSavePreset}
                  title="Save this look to My Presets"
                  className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-xs font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon"
                >
                  Save preset
                </button>
                <button
                  type="button"
                  onClick={handleCopyXmp}
                  title="Copy the .xmp preset text to your clipboard"
                  className="rounded-lg border border-edge bg-black/20 px-2 py-2 text-xs font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon"
                >
                  Copy .xmp
                </button>
              </div>

              {!share && (
                <button
                  type="button"
                  onClick={handleShareNow}
                  className="mt-3 text-xs text-gray-500 underline decoration-dotted hover:text-neon"
                >
                  Generate QR to send to phone
                </button>
              )}

              {share && (
                <div className="mt-5 rounded-xl border border-edge bg-black/30 p-4">
                  <QrShare
                    url={share.url}
                    expiresInSeconds={share.expiresInSeconds}
                  />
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
          )}
        </section>
      </div>

      <footer className="mt-14 border-t border-edge pt-6 text-center text-xs text-gray-600">
        Ingestion, pixel analysis, and live rendering run in your browser via
        WebGL2. When you use the AI copilot, a downscaled preview plus your
        instruction are sent to the model provider you configure.
      </footer>

      <LibraryDrawer
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        onOpenEntry={handleOpenLibraryEntry}
        refreshKey={libraryVersion}
        activeId={currentLibraryId}
      />

      {notice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
          <div className="pointer-events-auto rounded-full border border-neon/40 bg-panel/95 px-4 py-2 text-sm font-medium text-neon shadow-lg backdrop-blur">
            {notice}
          </div>
        </div>
      )}
    </main>
  );
}

function SectionTitle({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-6 min-w-6 items-center justify-center rounded-md border border-edge bg-black/40 px-1.5 font-mono text-[11px] text-neon">
        {step}
      </span>
      <h2 className="text-sm font-semibold text-gray-200">{title}</h2>
    </div>
  );
}

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8V0C5.4 0 0 5.4 0 12h4z"
      />
    </svg>
  );
}
