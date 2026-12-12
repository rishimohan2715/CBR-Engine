"use client";

import { create } from "zustand";
import {
  DEFAULT_CROP,
  DEFAULT_CURVE_POINTS,
  DEFAULT_DEVELOP_SETTINGS,
  DEFAULT_EFFECTS,
  DEFAULT_GRADIENT_MAP,
} from "./defaults";
import { loadCopilotConfig, saveCopilotConfig } from "./storage";
import { loadCustomPresets, saveCustomPreset, deleteCustomPreset as deletePreset } from "./customPresets";
import type {
  ChatMessage,
  CopilotConfig,
  CropState,
  CurvePoint,
  DevelopSettings,
  EffectSettings,
  GradientMapState,
  ImageStatistics,
  IngestionResult,
  ShareSuccess,
} from "./types";
import type { CustomPreset } from "./customPresets";
import type { LocalAdjustment } from "./masking/types";
import type { MaskToolKind } from "./masking/tools";
import type { MaskComponent } from "./masking/compose";

export interface MaskingState {
  components: MaskComponent[];
  selectedId: string | null;
  mode: "say" | MaskToolKind;
  adjustment: LocalAdjustment;
  showOverlay: boolean;
  overlayColor: "teal" | "red" | "white";
  brushRadius: number;
  brushHardness: number;
  brushErase: boolean;
  phrase: string;
}

const INITIAL_MASKING: MaskingState = {
  components: [], selectedId: null, mode: "say",
  adjustment: { exposure: 0, tempShift: 0, saturation: 0, contrast: 0, strength: 1 },
  showOverlay: true, overlayColor: "teal", brushRadius: 0.12,
  brushHardness: 0.5, brushErase: false,
  phrase: "",
};

export type Phase = "idle" | "ingesting" | "ready";
export type EditTab = "develop" | "mixer" | "grade" | "gradient" | "curve" | "crop" | "local" | "presets" | "copilot";

export interface Snapshot {
  develop: DevelopSettings;
  curvePoints: CurvePoint[];
  crop: CropState;
  gradient: GradientMapState;
  effects: EffectSettings;
}

interface History {
  stack: Snapshot[];
  cursor: number;
}

export interface EditorState {
  // Phase
  phase: Phase;
  setPhase: (p: Phase) => void;

  // Ingestion
  ingestion: IngestionResult | null;
  setIngestion: (i: IngestionResult | null) => void;
  stats: ImageStatistics | null;
  setStats: (s: ImageStatistics | null) => void;

  // Develop settings
  develop: DevelopSettings;
  setDevelop: (d: DevelopSettings) => void;
  presetName: string;
  setPresetName: (n: string) => void;
  exportScale: number;
  setExportScale: (s: number) => void;
  rationale: string | null;
  setRationale: (r: string | null) => void;

  // Manual edit state
  curvePoints: CurvePoint[];
  setCurvePoints: (c: CurvePoint[]) => void;
  crop: CropState;
  setCrop: (c: CropState) => void;
  gradient: GradientMapState;
  setGradient: (g: GradientMapState) => void;
  effects: EffectSettings;
  masking: MaskingState;
  setMasking: (m: MaskingState | ((prev: MaskingState) => MaskingState)) => void;
  setEffects: (e: EffectSettings) => void;

  // Preset intensity
  activePreset: Snapshot | null;
  setActivePreset: (s: Snapshot | null) => void;
  presetIntensity: number;
  setPresetIntensity: (n: number) => void;

  // UI state
  aspectRatio: number | null;
  setAspectRatio: (r: number | null) => void;
  activeTab: EditTab;
  setActiveTab: (t: EditTab) => void;

  // History (undo/redo)
  history: History;
  canUndo: () => boolean;
  canRedo: () => boolean;
  pushHistory: (snap: Snapshot) => void;
  undo: () => void;
  redo: () => void;

  // Copilot
  chatInput: string;
  setChatInput: (s: string) => void;
  chatMessages: ChatMessage[];
  setChatMessages: (m: ChatMessage[]) => void;
  copilotBusy: boolean;
  setCopilotBusy: (b: boolean) => void;
  copilotConfig: CopilotConfig | null;
  setCopilotConfig: (c: CopilotConfig | null) => void;
  showCopilotSettings: boolean;
  setShowCopilotSettings: (b: boolean) => void;

