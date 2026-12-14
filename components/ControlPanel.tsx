"use client";

import DevelopPanel from "@/components/DevelopPanel";
import ColorGradePanel from "@/components/ColorGradePanel";
import GradientPanel from "@/components/GradientPanel";
import CurveEditor from "@/components/CurveEditor";
import HslPanel from "@/components/HslPanel";
import ToneSlider from "@/components/ToneSlider";
import { ASPECT_PRESETS, fitAspect } from "@/components/CropTool";
import CopilotSettings from "@/components/CopilotSettings";
import MaskingPanel from "@/components/MaskingPanel";
import { PRESET_COLLECTIONS } from "@/lib/presets";
import { DEFAULT_CROP, DEFAULT_DEVELOP_SETTINGS } from "@/lib/defaults";
import { useEditorStore, type EditTab, type Snapshot } from "@/lib/store";
import type { DevelopSettings, EffectSettings, GradientMapState, CurvePoint, CropState } from "@/lib/types";

const TABS: Array<{ id: EditTab; label: string }> = [
  { id: "develop", label: "Develop" },
  { id: "mixer", label: "Mixer" },
  { id: "grade", label: "Color" },
  { id: "gradient", label: "Gradient" },
  { id: "curve", label: "Curve" },
  { id: "crop", label: "Crop" },
  { id: "local", label: "Masks" },
  { id: "presets", label: "Presets" },
  { id: "copilot", label: "Copilot" },
];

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

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.4 0 0 5.4 0 12h4z" />
    </svg>
  );
}

interface Props {
  onCopilotChat: () => void;
}

