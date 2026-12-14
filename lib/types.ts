/**
 * Shared type contracts for the entire pipeline.
 *
 * Data flows: File -> CaptureMetadata + ImagePreview (Layer A)
 *                   -> ImageStatistics (Layer B)
 *                   -> PresetPayload (Layer C)
 *                   -> DevelopSettings (Layer D)
 *                   -> XMP string (Layer E)
 *                   -> Blob download (Layer F)
 */

// ---------------------------------------------------------------------------
// Layer A — Ingestion & metadata
// ---------------------------------------------------------------------------

/** Camera capture telemetry pulled from the file's EXIF headers. */
export interface CaptureMetadata {
  cameraModel: string | null;
  lens: string | null;
  iso: number | null;
  /** Aperture, stored as the raw f-number (e.g. 1.8 for f/1.8). */
  fNumber: number | null;
  /** Shutter speed in seconds (e.g. 0.008 for 1/125s). */
  exposureTime: number | null;
  /** Exposure compensation in EV stops. */
  exposureBias: number | null;
}

/** An extracted, canvas-ready preview image plus its source dimensions. */
export interface ImagePreview {
  /** Object URL for an <img>/ImageBitmap source. */
  bitmap: ImageBitmap;
  width: number;
  height: number;
  /** Retained for older saved sessions; new RAW imports always decode sensor pixels. */
  fromEmbeddedThumbnail: boolean;
}

/** Combined result of Layer A ingestion. */
export interface IngestionResult {
  fileName: string;
  fileSizeBytes: number;
  metadata: CaptureMetadata;
  preview: ImagePreview;
}

// ---------------------------------------------------------------------------
// Layer B — Pixel matrix statistics
// ---------------------------------------------------------------------------

/** Global RGB channel balance, each 0..1 (mean channel value / 255). */
export interface ChannelBalance {
  red: number;
  green: number;
  blue: number;
}

/** Derived pixel-matrix analytics from the 64x64 downsample. */
export interface ImageStatistics {
  /** Side length of the square downsample matrix (fixed at 64). */
  matrixSize: number;
  /** Total sampled pixels (matrixSize^2). */
  sampleCount: number;
  /** 256-bin luminance histogram; index = brightness bucket, value = pixel count. */
  luminanceHistogram: number[];
  /** Mean luminance across all samples, 0..255. */
  meanLuminance: number;
  /** Median luminance across all samples, 0..255. */
  medianLuminance: number;
  /** Fraction (0..1) of pixels clipped to pure black in the shadows. */
  shadowClipping: number;
  /** Fraction (0..1) of pixels clipped to pure white in the highlights. */
  highlightClipping: number;
  /** Global RGB channel balance. */
  channelBalance: ChannelBalance;
  /** Rough dynamic-range spread: (p95 luminance - p5 luminance) / 255, 0..1. */
  dynamicRange: number;
}

// ---------------------------------------------------------------------------
// Layer C — Fused payload
// ---------------------------------------------------------------------------

/** The full context bundle sent from the client to the API route. */
export interface PresetPayload {
  userPrompt: string;
  metadata: CaptureMetadata;
  statistics: ImageStatistics;
}

// ---------------------------------------------------------------------------
// Layer D — Model output (Adobe Camera Raw develop settings)
// ---------------------------------------------------------------------------

/**
 * Non-destructive develop adjustments predicted by the model.
 * Every field maps 1:1 to an Adobe Camera Raw `crs:` attribute.
 * Numerical ranges are enforced by the JSON schema in `lib/schema.ts`.
 */
export interface DevelopSettings {
  /** -4.0 .. 4.0 (EV). */
  exposure: number;
  /** -100 .. 100. */
  contrast: number;
  /** -100 .. 100. */
  highlights: number;
  /** -100 .. 100. */
  shadows: number;
  /** -100 .. 100. */
  whites: number;
  /** -100 .. 100. */
  blacks: number;
  /** 2000 .. 50000 (Kelvin). */
  temperature: number;
  /** -150 .. 150. */
  tint: number;
  /** -100 .. 100. */
  saturation: number;
  /** -100 .. 100. */
  vibrance: number;