  // Share / error / notice
  share: ShareSuccess | null;
  setShare: (s: ShareSuccess | null) => void;
  error: string | null;
  setError: (e: string | null) => void;
  notice: string | null;
  flashNotice: (msg: string) => void;

  // Library
  libraryOpen: boolean;
  setLibraryOpen: (b: boolean) => void;
  libraryVersion: number;
  bumpLibraryVersion: () => void;
  currentLibraryId: string | null;
  setCurrentLibraryId: (id: string | null) => void;
  customPresets: CustomPreset[];
  setCustomPresets: (p: CustomPreset[]) => void;

  // Computed helpers
  snapshot: (over?: Partial<Snapshot>) => Snapshot;
  applySnapshot: (snap: Snapshot) => void;

  // Reset for new file
  resetForNewFile: () => void;
  resetEdits: () => void;

  // Copilot config persistence
  saveCopilotConfig: (config: CopilotConfig) => void;

  // Custom presets
  saveCustomPreset: () => void;
  deleteCustomPreset: (id: string) => void;

  // Init (call once on mount)
  init: () => void;
}

const INITIAL_CHAT: ChatMessage[] = [
  {
    id: "init",
    role: "assistant",
    content:
      "Hey! Let's edit this photo. To help me dial in the perfect look, tell me:\n\n1. **What kind of edit?** (e.g., vintage, clean, cinematic, moody)\n2. **What overall mood?** (e.g., warm & nostalgic, cool & modern, dark & dramatic)\n3. **What color aesthetic?** (e.g., earthy tones, teal/orange, vibrant pops, faded matte shadows)\n\nJust answer these in one message and I'll generate the edit for you!",
  },
];

