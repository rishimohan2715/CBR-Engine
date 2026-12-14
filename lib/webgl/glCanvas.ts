"use client";

/**
 * Imperative WebGL2 lifecycle for the live develop-preview canvas.
 *
 * Multi-pass: when clarity/texture/dehaze are active, the source is first
 * blurred via two separable-Gaussian passes into ping-pong FBOs, then the
 * main pass samples both source and blur. The image texture is uploaded to
 * the GPU exactly once; only uniforms (and the tiny curve LUT) change per
 * frame, which keeps dragging smooth. `preserveDrawingBuffer` is on so the
 * canvas can be exported to a PNG at any time via `capture()`.
 */

import {
  BLUR_FRAGMENT,
  FLARE_COMPOSITE_FRAGMENT,
  FLARE_GHOSTS_FRAGMENT,
  FLARE_THRESHOLD_FRAGMENT,
  FRAGMENT_SHADER,
  VERTEX_SHADER,
} from "./shaders";
import { effectsToUniforms, settingsToUniforms } from "./uniforms";
import { DEFAULT_EFFECTS } from "../defaults";
import type { CropState, DevelopSettings, EffectSettings } from "../types";
import { perspectiveAspectFactor, perspectiveHomography, perspectiveScaleFactor } from "./geometry";
import { isLocalAdjustmentActive, type LocalAdjustment, type RegionMask } from "../masking/types";

export interface RenderFrame {
  settings: DevelopSettings;
  curveLut?: Uint8ClampedArray;
  crop?: CropState;
  effects?: EffectSettings;
  /** 256×1 RGBA gradient ramp for the gradient-map effect (undefined = none). */
  gradientLut?: Uint8Array;
  /** Gradient-map blend strength, 0..1 (0 disables it). */
  gradientMix?: number;
  /** Keep the scene luminance, take only the gradient's chroma. */
  gradientPreserveLuma?: boolean;
  mask?: RegionMask;
  localAdjustment?: LocalAdjustment;
  maskOverlay?: boolean;
  maskOverlayColor?: [number, number, number];
  /**
   * Render at the image's native size instead of the preview cap. Export needs
   * it so the saved file is full resolution; the zoom tool needs it so
   * pixel-peeping shows real detail rather than a magnified preview.
   */
  fullResolution?: boolean;
}