  // --- Color grading wheels (Lightroom Color Grading panel) ---
  // Each region (shadows / midtones / highlights) is fully independent: its own
  // hue, saturation, luminance, plus its own Blending (how wide its tonal mask
  // is) and Balance (where along the luminance range its mask is centered).
  /** Shadows wheel hue angle, 0 .. 359 degrees. */
  shadowHue: number;
  /** Shadows wheel saturation, 0 .. 100. */
  shadowSat: number;
  /** Shadows wheel luminance, -100 .. 100. */
  shadowLum: number;
  /** Shared Color Grading blending value (stored per range for compatibility). */
  shadowBlending: number;
  /** Shared Color Grading balance value (stored per range for compatibility). */
  shadowBalance: number;
  /** Midtones wheel hue angle, 0 .. 359 degrees. */
  midtoneHue: number;
  /** Midtones wheel saturation, 0 .. 100. */
  midtoneSat: number;
  /** Midtones wheel luminance, -100 .. 100. */
  midtoneLum: number;
  /** Shared Color Grading blending value mirrored for each tonal range. */
  midtoneBlending: number;
  /** Shared Color Grading balance value mirrored for each tonal range. */
  midtoneBalance: number;
  /** Highlights wheel hue angle, 0 .. 359 degrees. */
  highlightHue: number;
  /** Highlights wheel saturation, 0 .. 100. */
  highlightSat: number;
  /** Highlights wheel luminance, -100 .. 100. */
  highlightLum: number;
  /** Shared Color Grading blending value mirrored for each tonal range. */
  highlightBlending: number;
  /** Shared Color Grading balance value mirrored for each tonal range. */
  highlightBalance: number;
  /** Global Color Grading hue, saturation, and luminance. */
  globalHue: number;
  globalSat: number;
  globalLum: number;

  // --- HSL Color Mixer (Lightroom HSL/Color panel) ---
  // Red
  hslRedHue: number;
  hslRedSat: number;
  hslRedLum: number;
  // Orange
  hslOrangeHue: number;
  hslOrangeSat: number;
  hslOrangeLum: number;
  // Yellow
  hslYellowHue: number;
  hslYellowSat: number;
  hslYellowLum: number;
  // Green
  hslGreenHue: number;
  hslGreenSat: number;
  hslGreenLum: number;
  // Aqua
  hslAquaHue: number;
  hslAquaSat: number;
  hslAquaLum: number;
  // Blue
  hslBlueHue: number;
  hslBlueSat: number;
  hslBlueLum: number;
  // Purple
  hslPurpleHue: number;
  hslPurpleSat: number;
  hslPurpleLum: number;
  // Magenta
  hslMagentaHue: number;
  hslMagentaSat: number;
  hslMagentaLum: number;

  // --- Presence / local contrast (Lightroom Effects/Presence panel) ---
  /** Fine-detail local contrast, -100 .. 100 (crs:Texture). */
  texture: number;
  /** Midtone local contrast, -100 .. 100 (crs:Clarity2012). */
  clarity: number;
  /** Haze removal / add, -100 .. 100 (crs:Dehaze). */
  dehaze: number;
  /** Post-crop vignette, -100 (dark) .. 100 (light) (crs:PostCropVignetteAmount). */
  vignetteAmount: number;
  /** Edge sharpening, 0 .. 150 (crs:Sharpness). Lightroom default 40; 0 is off. */
  sharpness: number;
  /** Luminance noise reduction, 0 .. 100 (crs:LuminanceSmoothing). */
  luminanceNR: number;
  /** Color noise reduction, 0 .. 100 (crs:ColorNoiseReduction). */
  colorNR: number;
  /** Film grain strength, 0 .. 100 (crs:GrainAmount). */
  grainAmount: number;
  /** Film grain particle size, 0 .. 100 (crs:GrainSize). Lightroom default 25. */
  grainSize: number;
  /** Film grain roughness / irregularity, 0 .. 100 (crs:GrainFrequency). Lightroom default 50. */
  grainRoughness: number;
}

// ---------------------------------------------------------------------------
// Creative "lab" effects — deliberate deviations from Lightroom (thermal maps,
// glitch/photomosh-style distortions). No Camera Raw equivalent, so these are
// NOT part of DevelopSettings, NOT sent to the AI, and NOT written to the XMP.
// They apply live in the WebGL preview and bake into the "Save image" PNG.
// ---------------------------------------------------------------------------