export default function ControlPanel({ onCopilotChat }: Props) {
  const phase = useEditorStore((s) => s.phase);
  const ingestion = useEditorStore((s) => s.ingestion);
  const stats = useEditorStore((s) => s.stats);
  const develop = useEditorStore((s) => s.develop);
  const setDevelop = useEditorStore((s) => s.setDevelop);
  const curvePoints = useEditorStore((s) => s.curvePoints);
  const setCurvePoints = useEditorStore((s) => s.setCurvePoints);
  const crop = useEditorStore((s) => s.crop);
  const setCrop = useEditorStore((s) => s.setCrop);
  const gradient = useEditorStore((s) => s.gradient);
  const setGradient = useEditorStore((s) => s.setGradient);
  const effects = useEditorStore((s) => s.effects);
  const setEffects = useEditorStore((s) => s.setEffects);
  const activeTab = useEditorStore((s) => s.activeTab);
  const setActiveTab = useEditorStore((s) => s.setActiveTab);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const pushHistory = useEditorStore((s) => s.pushHistory);
  const snapshot = useEditorStore((s) => s.snapshot);
  const setPresetName = useEditorStore((s) => s.setPresetName);
  const activePreset = useEditorStore((s) => s.activePreset);
  const setActivePreset = useEditorStore((s) => s.setActivePreset);
  const presetIntensity = useEditorStore((s) => s.presetIntensity);
  const setPresetIntensity = useEditorStore((s) => s.setPresetIntensity);
  const customPresets = useEditorStore((s) => s.customPresets);
  const deleteCustomPreset = useEditorStore((s) => s.deleteCustomPreset);

  const chatInput = useEditorStore((s) => s.chatInput);
  const setChatInput = useEditorStore((s) => s.setChatInput);
  const chatMessages = useEditorStore((s) => s.chatMessages);
  const copilotBusy = useEditorStore((s) => s.copilotBusy);
  const copilotConfig = useEditorStore((s) => s.copilotConfig);
  const showCopilotSettings = useEditorStore((s) => s.showCopilotSettings);
  const setShowCopilotSettings = useEditorStore((s) => s.setShowCopilotSettings);
  const saveCopilotConfigAction = useEditorStore((s) => s.saveCopilotConfig);

  const hasImage = phase === "ready" && Boolean(ingestion && stats);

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
  const updateCrop = (key: keyof CropState, value: number, commit = false) => {
    const next = { ...crop, [key]: value };
    setCrop(next);
    if (commit) pushHistory(snapshot({ crop: next }));
  };
  const rotateImage = (direction: -1 | 1) => {
    const rotation = ((((crop.rotation ?? 0) + direction * 90) % 360) + 360) % 360 as 0 | 90 | 180 | 270;
    commitCrop({ ...crop, rotation });
    if (aspectRatio !== null) setAspectRatio(1 / aspectRatio);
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

  const applyBuiltinPreset = (p: { settings: DevelopSettings; curvePoints?: CurvePoint[]; gradient?: GradientMapState; name: string }) => {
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
  };

  const applyCustomPreset = (p: { develop: DevelopSettings; curvePoints?: CurvePoint[]; gradient?: GradientMapState; name: string }) => {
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
  };

  return (
    <div className="rounded-2xl border border-edge bg-panel/60 p-3 sm:p-5">
      <div className="mobile-control-tabs flex snap-x snap-mandatory gap-1 overflow-x-auto touch-pan-x rounded-lg bg-black/30 p-1 scroll-slim">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            disabled={!hasImage}
            onClick={() => setActiveTab(id)}
            className={[
              "shrink-0 snap-start whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 sm:flex-1 sm:py-1.5",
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
        {activeTab === "local" && <MaskingPanel />}
        {activeTab === "develop" && (
          <div>
            <DevelopPanel
              settings={develop}
              onLiveChange={liveDevelop}
              onCommit={commitDevelop}
              disabled={!hasImage}
            />
            <div className="mt-5 border-t border-edge pt-4 space-y-4">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">Glow &amp; Halation</p>
              <ToneSlider
                label="Halo (Pro-Mist)"
                value={effects.bloomAmount}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, bloomAmount: v })}
                onCommit={(v) => commitEffects({ ...effects, bloomAmount: v })}
              />
              <ToneSlider
                label="Film Halation"
                value={effects.halationAmount}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, halationAmount: v })}
                onCommit={(v) => commitEffects({ ...effects, halationAmount: v })}
              />
              {effects.halationAmount > 0 && (
                <ToneSlider
                  label="Halation Hue"
                  value={effects.halationHue}
                  min={0}
                  max={359}
                  disabled={!hasImage}
                  onChange={(v) => liveEffects({ ...effects, halationHue: v })}
                  onCommit={(v) => commitEffects({ ...effects, halationHue: v })}
                />
              )}
              <p className="text-[11px] leading-relaxed text-gray-600">
                Warm glow from bright highlights — the signature look of real film.
              </p>
            </div>
            <div className="mt-5 border-t border-edge pt-4 space-y-4">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">Lens Flare</p>
              <ToneSlider
                label="Flare Intensity"
                value={effects.flareIntensity}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, flareIntensity: v })}
                onCommit={(v) => commitEffects({ ...effects, flareIntensity: v })}
              />
              {effects.flareIntensity > 0 && (
                <>
                  <ToneSlider
                    label="Ghosts"
                    value={effects.flareGhosts}
                    min={1}
                    max={8}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareGhosts: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareGhosts: v })}
                  />
                  <ToneSlider
                    label="Chromatic Shift"
                    value={effects.flareChroma}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareChroma: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareChroma: v })}
                  />
                  <ToneSlider
                    label="Anamorphic Streak"
                    value={effects.flareStreak}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareStreak: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareStreak: v })}
                  />
                  <ToneSlider
                    label="Streak Angle"
                    value={effects.flareAngle}
                    min={-180}
                    max={180}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareAngle: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareAngle: v })}
                  />
                  <ToneSlider
                    label="Threshold"
                    value={effects.flareThreshold}
                    min={10}
                    max={95}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareThreshold: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareThreshold: v })}
                  />
                  <ToneSlider
                    label="Halo Size"
                    value={effects.flareHaloSize}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareHaloSize: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareHaloSize: v })}
                  />
                  <ToneSlider
                    label="Ghost Dispersal"
                    value={effects.flareDispersal}
                    min={5}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareDispersal: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareDispersal: v })}
                  />
                  <ToneSlider
                    label="Starburst"
                    value={effects.flareStarburst}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, flareStarburst: v })}
                    onCommit={(v) => commitEffects({ ...effects, flareStarburst: v })}
                  />
                </>
              )}
              <p className="text-[11px] leading-relaxed text-gray-600">
                Screen-space lens flare with ghost images, anamorphic streaks, and diffraction starburst. Baked into the saved image, not the .xmp.
              </p>
            </div>
            <div className="mt-5 border-t border-edge pt-4 space-y-4">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">Lens &amp; Film Artifacts</p>
              <ToneSlider
                label="Chromatic Aberration"
                value={effects.caAmount}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, caAmount: v })}
                onCommit={(v) => commitEffects({ ...effects, caAmount: v })}
              />
              <ToneSlider
                label="Bleach Bypass"
                value={effects.bleachAmount}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, bleachAmount: v })}
                onCommit={(v) => commitEffects({ ...effects, bleachAmount: v })}
              />
              <ToneSlider
                label="Corner Softness"
                value={effects.cornerSoftness}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, cornerSoftness: v })}
                onCommit={(v) => commitEffects({ ...effects, cornerSoftness: v })}
              />
              <ToneSlider
                label="Dust &amp; Scratches"
                value={effects.dustAmount}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, dustAmount: v })}
                onCommit={(v) => commitEffects({ ...effects, dustAmount: v })}
              />
              {effects.dustAmount > 0 && (
                <>
                  <ToneSlider
                    label="Dust Density"
                    value={effects.dustDensity}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, dustDensity: v })}
                    onCommit={(v) => commitEffects({ ...effects, dustDensity: v })}
                  />
                  <ToneSlider
                    label="Scratch Density"
                    value={effects.scratchDensity}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, scratchDensity: v })}
                    onCommit={(v) => commitEffects({ ...effects, scratchDensity: v })}
                  />
                  <ToneSlider
                    label="Randomize"
                    value={effects.dustSeed}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, dustSeed: v })}
                    onCommit={(v) => commitEffects({ ...effects, dustSeed: v })}
                  />
                </>
              )}
              <ToneSlider
                label="Light Leak"
                value={effects.leakAmount}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, leakAmount: v })}
                onCommit={(v) => commitEffects({ ...effects, leakAmount: v })}
              />
              {effects.leakAmount > 0 && (
                <>
                  <ToneSlider
                    label="Leak Angle"
                    value={effects.leakAngle}
                    min={-180}
                    max={180}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, leakAngle: v })}
                    onCommit={(v) => commitEffects({ ...effects, leakAngle: v })}
                  />
                  <ToneSlider
                    label="Leak Hue"
                    value={effects.leakHue}
                    min={0}
                    max={359}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, leakHue: v })}
                    onCommit={(v) => commitEffects({ ...effects, leakHue: v })}
                  />
                </>
              )}
            </div>
            <div className="mt-5 border-t border-edge pt-4 space-y-4">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">Film Processing</p>
              <ToneSlider
                label="Cross-Processing"
                value={effects.crossProcess}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, crossProcess: v })}
                onCommit={(v) => commitEffects({ ...effects, crossProcess: v })}
              />
              <ToneSlider
                label="Film Fading"
                value={effects.filmFade}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, filmFade: v })}
                onCommit={(v) => commitEffects({ ...effects, filmFade: v })}
              />
              <ToneSlider
                label="Pro-Mist Filter"
                value={effects.proMist}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, proMist: v })}
                onCommit={(v) => commitEffects({ ...effects, proMist: v })}
              />
              <p className="text-[11px] leading-relaxed text-gray-600">
                Cross-processing simulates E-6 slide film in C-41 chemistry. Film fading ages the negative. Pro-Mist adds the dreamy Tiffen diffusion look.
              </p>
            </div>
            <div className="mt-5 border-t border-edge pt-4 space-y-4">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">Lens &amp; Gate</p>
              <ToneSlider
                label="Barrel Distortion"
                value={effects.barrelDistortion}
                min={-100}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, barrelDistortion: v })}
                onCommit={(v) => commitEffects({ ...effects, barrelDistortion: v })}
              />
              <ToneSlider
                label="Gate Weave"
                value={effects.gateWeave}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, gateWeave: v })}
                onCommit={(v) => commitEffects({ ...effects, gateWeave: v })}
              />
              <ToneSlider
                label="Film Border"
                value={effects.filmBorder}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, filmBorder: v })}
                onCommit={(v) => commitEffects({ ...effects, filmBorder: v })}
              />
              <p className="text-[11px] leading-relaxed text-gray-600">
                Barrel distortion bows the image like a vintage lens (negative = pincushion). Gate weave adds projector jitter. Film border shows the negative rebate with sprocket holes.
              </p>
            </div>
            <div className="mt-5 border-t border-edge pt-4 space-y-4">
              <p className="mb-3 text-[11px] uppercase tracking-wide text-gray-500">CRT Monitor</p>
              <ToneSlider
                label="CRT Mode"
                value={effects.crtAmount}
                min={0}
                max={100}
                disabled={!hasImage}
                onChange={(v) => liveEffects({ ...effects, crtAmount: v })}
                onCommit={(v) => commitEffects({ ...effects, crtAmount: v })}
              />
              {effects.crtAmount > 0 && (
                <>
                  <ToneSlider
                    label="Scanlines"
                    value={effects.crtScanlines}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, crtScanlines: v })}
                    onCommit={(v) => commitEffects({ ...effects, crtScanlines: v })}
                  />
                  <ToneSlider
                    label="Line Count"
                    value={effects.crtLines}
                    min={40}
                    max={360}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, crtLines: v })}
                    onCommit={(v) => commitEffects({ ...effects, crtLines: v })}
                  />
                  <div className="flex items-center gap-2">
                    <span className="w-[120px] shrink-0 text-[11px] text-gray-400">Scan Direction</span>
                    {(["Horizontal", "Vertical"] as const).map((name, mode) => (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={effects.crtScanMode === mode}
                        disabled={!hasImage}
                        onClick={() => commitEffects({ ...effects, crtScanMode: mode })}
                        className={`rounded-md border px-2.5 py-1 text-[11px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 disabled:opacity-40 ${
                          effects.crtScanMode === mode
                            ? "border-amber-400 bg-amber-400/15 text-amber-300"
                            : "border-edge text-gray-400 hover:text-gray-200"
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <ToneSlider
                    label="Phosphor Mask"
                    value={effects.crtMask}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, crtMask: v })}
                    onCommit={(v) => commitEffects({ ...effects, crtMask: v })}
                  />
                  <ToneSlider
                    label="Screen Curve"
                    value={effects.crtCurve}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, crtCurve: v })}
                    onCommit={(v) => commitEffects({ ...effects, crtCurve: v })}
                  />
                  <ToneSlider
                    label="Phosphor Glow"
                    value={effects.crtGlow}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, crtGlow: v })}
                    onCommit={(v) => commitEffects({ ...effects, crtGlow: v })}
                  />
                  <ToneSlider
                    label="Static"
                    value={effects.crtNoise}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, crtNoise: v })}
                    onCommit={(v) => commitEffects({ ...effects, crtNoise: v })}
                  />
                  <ToneSlider
                    label="Roll Bar"
                    value={effects.crtRoll}
                    min={0}
                    max={100}
                    disabled={!hasImage}
                    onChange={(v) => liveEffects({ ...effects, crtRoll: v })}
                    onCommit={(v) => commitEffects({ ...effects, crtRoll: v })}
                  />
                </>
              )}
              <p className="text-[11px] leading-relaxed text-gray-600">
                Scanlines, RGB phosphor stripes, a curved glass edge, glow, static and a rolling bar. The bar moves with the Randomize seed.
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
          <HslPanel settings={develop} onLiveChange={liveDevelop} onCommit={commitDevelop} />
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
                      {
                        ...fitAspect(
                          ratio,
                          ingestion.preview.width / ingestion.preview.height,
                          crop.angle,
                          crop.rotation
                        ),
                        rotation: crop.rotation,
                        perspectiveVertical: crop.perspectiveVertical,
                        perspectiveHorizontal: crop.perspectiveHorizontal,
                        perspectiveAspect: crop.perspectiveAspect,
                        perspectiveScale: crop.perspectiveScale,
                        perspectiveX: crop.perspectiveX,
                        perspectiveY: crop.perspectiveY,
                      }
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
                onPointerUp={(e) => commitCrop({ ...crop, angle: Number((e.target as HTMLInputElement).value) })}
                className="tone-slider-input w-full appearance-none bg-transparent"
                aria-label="Straighten angle"
              />
              <span className="text-right font-mono text-xs text-gray-100">
                {crop.angle.toFixed(1)}&deg;
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => rotateImage(-1)}
                aria-label="Rotate image counterclockwise 90 degrees"
                className="min-h-11 rounded-md border border-edge px-4 py-2 text-xs text-gray-300 transition hover:border-neon/60 hover:text-neon"
              >
                ↶ Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => rotateImage(1)}
                aria-label="Rotate image clockwise 90 degrees"
                className="min-h-11 rounded-md border border-edge px-4 py-2 text-xs text-gray-300 transition hover:border-neon/60 hover:text-neon"
              >
                ↷ Rotate 90°
              </button>
            </div>
            <div className="space-y-3 border-t border-edge pt-4">
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-400">Perspective</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-gray-600">
                  Correct converging edges, then adjust the frame to taste.
                </p>
              </div>
              <ToneSlider
                label="Vertical"
                min={-100}
                max={100}
                value={crop.perspectiveVertical ?? 0}
                onChange={(v) => updateCrop("perspectiveVertical", v)}
                onCommit={(v) => updateCrop("perspectiveVertical", v, true)}
              />
              <ToneSlider
                label="Horizontal"
                min={-100}
                max={100}
                value={crop.perspectiveHorizontal ?? 0}
                onChange={(v) => updateCrop("perspectiveHorizontal", v)}
                onCommit={(v) => updateCrop("perspectiveHorizontal", v, true)}
              />
              <ToneSlider
                label="Aspect"
                min={-100}
                max={100}
                value={crop.perspectiveAspect ?? 0}
                onChange={(v) => updateCrop("perspectiveAspect", v)}
                onCommit={(v) => updateCrop("perspectiveAspect", v, true)}
              />
              <ToneSlider
                label="Scale"
                min={50}
                max={150}
                value={crop.perspectiveScale ?? 100}
                onChange={(v) => updateCrop("perspectiveScale", v)}
                onCommit={(v) => updateCrop("perspectiveScale", v, true)}
              />
              <ToneSlider
                label="X Offset"
                min={-100}
                max={100}
                value={crop.perspectiveX ?? 0}
                onChange={(v) => updateCrop("perspectiveX", v)}
                onCommit={(v) => updateCrop("perspectiveX", v, true)}
              />
              <ToneSlider
                label="Y Offset"
                min={-100}
                max={100}
                value={crop.perspectiveY ?? 0}
                onChange={(v) => updateCrop("perspectiveY", v)}
                onCommit={(v) => updateCrop("perspectiveY", v, true)}
              />
              <button
                type="button"
                onClick={() => commitCrop({
                  ...crop,
                  perspectiveVertical: 0,
                  perspectiveHorizontal: 0,
                  perspectiveAspect: 0,
                  perspectiveScale: 100,
                  perspectiveX: 0,
                  perspectiveY: 0,
                })}
                className="text-[11px] text-gray-500 underline decoration-dotted hover:text-neon"
              >
                Reset perspective
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setAspectRatio(null);
                commitCrop(DEFAULT_CROP);
              }}
              className="text-[11px] text-gray-500 underline decoration-dotted hover:text-neon"
            >
              Reset crop &amp; geometry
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
                    setDevelop(interpolateDevelopSettings(DEFAULT_DEVELOP_SETTINGS, activePreset.develop, v));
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
                      <div key={p.id} className="group relative rounded-lg border border-edge bg-black/20 p-3 transition hover:border-neon/40 hover:bg-neon/5">
                        <button type="button" onClick={() => applyCustomPreset(p)} className="block w-full text-left">
                          <span className="block truncate pr-5 text-xs font-semibold text-gray-200 transition group-hover:text-neon">{p.name}</span>
                          <span className="mt-1 block text-[10px] leading-tight text-gray-500">{new Date(p.createdAt).toLocaleDateString()}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCustomPreset(p.id)}
                          title="Delete preset"
                          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-gray-600 opacity-0 transition hover:bg-red-500/80 hover:text-white group-hover:opacity-100"
                        >
                          &times;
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
                        onClick={() => applyBuiltinPreset(p)}
                        className="group rounded-lg border border-edge bg-black/20 p-3 text-left transition hover:border-neon/40 hover:bg-neon/5"
                      >
                        <span className="block text-xs font-semibold text-gray-200 group-hover:text-neon transition">{p.name}</span>
                        <span className="mt-1 block text-[10px] text-gray-500 leading-tight">{p.description}</span>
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
                onSave={saveCopilotConfigAction}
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
                        onCopilotChat();
                      }
                    }}
                    disabled={!hasImage || copilotBusy || !copilotConfig}
                    rows={2}
                    placeholder="Tell Copilot what you want..."
                    className="w-full resize-none rounded-lg border border-edge bg-black/40 px-3 py-2.5 text-sm text-gray-100 outline-none placeholder:text-gray-600 focus:border-neon/60 disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={onCopilotChat}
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
  );
}