export interface EditorGL {
  loadTexture(bitmap: ImageBitmap): void;
  render(frame: RenderFrame): void;
  /** Export the current canvas contents as a PNG blob. */
  capture(type?: string, quality?: number): Promise<Blob>;
  dispose(): void;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to create WebGL shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const program = gl.createProgram();
  if (!program) throw new Error("Failed to create WebGL program.");
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${log}`);
  }
  return program;
}

const MAIN_UNIFORMS = [
  "u_image", "u_blur", "u_blurFine", "u_blurFlipY", "u_blurFineFlipY", "u_curveLut", "u_cropOrigin", "u_cropSize",
  "u_angle", "u_rotation", "u_srcAspect", "u_texel", "u_perspective", "u_perspectiveScale", "u_perspectiveOffset", "u_perspectiveAspect", "u_exposure", "u_contrast", "u_highlights",
  "u_shadows", "u_whites", "u_blacks", "u_wbGain", "u_saturation", "u_vibrance",
  "u_texture", "u_clarity", "u_dehaze", "u_sharpness", "u_lumaNR", "u_colorNR", "u_shadowHSL",
  "u_midtoneHSL", "u_highlightHSL", "u_globalHSL", "u_shadowBB", "u_midtoneBB", "u_highlightBB",
  "u_gradingActive", "u_gradientLut", "u_gradientMix", "u_gradientPreserveLuma",
  "u_hslRed", "u_hslOrange", "u_hslYellow", "u_hslGreen", "u_hslAqua",
  "u_hslBlue", "u_hslPurple", "u_hslMagenta", "u_hslMixerActive",
  "u_bloom", "u_vignette", "u_grain", "u_grainSize", "u_grainRoughness",
  "u_halation", "u_halationTint", "u_halo", "u_bloomTex", "u_glowFlipY",
  "u_ca", "u_leak", "u_leakAngle", "u_leakTint", "u_bleach",
  "u_cornerSoft", "u_dust", "u_dustSeed", "u_dustDensity", "u_scratchDensity",
  "u_crossProcess", "u_proMist", "u_filmBorder", "u_barrelDistortion", "u_filmFade", "u_gateWeave",
  "u_crtAmount", "u_crtScanlines", "u_crtVertical", "u_crtLines", "u_crtMask", "u_crtCurve", "u_crtGlow", "u_crtNoise", "u_crtRoll",
  "u_outAspect", "u_renderScale",
  "u_mask", "u_maskActive", "u_maskExposure", "u_maskTemp", "u_maskSat",
  "u_maskContrast", "u_maskStrength", "u_maskOverlay", "u_maskOverlayColor",
] as const;

const BROAD_SPREAD = 5.0; // large-radius blur: clarity / dehaze
const FINE_SPREAD = 1.5; // small-radius blur: texture / noise reduction

// Glow (bloom + halation) blurs run in their own small buffer. Two reasons:
// a radius expressed as a FRACTION of the image is resolution-independent, so
// the glow a user grades on a preview survives into a full-size export; and a
// wide blur carries no high-frequency detail, so computing it at full camera
// resolution costs a lot of memory and bandwidth for no visible gain.
// The buffer is deliberately small: the 9-tap kernel reaches four steps out,
// so a wide radius means a large step, and a large step on a high-resolution
// source combs over small highlights instead of blurring them. Downsampling
// first keeps the step within a texel or two of the buffer, which is what
// makes the result a smooth glow rather than a sparse sample.
// Longest side a preview render is allowed to reach. Export and the zoom tool
// bypass it via RenderFrame.fullResolution.
const PREVIEW_MAX_DIM = 2048;
const GLOW_MAX_DIM = 256;
const BLOOM_SPREAD_FRACTION = 0.016; // Pro-Mist diffusion: tighter
const HALO_SPREAD_FRACTION = 0.05; // film halation: wider

const FULL_FRAME: CropState = { x: 0, y: 0, w: 1, h: 1, angle: 0 };

/** Grayscale identity ramp, used when no gradient map is engaged. */
function identityGradient(): Uint8Array {
  const rgba = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    rgba[i * 4] = i;
    rgba[i * 4 + 1] = i;
    rgba[i * 4 + 2] = i;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

function lutToRgba(lut: Uint8ClampedArray | undefined): Uint8Array {
  const rgba = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const v = lut ? lut[i]! : i;
    rgba[i * 4] = v;
    rgba[i * 4 + 1] = v;
    rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

/** Create an RGBA texture sized w×h (used for the blur ping-pong targets). */
function makeColorTexture(gl: WebGL2RenderingContext, w: number, h: number): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error("Failed to create FBO texture.");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

export function createEditorGL(
  canvas: HTMLCanvasElement,
  onContextRestored?: () => void
): EditorGL {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: true, // required so capture()/toBlob sees the pixels
  });
  if (!gl) throw new Error("WebGL2 is not supported in this browser.");

  // GPU resets (driver crash, OS-level memory pressure, too many tabs sharing
  // the GPU) can invalidate the context at any time — without this, the canvas
  // would just go permanently black with no error. preventDefault() asks the
  // browser to attempt restoration instead of discarding it for good; the
  // restored handler asks the caller to fully recreate the EditorGL instance
  // (all GL objects below are invalid once the context is lost).
  const handleContextLost = (e: Event) => {
    e.preventDefault();
    disposed = true;
  };
  const handleContextRestored = () => {
    onContextRestored?.();
  };
  canvas.addEventListener("webglcontextlost", handleContextLost, false);
  canvas.addEventListener("webglcontextrestored", handleContextRestored, false);

  const mainProgram = linkProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
  const blurProgram = linkProgram(gl, VERTEX_SHADER, BLUR_FRAGMENT);
  const flareThreshProgram = linkProgram(gl, VERTEX_SHADER, FLARE_THRESHOLD_FRAGMENT);
  const flareGhostProgram = linkProgram(gl, VERTEX_SHADER, FLARE_GHOSTS_FRAGMENT);
  const flareCompositeProgram = linkProgram(gl, VERTEX_SHADER, FLARE_COMPOSITE_FRAGMENT);

  const mainU = new Map<string, WebGLUniformLocation | null>();
  for (const n of MAIN_UNIFORMS) mainU.set(n, gl.getUniformLocation(mainProgram, n));
  const mu = (n: (typeof MAIN_UNIFORMS)[number]) => mainU.get(n) ?? null;
  const blurSrc = gl.getUniformLocation(blurProgram, "u_src");
  const blurDir = gl.getUniformLocation(blurProgram, "u_dir");
  const blurFlipY = gl.getUniformLocation(blurProgram, "u_flipY");

  // Flare uniforms
  const ftSrc = gl.getUniformLocation(flareThreshProgram, "u_src");
  const ftThreshold = gl.getUniformLocation(flareThreshProgram, "u_threshold");
  const fgSrc = gl.getUniformLocation(flareGhostProgram, "u_src");
  const fgGhostCount = gl.getUniformLocation(flareGhostProgram, "u_ghostCount");
  const fgGhostDispersal = gl.getUniformLocation(flareGhostProgram, "u_ghostDispersal");
  const fgChromaShift = gl.getUniformLocation(flareGhostProgram, "u_chromaShift");
  const fgStreakAmount = gl.getUniformLocation(flareGhostProgram, "u_streakAmount");
  const fgAngle = gl.getUniformLocation(flareGhostProgram, "u_flareAngle");
  const fgAspect = gl.getUniformLocation(flareGhostProgram, "u_aspect");
  const fgHaloWidth = gl.getUniformLocation(flareGhostProgram, "u_haloWidth");
  const fgStarburst = gl.getUniformLocation(flareGhostProgram, "u_starburst");
  const fcScene = gl.getUniformLocation(flareCompositeProgram, "u_scene");
  const fcFlare = gl.getUniformLocation(flareCompositeProgram, "u_flare");
  const fcIntensity = gl.getUniformLocation(flareCompositeProgram, "u_intensity");

  const imageTexture = gl.createTexture();
  const curveTexture = gl.createTexture();
  const gradientTexture = gl.createTexture();
  const maskTexture = gl.createTexture();
  if (!imageTexture || !curveTexture || !gradientTexture || !maskTexture) {
    throw new Error("Failed to create textures.");
  }
  for (const tex of [imageTexture, curveTexture, gradientTexture, maskTexture]) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  // Blur targets
  const fbA = gl.createFramebuffer();
  const fbB = gl.createFramebuffer();
  const fbC = gl.createFramebuffer();
  const fbGlowScratch = gl.createFramebuffer();
  const fbGlowHalo = gl.createFramebuffer();
  const fbGlowBloom = gl.createFramebuffer();
  let texA: WebGLTexture | null = null;
  let texB: WebGLTexture | null = null;
  let texC: WebGLTexture | null = null;
  let texGlowScratch: WebGLTexture | null = null;
  let texGlowHalo: WebGLTexture | null = null;
  let texGlowBloom: WebGLTexture | null = null;
  let glowW = 1, glowH = 1;
  let blurW = 0;
  let blurH = 0;

  // Flare pipeline FBOs (quarter resolution for performance)
  const fbFlareThresh = gl.createFramebuffer();
  const fbFlareBlur = gl.createFramebuffer();
  const fbFlareGhost = gl.createFramebuffer();
  const fbMainCapture = gl.createFramebuffer();
  let texFlareThresh: WebGLTexture | null = null;
  let texFlareBlur: WebGLTexture | null = null;
  let texFlareGhost: WebGLTexture | null = null;
  let texMainCapture: WebGLTexture | null = null;
  let flareW = 0, flareH = 0, flareOutW = 0, flareOutH = 0;

  let disposed = false;
  let hasTexture = false;
  let srcWidth = 0;
  let srcHeight = 0;
  let lastLut: Uint8ClampedArray | undefined | null = null;
  let lastGradient: Uint8Array | undefined | null = null;
  let lastMask: RegionMask | null = null;
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, maskTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));

  const allocFlareTargets = (width: number, height: number) => {
    for (const t of [texFlareThresh, texFlareBlur, texFlareGhost, texMainCapture]) if (t) gl.deleteTexture(t);
    flareOutW = width;
    flareOutH = height;
    flareW = Math.max(1, Math.round(width / 2));
    flareH = Math.max(1, Math.round(height / 2));
    texFlareThresh = makeColorTexture(gl, flareW, flareH);
    texFlareBlur = makeColorTexture(gl, flareW, flareH);
    texFlareGhost = makeColorTexture(gl, flareW, flareH);
    texMainCapture = makeColorTexture(gl, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbFlareThresh);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texFlareThresh, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbFlareBlur);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texFlareBlur, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbFlareGhost);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texFlareGhost, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbMainCapture);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texMainCapture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  const allocGlowTargets = () => {
    for (const t of [texGlowScratch, texGlowHalo, texGlowBloom]) if (t) gl.deleteTexture(t);
    const glowScale = Math.min(1, GLOW_MAX_DIM / Math.max(srcWidth, srcHeight));
    glowW = Math.max(1, Math.round(srcWidth * glowScale));
    glowH = Math.max(1, Math.round(srcHeight * glowScale));
    texGlowScratch = makeColorTexture(gl, glowW, glowH);
    texGlowHalo = makeColorTexture(gl, glowW, glowH);
    texGlowBloom = makeColorTexture(gl, glowW, glowH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbGlowScratch);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texGlowScratch, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbGlowHalo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texGlowHalo, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbGlowBloom);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texGlowBloom, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  const allocBlurTargets = () => {
    for (const t of [texA, texB, texC]) if (t) gl.deleteTexture(t);
    // Effect intermediates are bounded on high-MP cameras and mobile GPUs;
    // the source, final canvas, and flare capture retain full resolution.
    const effectScale = Math.min(1, 2048 / Math.max(srcWidth, srcHeight));
    blurW = Math.max(1, Math.round(srcWidth * effectScale));
    blurH = Math.max(1, Math.round(srcHeight * effectScale));
    texA = makeColorTexture(gl, blurW, blurH);
    texB = makeColorTexture(gl, blurW, blurH);
    texC = makeColorTexture(gl, blurW, blurH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texA, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texB, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbC);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texC, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    allocGlowTargets();

    // Flare targets are NOT allocated here: they include a full-resolution
    // scene capture, and flare is off by default. They are created the first
    // time the effect is actually switched on. Release any from a previous
    // image and force that path to rebuild them at the new size.
    for (const t of [texFlareThresh, texFlareBlur, texFlareGhost, texMainCapture]) {
      if (t) gl.deleteTexture(t);
    }
    texFlareThresh = texFlareBlur = texFlareGhost = texMainCapture = null;
    flareOutW = 0;
    flareOutH = 0;
  };

  /**
   * Separable Gaussian into the small glow buffer. `reach` is how far the glow
   * carries, as a share of image WIDTH — expressed as a fraction rather than a
   * pixel count so the glow a user grades on a preview is the same glow they
   * get in a full-resolution export. The kernel reaches four steps out, hence
   * the divide.
   */
  const runGlowBlur = (reach: number, destFb: WebGLFramebuffer | null) => {
    const step = reach / 4;
    gl.useProgram(blurProgram);
    gl.bindVertexArray(vao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbGlowScratch);
    gl.viewport(0, 0, glowW, glowH);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imageTexture);
    gl.uniform1i(blurSrc, 0);
    gl.uniform2f(blurDir, step, 0);
    gl.uniform1i(blurFlipY, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, destFb);
    gl.viewport(0, 0, glowW, glowH);
    gl.bindTexture(gl.TEXTURE_2D, texGlowScratch);
    gl.uniform1i(blurSrc, 0);
    // Same pixel distance vertically as horizontally, so the glow stays round.
    gl.uniform2f(blurDir, 0, (step * glowW) / glowH);
    gl.uniform1i(blurFlipY, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  /**
   * Separable 2-pass Gaussian at `spread`, source -> texA (H) -> destFb (V).
   * texA is shared scratch, so callers must consume their result before the
   * next runBlurPass overwrites texA.
   */
  const runBlurPass = (spread: number, destFb: WebGLFramebuffer | null) => {
    gl.useProgram(blurProgram);
    gl.bindVertexArray(vao);
    gl.viewport(0, 0, blurW, blurH);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
    gl.viewport(0, 0, blurW, blurH);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imageTexture);
    gl.uniform1i(blurSrc, 0);
    gl.uniform2f(blurDir, spread / srcWidth, 0);
    gl.uniform1i(blurFlipY, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, destFb);
    gl.viewport(0, 0, blurW, blurH);
    gl.bindTexture(gl.TEXTURE_2D, texA);
    gl.uniform1i(blurSrc, 0);
    gl.uniform2f(blurDir, 0, spread / srcHeight);
    gl.uniform1i(blurFlipY, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  return {
    loadTexture(bitmap: ImageBitmap) {
      if (disposed) return;
      const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      if (bitmap.width > maxTextureSize || bitmap.height > maxTextureSize) {
        throw new Error(
          `This image is ${bitmap.width} × ${bitmap.height}px, but this device supports full-resolution textures up to ${maxTextureSize}px per side. The image was not reduced.`
        );
      }
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      while (gl.getError() !== gl.NO_ERROR) { /* clear prior setup errors */ }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      const uploadError = gl.getError();
      if (uploadError !== gl.NO_ERROR) {
        throw new Error(
          `The browser could not allocate a ${bitmap.width} × ${bitmap.height}px image texture (WebGL error ${uploadError}). Close other GPU-heavy tabs and try again; the image was not reduced.`
        );
      }
      allocBlurTargets();
      hasTexture = true;
    },

    render(frame: RenderFrame) {
      if (disposed || !hasTexture) return;
      const u = settingsToUniforms(frame.settings);
      const fx = effectsToUniforms(frame.effects ?? DEFAULT_EFFECTS);
      const crop = frame.crop ?? FULL_FRAME;
      // Broad blur feeds clarity/dehaze; fine blur feeds texture + NR.
      // Bloom and halation use the small glow chain instead, so turning them
      // on no longer forces a full-resolution blur.
      const needBroad = u.needsBroadBlur;
      const needFine = u.needsFineBlur;
      const needHalo = fx.halation > 0;
      const needBloom = fx.bloom > 0 || fx.proMist > 0 || fx.crtAmount > 0;
      const needFlare = fx.flareIntensity > 0;

      if (needBroad) runBlurPass(BROAD_SPREAD, fbB);
      if (needFine) runBlurPass(FINE_SPREAD, fbC);
      if (needHalo) runGlowBlur(HALO_SPREAD_FRACTION, fbGlowHalo);
      if (needBloom) runGlowBlur(BLOOM_SPREAD_FRACTION, fbGlowBloom);

      const quarterTurn = ((Math.round((crop.rotation ?? 0) / 90) % 4) + 4) % 4;
      const swapsDimensions = quarterTurn % 2 === 1;
      const fullW = Math.max(1, Math.round((swapsDimensions ? srcHeight * crop.h : srcWidth * crop.w)));
      const fullH = Math.max(1, Math.round((swapsDimensions ? srcWidth * crop.w : srcHeight * crop.h)));

      // A fit-to-window preview of a 24MP frame is displayed a few hundred CSS
      // pixels wide, so rendering it at camera resolution costs a full-size
      // canvas and millions of fragments per slider tick for detail that never
      // reaches the screen. Previews render capped; `fullResolution` renders at
      // native size and is what export and the zoom tool ask for.
      const renderScale = frame.fullResolution
        ? 1
        : Math.min(1, PREVIEW_MAX_DIM / Math.max(fullW, fullH));
      const outW = Math.max(1, Math.round(fullW * renderScale));
      const outH = Math.max(1, Math.round(fullH * renderScale));

      if (needFlare && (outW !== flareOutW || outH !== flareOutH)) allocFlareTargets(outW, outH);
      if (canvas.width !== outW || canvas.height !== outH) {
        canvas.width = outW;
        canvas.height = outH;
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, outW, outH);
      gl.useProgram(mainProgram);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.uniform1i(mu("u_image"), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, needBroad ? texB : imageTexture);
      gl.uniform1i(mu("u_blur"), 1);
      gl.uniform1i(mu("u_blurFlipY"), needBroad ? 1 : 0);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, needFine ? texC : imageTexture);
      gl.uniform1i(mu("u_blurFine"), 4);
      gl.uniform1i(mu("u_blurFineFlipY"), needFine ? 1 : 0);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, curveTexture);
      if (lastLut === null || lastLut !== frame.curveLut) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lutToRgba(frame.curveLut));
        lastLut = frame.curveLut;
      }
      gl.uniform1i(mu("u_curveLut"), 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, gradientTexture);
      const gradMix = frame.gradientMix ?? 0;
      const gradLut = gradMix > 0 ? frame.gradientLut : undefined;
      if (lastGradient === null || lastGradient !== gradLut) {
        // A neutral identity ramp (grayscale) when no gradient is engaged.
        const data = gradLut ?? identityGradient();
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        lastGradient = gradLut;
      }
      gl.uniform1i(mu("u_gradientLut"), 3);
      gl.uniform1f(mu("u_gradientMix"), gradLut ? gradMix : 0);
      gl.uniform1i(mu("u_gradientPreserveLuma"), frame.gradientPreserveLuma ? 1 : 0);

      gl.uniform2f(mu("u_cropOrigin"), crop.x, crop.y);
      gl.uniform2f(mu("u_cropSize"), crop.w, crop.h);
      gl.uniform1f(mu("u_angle"), (crop.angle * Math.PI) / 180);
      gl.uniform1i(mu("u_rotation"), quarterTurn);
      const displayAspect = swapsDimensions
        ? srcHeight / srcWidth
        : srcWidth / srcHeight;
      gl.uniform1f(mu("u_srcAspect"), srcHeight === 0 ? 1 : displayAspect);
      gl.uniform2f(mu("u_texel"), 1 / srcWidth, 1 / srcHeight);
      gl.uniformMatrix3fv(mu("u_perspective"), false, perspectiveHomography(crop));
      gl.uniform1f(mu("u_perspectiveScale"), perspectiveScaleFactor(crop));
      gl.uniform1f(mu("u_perspectiveAspect"), perspectiveAspectFactor(crop));
      gl.uniform2f(
        mu("u_perspectiveOffset"),
        (crop.perspectiveX ?? 0) / 200,
        (crop.perspectiveY ?? 0) / 200
      );

      gl.uniform1f(mu("u_exposure"), u.exposure);
      gl.uniform1f(mu("u_contrast"), u.contrast);
      gl.uniform1f(mu("u_highlights"), u.highlights);
      gl.uniform1f(mu("u_shadows"), u.shadows);
      gl.uniform1f(mu("u_whites"), u.whites);
      gl.uniform1f(mu("u_blacks"), u.blacks);
      gl.uniform3fv(mu("u_wbGain"), u.wbGain);
      gl.uniform1f(mu("u_saturation"), u.saturation);
      gl.uniform1f(mu("u_vibrance"), u.vibrance);
      gl.uniform1f(mu("u_texture"), u.texture);
      gl.uniform1f(mu("u_clarity"), u.clarity);
      gl.uniform1f(mu("u_dehaze"), u.dehaze);
      gl.uniform1f(mu("u_sharpness"), u.sharpness);
      gl.uniform1f(mu("u_lumaNR"), u.luminanceNR);
      gl.uniform1f(mu("u_colorNR"), u.colorNR);
      gl.uniform3fv(mu("u_shadowHSL"), u.shadowHSL);
      gl.uniform3fv(mu("u_midtoneHSL"), u.midtoneHSL);
      gl.uniform3fv(mu("u_highlightHSL"), u.highlightHSL);
      gl.uniform3fv(mu("u_globalHSL"), u.globalHSL);
      gl.uniform2fv(mu("u_shadowBB"), u.shadowBB);
      gl.uniform2fv(mu("u_midtoneBB"), u.midtoneBB);
      gl.uniform2fv(mu("u_highlightBB"), u.highlightBB);
      gl.uniform1i(mu("u_gradingActive"), u.gradingActive ? 1 : 0);
      gl.uniform3fv(mu("u_hslRed"), u.hslRed);
      gl.uniform3fv(mu("u_hslOrange"), u.hslOrange);
      gl.uniform3fv(mu("u_hslYellow"), u.hslYellow);
      gl.uniform3fv(mu("u_hslGreen"), u.hslGreen);
      gl.uniform3fv(mu("u_hslAqua"), u.hslAqua);
      gl.uniform3fv(mu("u_hslBlue"), u.hslBlue);
      gl.uniform3fv(mu("u_hslPurple"), u.hslPurple);
      gl.uniform3fv(mu("u_hslMagenta"), u.hslMagenta);
      gl.uniform1i(mu("u_hslMixerActive"), u.hslMixerActive ? 1 : 0);
      gl.uniform1f(mu("u_bloom"), fx.bloom);
      gl.uniform1f(mu("u_vignette"), u.vignette);
      gl.uniform1f(mu("u_grain"), u.grain);
      gl.uniform1f(mu("u_grainSize"), u.grainSize);
      gl.uniform1f(mu("u_grainRoughness"), u.grainRoughness);
      gl.uniform1f(mu("u_halation"), fx.halation);
      gl.uniform3fv(mu("u_halationTint"), fx.halationTint);
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, needHalo ? texGlowHalo : imageTexture);
      gl.uniform1i(mu("u_halo"), 6);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, needBloom ? texGlowBloom : imageTexture);
      gl.uniform1i(mu("u_bloomTex"), 7);
      // Both glow textures come out of the same chain, so they share one flip.
      gl.uniform1i(mu("u_glowFlipY"), needHalo || needBloom ? 1 : 0);
      gl.uniform1f(mu("u_outAspect"), outH === 0 ? 1 : outW / outH);
      gl.uniform1f(mu("u_renderScale"), renderScale);
      gl.uniform1f(mu("u_ca"), fx.ca);
      gl.uniform1f(mu("u_leak"), fx.leak);
      gl.uniform1f(mu("u_leakAngle"), fx.leakAngle);
      gl.uniform3fv(mu("u_leakTint"), fx.leakTint);
      gl.uniform1f(mu("u_bleach"), fx.bleach);
      gl.uniform1f(mu("u_cornerSoft"), fx.cornerSoft);
      gl.uniform1f(mu("u_dust"), fx.dust);
      gl.uniform1f(mu("u_dustSeed"), fx.dustSeed);
      gl.uniform1f(mu("u_dustDensity"), fx.dustDensity);
      gl.uniform1f(mu("u_scratchDensity"), fx.scratchDensity);
      gl.uniform1f(mu("u_crossProcess"), fx.crossProcess);
      gl.uniform1f(mu("u_proMist"), fx.proMist);
      gl.uniform1f(mu("u_filmBorder"), fx.filmBorder);
      gl.uniform1f(mu("u_barrelDistortion"), fx.barrelDistortion);
      gl.uniform1f(mu("u_filmFade"), fx.filmFade);
      gl.uniform1f(mu("u_gateWeave"), fx.gateWeave);
      gl.uniform1f(mu("u_crtAmount"), fx.crtAmount);
      gl.uniform1f(mu("u_crtScanlines"), fx.crtScanlines);
      gl.uniform1f(mu("u_crtVertical"), fx.crtVertical);
      gl.uniform1f(mu("u_crtLines"), fx.crtLines);
      gl.uniform1f(mu("u_crtMask"), fx.crtMask);
      gl.uniform1f(mu("u_crtCurve"), fx.crtCurve);
      gl.uniform1f(mu("u_crtGlow"), fx.crtGlow);
      gl.uniform1f(mu("u_crtNoise"), fx.crtNoise);
      gl.uniform1f(mu("u_crtRoll"), fx.crtRoll);

      const mask = frame.mask;
      const local = frame.localAdjustment;
      const localActive = Boolean(mask && local && isLocalAdjustmentActive(local));
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, maskTexture);
      if (mask && lastMask !== mask) {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, mask.width, mask.height, 0, gl.RED, gl.UNSIGNED_BYTE, mask.data);
        lastMask = mask;
      }
      gl.uniform1i(mu("u_mask"), 5);
      gl.uniform1i(mu("u_maskActive"), localActive ? 1 : 0);
      gl.uniform1f(mu("u_maskExposure"), localActive ? Math.max(-2, Math.min(2, local!.exposure)) : 0);
      gl.uniform1f(mu("u_maskTemp"), localActive ? Math.max(-1, Math.min(1, local!.tempShift)) : 0);
      gl.uniform1f(mu("u_maskSat"), localActive ? Math.max(-1, Math.min(1, local!.saturation)) : 0);
      gl.uniform1f(mu("u_maskContrast"), localActive ? Math.max(-1, Math.min(1, local!.contrast)) : 0);
      gl.uniform1f(mu("u_maskStrength"), localActive ? Math.max(0, Math.min(1, local!.strength)) : 0);
      gl.uniform1i(mu("u_maskOverlay"), mask && frame.maskOverlay ? 1 : 0);
      const overlayColor = frame.maskOverlayColor ?? [0.1, 0.95, 0.75];
      gl.uniform3fv(mu("u_maskOverlayColor"), overlayColor);

      // When flare is active, render main pass to an FBO instead of screen
      if (needFlare) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbMainCapture);
        gl.viewport(0, 0, outW, outH);
      }

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // --- Lens flare pipeline ---
      if (needFlare) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        // Pass 1: Threshold bright pixels (at half res)
        gl.useProgram(flareThreshProgram);
        gl.bindVertexArray(vao);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbFlareThresh);
        gl.viewport(0, 0, flareW, flareH);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texMainCapture);
        gl.uniform1i(ftSrc, 0);
        gl.uniform1f(ftThreshold, fx.flareThreshold);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 2: Blur the highlight mask (separable, ping-ponged back into
        // texFlareThresh). Without this the ghosts are hard-edged miniature
        // copies of the highlight's exact shape, which is the main reason a
        // screen-space flare reads as fake rather than as scattered light.
        gl.useProgram(blurProgram);
        gl.bindVertexArray(vao);
        const flareBlurSpread = Math.max(2, flareW * 0.012);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbFlareBlur);
        gl.viewport(0, 0, flareW, flareH);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texFlareThresh);
        gl.uniform1i(blurSrc, 0);
        gl.uniform2f(blurDir, flareBlurSpread / flareW, 0);
        gl.uniform1i(blurFlipY, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbFlareThresh);
        gl.bindTexture(gl.TEXTURE_2D, texFlareBlur);
        gl.uniform1i(blurSrc, 0);
        gl.uniform2f(blurDir, 0, flareBlurSpread / flareH);
        gl.uniform1i(blurFlipY, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 3: Ghosts + chromatic halo ring + anamorphic streaks
        gl.useProgram(flareGhostProgram);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbFlareGhost);
        gl.viewport(0, 0, flareW, flareH);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texFlareThresh);
        gl.uniform1i(fgSrc, 0);
        gl.uniform1i(fgGhostCount, fx.flareGhosts);
        gl.uniform1f(fgGhostDispersal, fx.flareDispersal);
        gl.uniform1f(fgChromaShift, fx.flareChroma);
        gl.uniform1f(fgStreakAmount, fx.flareStreak);
        gl.uniform1f(fgAngle, fx.flareAngle);
        gl.uniform1f(fgAspect, outH === 0 ? 1 : outW / outH);
        gl.uniform1f(fgHaloWidth, fx.flareHaloSize);
        gl.uniform1f(fgStarburst, fx.flareStarburst);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 4: Composite flare onto the scene
        gl.useProgram(flareCompositeProgram);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, outW, outH);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texMainCapture);
        gl.uniform1i(fcScene, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texFlareGhost);
        gl.uniform1i(fcFlare, 1);
        gl.uniform1f(fcIntensity, fx.flareIntensity * 1.5);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    },

    capture(type = "image/png", quality?: number) {
      return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("Canvas export failed."))),
          type,
          quality
        );
      });
    },

    dispose() {
      canvas.removeEventListener("webglcontextlost", handleContextLost, false);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored, false);
      if (disposed) return;
      disposed = true;
      gl.deleteTexture(imageTexture);
      gl.deleteTexture(curveTexture);
      gl.deleteTexture(gradientTexture);
      gl.deleteTexture(maskTexture);
      if (texA) gl.deleteTexture(texA);
      if (texB) gl.deleteTexture(texB);
      if (texC) gl.deleteTexture(texC);
      if (texGlowScratch) gl.deleteTexture(texGlowScratch);
      if (texGlowHalo) gl.deleteTexture(texGlowHalo);
      if (texGlowBloom) gl.deleteTexture(texGlowBloom);
      if (texFlareThresh) gl.deleteTexture(texFlareThresh);
      if (texFlareBlur) gl.deleteTexture(texFlareBlur);
      if (texFlareGhost) gl.deleteTexture(texFlareGhost);
      if (texMainCapture) gl.deleteTexture(texMainCapture);
      gl.deleteFramebuffer(fbA);
      gl.deleteFramebuffer(fbB);
      gl.deleteFramebuffer(fbC);
      gl.deleteFramebuffer(fbGlowScratch);
      gl.deleteFramebuffer(fbGlowHalo);
      gl.deleteFramebuffer(fbGlowBloom);
      gl.deleteFramebuffer(fbFlareThresh);
      gl.deleteFramebuffer(fbFlareBlur);
      gl.deleteFramebuffer(fbFlareGhost);
      gl.deleteFramebuffer(fbMainCapture);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(mainProgram);
      gl.deleteProgram(blurProgram);
      gl.deleteProgram(flareThreshProgram);
      gl.deleteProgram(flareGhostProgram);
      gl.deleteProgram(flareCompositeProgram);
    },
  };
}