export interface EffectSettings {
  /** Soft glow bled from bright highlights, 0 .. 100. Reuses the clarity/texture blur pass. */
  bloomAmount: number;
  /** Film halation: warm red/orange glow bleeding from bright highlights, 0 .. 100. */
  halationAmount: number;
  /** Halation tint hue, 0 .. 359 degrees (default ~15, warm orange-red). */
  halationHue: number;
  /** Screen-space lens flare intensity, 0 .. 100. */
  flareIntensity: number;
  /** Rotation of the anamorphic streak axis, in degrees. */
  flareAngle: number;
  /** Number of lens flare ghosts, 1 .. 8. */
  flareGhosts: number;
  /** Chromatic aberration on flare ghosts, 0 .. 100. */
  flareChroma: number;
  /** Anamorphic streak strength, 0 .. 100 (horizontal-only streaks). */
  flareStreak: number;
  /** Brightness threshold for flare trigger, 0 .. 100 (lower = more highlights contribute). */
  flareThreshold: number;
  /** Chromatic halo ring size, 0 .. 100. */
  flareHaloSize: number;
  /** Ghost dispersal/spacing along the optical axis, 0 .. 100. */
  flareDispersal: number;
  /** Starburst pattern intensity (diffraction spikes), 0 .. 100. */
  flareStarburst: number;
  /** Lateral chromatic aberration: radial colour fringing, 0 .. 100. */
  caAmount: number;
  /** Light leak intensity: fog bleeding in from one frame edge, 0 .. 100. */
  leakAmount: number;
  /** Edge the light leak enters from, -180 .. 180 degrees. */
  leakAngle: number;
  /** Light leak hue, 0 .. 359 degrees (default ~25, warm amber). */
  leakHue: number;
  /** Bleach bypass: retained silver over the dye image, 0 .. 100. */
  bleachAmount: number;
  /** Field curvature: corner softness from a simple lens, 0 .. 100. */
  cornerSoftness: number;
  /** Dust specks and transport scratches on the negative, 0 .. 100. */
  dustAmount: number;
  /** Seed for randomizing dust/scratch pattern, 0 .. 100 (each integer is a different pattern). */
  dustSeed: number;
  /** Density of dust specks, 0 .. 100 (how many specks appear). */
  dustDensity: number;
  /** Density of transport scratches, 0 .. 100 (how many scratches appear). */
  scratchDensity: number;
  /** Cross-processing: E-6 slide film in C-41 chemistry look, 0 .. 100. */
  crossProcess: number;
  /** Pro-Mist diffusion filter: dreamy highlight softening, 0 .. 100. */
  proMist: number;
  /** Film border/rebate: show sprocket holes and frame edge, 0 .. 100. */
  filmBorder: number;
  /** Barrel distortion: vintage lens curvature, -100 .. 100 (negative = pincushion). */
  barrelDistortion: number;
  /** Film color fading: aged/expired film stock simulation, 0 .. 100. */
  filmFade: number;
  /** Gate weave: subtle frame position jitter from projector/scanner, 0 .. 100. */
  gateWeave: number;
  /** CRT monitor master strength, 0 .. 100 (0 = off). Scales the CRT sub-effects. */
  crtAmount: number;
  /** CRT scanline strength, 0 .. 100. */
  crtScanlines: number;
  /** CRT scanline direction: 0 = horizontal lines, 1 = vertical lines. Only one applies. */
  crtScanMode: number;
  /** CRT scanline count across the frame, 40 .. 360. */
  crtLines: number;
  /** CRT RGB phosphor stripe mask, 0 .. 100. */
  crtMask: number;
  /** CRT screen curvature, 0 .. 100. */
  crtCurve: number;
  /** CRT phosphor glow from highlights, 0 .. 100. */
  crtGlow: number;
  /** CRT static noise, 0 .. 100. */
  crtNoise: number;
  /** CRT rolling bar, 0 .. 100. */
  crtRoll: number;
}

/** A single stop in a user-authored gradient map, position 0..1 + sRGB color. */
export interface GradientMapStop {
  id?: string;
  t: number;
  rgb: [number, number, number];
}

/**
 * Photoshop-style gradient map: the image's luminance is remapped onto a color
 * gradient (dark tones -> the gradient's left color, bright tones -> its right).
 * A purely creative effect with no Camera Raw equivalent, so like EffectSettings
 * it bakes into the live preview + saved PNG but is NOT written to the XMP.
 */
export interface GradientMapState {
  /** Id of the active preset gradient (see lib/gradients.ts), or "custom". */
  preset: string;
  /** Blend strength over the original image, 0 (off) .. 100 (full map). */
  opacity: number;
  /** Preserve the original luminance instead of taking the gradient's. */
  preserveLuma: boolean;
  /** User-authored stops, used when preset === "custom". */
  customStops: GradientMapStop[];
}

// ---------------------------------------------------------------------------
// Manual-only edit state (tone curve, crop) — layered on the same live edit
// as DevelopSettings but NOT part of the AI schema: a small local model can't
// reliably emit 2D point arrays, so the copilot only drives the numeric
// settings while these stay hand-controlled. Both still land in the XMP.
// ---------------------------------------------------------------------------

/** One tone-curve control point in Lightroom's 0..255 input/output space. */
export interface CurvePoint {
  x: number;
  y: number;
}