export const useEditorStore = create<EditorState>((set, get) => ({
  // Phase
  phase: "idle",
  setPhase: (p) => set({ phase: p }),

  // Ingestion
  ingestion: null,
  setIngestion: (i) => set({ ingestion: i }),
  stats: null,
  setStats: (s) => set({ stats: s }),

  // Develop
  develop: DEFAULT_DEVELOP_SETTINGS,
  setDevelop: (d) => set({ develop: d }),
  presetName: "Untitled Edit",
  setPresetName: (n) => set({ presetName: n }),
  exportScale: 1.0,
  setExportScale: (s) => set({ exportScale: s }),
  rationale: null,
  setRationale: (r) => set({ rationale: r }),

  // Manual edit
  curvePoints: DEFAULT_CURVE_POINTS,
  setCurvePoints: (c) => set({ curvePoints: c }),
  crop: DEFAULT_CROP,
  setCrop: (c) => set({ crop: c }),
  gradient: DEFAULT_GRADIENT_MAP,
  setGradient: (g) => set({ gradient: g }),
  effects: DEFAULT_EFFECTS,
  masking: INITIAL_MASKING,
  setMasking: (m) => set((s) => ({ masking: typeof m === "function" ? m(s.masking) : m })),
  setEffects: (e) => set({ effects: e }),

  // Preset intensity
  activePreset: null,
  setActivePreset: (s) => set({ activePreset: s }),
  presetIntensity: 100,
  setPresetIntensity: (n) => set({ presetIntensity: n }),

  // UI
  aspectRatio: null,
  setAspectRatio: (r) => set({ aspectRatio: r }),
  activeTab: "develop",
  setActiveTab: (t) => set({ activeTab: t }),

  // History
  history: { stack: [], cursor: -1 },
  canUndo: () => get().history.cursor > 0,
  canRedo: () => get().history.cursor < get().history.stack.length - 1,
  pushHistory: (snap) =>
    set((s) => {
      const stack = s.history.stack.slice(0, s.history.cursor + 1);
      stack.push(snap);
      return { history: { stack, cursor: stack.length - 1 } };
    }),
  undo: () =>
    set((s) => {
      if (s.history.cursor <= 0) return s;
      const cursor = s.history.cursor - 1;
      const snap = s.history.stack[cursor]!;
      return {
        history: { ...s.history, cursor },
        develop: snap.develop,
        curvePoints: snap.curvePoints,
        crop: snap.crop,
        gradient: snap.gradient,
        effects: snap.effects,
      };
    }),
  redo: () =>
    set((s) => {
      if (s.history.cursor >= s.history.stack.length - 1) return s;
      const cursor = s.history.cursor + 1;
      const snap = s.history.stack[cursor]!;
      return {
        history: { ...s.history, cursor },
        develop: snap.develop,
        curvePoints: snap.curvePoints,
        crop: snap.crop,
        gradient: snap.gradient,
        effects: snap.effects,
      };
    }),

  // Copilot
  chatInput: "",
  setChatInput: (s) => set({ chatInput: s }),
  chatMessages: INITIAL_CHAT,
  setChatMessages: (m) => set({ chatMessages: m }),
  copilotBusy: false,
  setCopilotBusy: (b) => set({ copilotBusy: b }),
  copilotConfig: null,
  setCopilotConfig: (c) => set({ copilotConfig: c }),
  showCopilotSettings: false,
  setShowCopilotSettings: (b) => set({ showCopilotSettings: b }),

  // Share / error / notice
  share: null,
  setShare: (s) => set({ share: s }),
  error: null,
  setError: (e) => set({ error: e }),
  notice: null,
  flashNotice: (msg) => {
    set({ notice: msg });
    window.setTimeout(() => {
      const current = get().notice;
      if (current === msg) set({ notice: null });
    }, 2600);
  },

  // Library
  libraryOpen: false,
  setLibraryOpen: (b) => set({ libraryOpen: b }),
  libraryVersion: 0,
  bumpLibraryVersion: () => set((s) => ({ libraryVersion: s.libraryVersion + 1 })),
  currentLibraryId: null,
  setCurrentLibraryId: (id) => set({ currentLibraryId: id }),
  customPresets: [],
  setCustomPresets: (p) => set({ customPresets: p }),

  // Helpers
  snapshot: (over) => {
    const s = get();
    return {
      develop: s.develop,
      curvePoints: s.curvePoints,
      crop: s.crop,
      gradient: s.gradient,
      effects: s.effects,
      ...over,
    };
  },
  applySnapshot: (snap) =>
    set({
      develop: snap.develop,
      curvePoints: snap.curvePoints,
      crop: snap.crop,
      gradient: snap.gradient,
      effects: snap.effects,
    }),

  resetForNewFile: () =>
    set({
      error: null,
      share: null,
      stats: null,
      ingestion: null,
      develop: DEFAULT_DEVELOP_SETTINGS,
      presetName: "Untitled Edit",
      rationale: null,
      curvePoints: DEFAULT_CURVE_POINTS,
      crop: DEFAULT_CROP,
      gradient: DEFAULT_GRADIENT_MAP,
      effects: DEFAULT_EFFECTS,
      activeTab: "develop",
      masking: INITIAL_MASKING,
      aspectRatio: null,
      history: { stack: [], cursor: -1 },
      currentLibraryId: null,
      activePreset: null,
      presetIntensity: 100,
      phase: "ingesting",
    }),

  resetEdits: () => {
    const snap: Snapshot = {
      develop: DEFAULT_DEVELOP_SETTINGS,
      curvePoints: DEFAULT_CURVE_POINTS,
      crop: DEFAULT_CROP,
      gradient: DEFAULT_GRADIENT_MAP,
      effects: DEFAULT_EFFECTS,
    };
    const s = get();
    const stack = s.history.stack.slice(0, s.history.cursor + 1);
    stack.push(snap);
    set({
      ...snap,
      aspectRatio: null,
      history: { stack, cursor: stack.length - 1 },
    });
  },

  saveCopilotConfig: (config) => {
    set({ copilotConfig: config, showCopilotSettings: false });
    saveCopilotConfig(config);
  },

  saveCustomPreset: () => {
    const s = get();
    const list = saveCustomPreset({
      name: s.presetName,
      develop: s.develop,
      curvePoints: s.curvePoints,
      gradient: s.gradient,
    });
    set({ customPresets: list });
    s.flashNotice(`Saved "${s.presetName.trim() || "Untitled preset"}" to My Presets`);
  },

  deleteCustomPreset: (id) => {
    set({ customPresets: deletePreset(id) });
  },

  init: () => {
    set({
      copilotConfig: loadCopilotConfig(),
      customPresets: loadCustomPresets(),
      chatMessages: [...INITIAL_CHAT],
    });
  },
}));
