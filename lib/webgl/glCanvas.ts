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

import { BLUR_FRAGMENT, FRAGMENT_SHADER, VERTEX_SHADER } from "./shaders";
import { effectsToUniforms, settingsToUniforms } from "./uniforms";
import { DEFAULT_EFFECTS } from "../defaults";
import type { CropState, DevelopSettings, EffectSettings } from "../types";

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
  "u_image", "u_blur", "u_blurFine", "u_curveLut", "u_cropOrigin", "u_cropSize",
  "u_angle", "u_srcAspect", "u_texel", "u_exposure", "u_contrast", "u_highlights",
  "u_shadows", "u_whites", "u_blacks", "u_wbGain", "u_saturation", "u_vibrance",
  "u_texture", "u_clarity", "u_dehaze", "u_sharpness", "u_lumaNR", "u_colorNR", "u_shadowHSL",
  "u_midtoneHSL", "u_highlightHSL", "u_shadowBB", "u_midtoneBB", "u_highlightBB",
  "u_gradingActive", "u_gradientLut", "u_gradientMix", "u_gradientPreserveLuma",
  "u_hslRed", "u_hslOrange", "u_hslYellow", "u_hslGreen", "u_hslAqua",
  "u_hslBlue", "u_hslPurple", "u_hslMagenta", "u_hslMixerActive",
  "u_bloom", "u_vignette", "u_grain", "u_grainSize", "u_grainRoughness",
] as const;

const BROAD_SPREAD = 5.0; // large-radius blur: clarity / dehaze / bloom
const FINE_SPREAD = 1.5; // small-radius blur: texture / noise reduction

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

export function createEditorGL(canvas: HTMLCanvasElement): EditorGL {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: true, // required so capture()/toBlob sees the pixels
  });
  if (!gl) throw new Error("WebGL2 is not supported in this browser.");

  const mainProgram = linkProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
  const blurProgram = linkProgram(gl, VERTEX_SHADER, BLUR_FRAGMENT);

  const mainU = new Map<string, WebGLUniformLocation | null>();
  for (const n of MAIN_UNIFORMS) mainU.set(n, gl.getUniformLocation(mainProgram, n));
  const mu = (n: (typeof MAIN_UNIFORMS)[number]) => mainU.get(n) ?? null;
  const blurSrc = gl.getUniformLocation(blurProgram, "u_src");
  const blurDir = gl.getUniformLocation(blurProgram, "u_dir");

  const imageTexture = gl.createTexture();
  const curveTexture = gl.createTexture();
  const gradientTexture = gl.createTexture();
  if (!imageTexture || !curveTexture || !gradientTexture) {
    throw new Error("Failed to create textures.");
  }
  for (const tex of [imageTexture, curveTexture, gradientTexture]) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  // Blur targets, (re)allocated to match the source dimensions. texA is a
  // shared horizontal-pass scratch; texB holds the broad blur result and texC
  // the fine blur result (the main shader samples both simultaneously).
  const fbA = gl.createFramebuffer();
  const fbB = gl.createFramebuffer();
  const fbC = gl.createFramebuffer();
  let texA: WebGLTexture | null = null;
  let texB: WebGLTexture | null = null;
  let texC: WebGLTexture | null = null;

  let disposed = false;
  let hasTexture = false;
  let srcWidth = 0;
  let srcHeight = 0;
  let lastLut: Uint8ClampedArray | undefined | null = null;
  let lastGradient: Uint8Array | undefined | null = null;

  const allocBlurTargets = () => {
    for (const t of [texA, texB, texC]) if (t) gl.deleteTexture(t);
    texA = makeColorTexture(gl, srcWidth, srcHeight);
    texB = makeColorTexture(gl, srcWidth, srcHeight);
    texC = makeColorTexture(gl, srcWidth, srcHeight);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texA, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texB, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbC);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texC, 0);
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
    gl.viewport(0, 0, srcWidth, srcHeight);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imageTexture);
    gl.uniform1i(blurSrc, 0);
    gl.uniform2f(blurDir, spread / srcWidth, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, destFb);
    gl.bindTexture(gl.TEXTURE_2D, texA);
    gl.uniform1i(blurSrc, 0);
    gl.uniform2f(blurDir, 0, spread / srcHeight);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  return {
    loadTexture(bitmap: ImageBitmap) {
      if (disposed) return;
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      allocBlurTargets();
      hasTexture = true;
    },

    render(frame: RenderFrame) {
      if (disposed || !hasTexture) return;
      const u = settingsToUniforms(frame.settings);
      const fx = effectsToUniforms(frame.effects ?? DEFAULT_EFFECTS);
      const crop = frame.crop ?? FULL_FRAME;
      // Broad blur feeds clarity/dehaze/bloom; fine blur feeds texture + NR.
      const needBroad = u.needsBroadBlur || fx.bloom > 0;
      const needFine = u.needsFineBlur;

      if (needBroad) runBlurPass(BROAD_SPREAD, fbB);
      if (needFine) runBlurPass(FINE_SPREAD, fbC);

      const outW = Math.max(1, Math.round(srcWidth * crop.w));
      const outH = Math.max(1, Math.round(srcHeight * crop.h));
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

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, needFine ? texC : imageTexture);
      gl.uniform1i(mu("u_blurFine"), 4);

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
      gl.uniform1f(mu("u_srcAspect"), srcHeight === 0 ? 1 : srcWidth / srcHeight);
      gl.uniform2f(mu("u_texel"), 1 / srcWidth, 1 / srcHeight);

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

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
      if (disposed) return;
      disposed = true;
      gl.deleteTexture(imageTexture);
      gl.deleteTexture(curveTexture);
      gl.deleteTexture(gradientTexture);
      if (texA) gl.deleteTexture(texA);
      if (texB) gl.deleteTexture(texB);
      if (texC) gl.deleteTexture(texC);
      gl.deleteFramebuffer(fbA);
      gl.deleteFramebuffer(fbB);
      gl.deleteFramebuffer(fbC);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(mainProgram);
      gl.deleteProgram(blurProgram);
    },
  };
}