/** Crop window in normalized source coordinates + straighten angle. */
export interface CropState {
  /** Left edge, 0..1 of source width. */
  x: number;
  /** Top edge, 0..1 of source height. */
  y: number;
  /** Width, 0..1 of source width. */
  w: number;
  /** Height, 0..1 of source height. */
  h: number;
  /** Straighten rotation in degrees, -45 .. 45. */
  angle: number;
  /** Quarter-turn orientation applied before straighten, one of 0/90/180/270. */
  rotation?: 0 | 90 | 180 | 270;
  /** Vertical keystone correction, Lightroom-style transform range -100..100. */
  perspectiveVertical?: number;
  /** Horizontal keystone correction, Lightroom-style transform range -100..100. */
  perspectiveHorizontal?: number;
  /** Transform aspect adjustment, -100..100. */
  perspectiveAspect?: number;
  /** Transform scale in percent; 100 is neutral. */
  perspectiveScale?: number;
  /** Horizontal transform offset, -100..100. */
  perspectiveX?: number;
  /** Vertical transform offset, -100..100. */
  perspectiveY?: number;
}

// ---------------------------------------------------------------------------

export type CopilotProvider = "openai" | "anthropic" | "ollama" | "gemini";

/**
 * Client-side copilot config — contains only the provider and model selection.
 * API keys are NEVER stored client-side; they live in server env vars only.
 */
export interface CopilotConfig {
  provider: CopilotProvider;
  model?: string;
}

export interface ChatMessage {
  id: string;
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Request body sent from client to /api/copilot-chat.
 * No API keys — the server reads those from its own environment.
 */
export interface CopilotChatRequest {
  provider: CopilotProvider;
  model?: string;
  messages: ChatMessage[];
  currentSettings: DevelopSettings;
  metadata: CaptureMetadata;
  statistics: ImageStatistics;
  imageThumb?: string;
}

/** Optional human-readable rationale returned alongside the numbers. */
export interface PresetResponse {
  settings: DevelopSettings;
  curvePoints?: CurvePoint[];
  gradient?: GradientMapState;
  /** Short model-authored explanation of the grading choices. */
  rationale: string;
  /** Suggested preset name for the .xmp file. */
  presetName: string;
}

// ---------------------------------------------------------------------------
// API envelope
// ---------------------------------------------------------------------------

export interface GeneratePresetSuccess {
  ok: true;
  data: PresetResponse;
}

export interface GeneratePresetError {
  ok: false;
  error: string;
}

export type GeneratePresetResult = GeneratePresetSuccess | GeneratePresetError;

// ---------------------------------------------------------------------------
// QR share envelope
// ---------------------------------------------------------------------------

/** POST /api/share request body: stash a generated XMP for phone pickup. */
export interface ShareRequest {
  fileName: string;
  xml: string;
}

export interface ShareSuccess {
  ok: true;
  /** LAN-reachable URL that downloads the .xmp (encode this as a QR code). */
  url: string;
  /** Seconds until the share link expires. */
  expiresInSeconds: number;
}

export interface ShareError {
  ok: false;
  error: string;
}

export type ShareResult = ShareSuccess | ShareError;

// ---------------------------------------------------------------------------
// AI copilot — edits the SAME live DevelopSettings state the manual controls
// (sliders, color wheels) edit, rather than blindly generating from scratch.
// ---------------------------------------------------------------------------

export interface CopilotRequest {
  /** The develop state as it currently stands (manual edits included). */
  currentSettings: DevelopSettings;
  /** Free-text adjustment instruction, e.g. "make the shadows greener". */
  instruction: string;
  metadata: CaptureMetadata;
  statistics: ImageStatistics;
}

export interface CopilotResponse {
  /** Full updated develop state — not a partial patch (see route for why). */
  settings: DevelopSettings;
  rationale: string;
  presetName: string;
}

export interface CopilotSuccess {
  ok: true;
  data: CopilotResponse;
}

export interface CopilotError {
  ok: false;
  error: string;
}

export type CopilotResult = CopilotSuccess | CopilotError;

// ---------------------------------------------------------------------------
// Prompt enhancement — expands a short user instruction into a vivid, specific
// photographic editing brief before it's handed to the copilot, so a small
// local model has concrete, actionable direction to work from.
// ---------------------------------------------------------------------------

export interface EnhanceRequest {
  /** The user's raw, possibly terse instruction. */
  instruction: string;
  /** Optional capture context so the enhanced brief can reference the scene. */
  metadata?: CaptureMetadata;
}

export interface EnhanceSuccess {
  ok: true;
  /** The rewritten, richer instruction. */
  prompt: string;
}

export interface EnhanceError {
  ok: false;
  error: string;
}

export type EnhanceResult = EnhanceSuccess | EnhanceError;
