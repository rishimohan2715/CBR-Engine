/**
 * GLSL ES 3.00 sources for the live develop-preview pipeline.
 *
 * Now a multi-pass pipeline:
 *   1-2. Separable Gaussian blur of the source (2 passes → a blurred texture).
 *   3.   Main shader: samples source + blur, applies develop + local contrast
 *        (clarity/texture/dehaze use the blur for a high/low-frequency split),
 *        color grading, vignette, grain, and the creative "lab" effects.
 *
 * Kept as plain template strings (not .glsl files) to avoid a webpack loader.
 */

/** Fullscreen quad from gl_VertexID — shared by every pass. */
export const VERTEX_SHADER = `#version 300 es
precision highp float;
const vec2 POSITIONS[4] = vec2[4](
  vec2(-1.0, -1.0), vec2( 1.0, -1.0), vec2(-1.0,  1.0), vec2( 1.0,  1.0)
);
out vec2 v_uv;
void main() {
  vec2 pos = POSITIONS[gl_VertexID];
  v_uv = vec2((pos.x + 1.0) * 0.5, 1.0 - (pos.y + 1.0) * 0.5);
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

/** Separable 9-tap Gaussian. `u_dir` is the per-pass step (texel * spread). */
export const BLUR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_src;
uniform vec2 u_dir;
uniform bool u_flipY;

const float W0 = 0.20236;
const float W1 = 0.179044;
const float W2 = 0.124009;
const float W3 = 0.067234;
const float W4 = 0.028532;

void main() {
  vec2 uv = u_flipY ? vec2(v_uv.x, 1.0 - v_uv.y) : v_uv;
  vec3 c = texture(u_src, uv).rgb * W0;
  c += texture(u_src, uv + u_dir * 1.0).rgb * W1;
  c += texture(u_src, uv - u_dir * 1.0).rgb * W1;
  c += texture(u_src, uv + u_dir * 2.0).rgb * W2;
  c += texture(u_src, uv - u_dir * 2.0).rgb * W2;
  c += texture(u_src, uv + u_dir * 3.0).rgb * W3;
  c += texture(u_src, uv - u_dir * 3.0).rgb * W3;
  c += texture(u_src, uv + u_dir * 4.0).rgb * W4;
  c += texture(u_src, uv - u_dir * 4.0).rgb * W4;
  outColor = vec4(c, 1.0);
}
`;

/** Lens flare: threshold bright pixels and generate ghost + streak artifacts. */
export const FLARE_THRESHOLD_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_src;
uniform float u_threshold;
void main() {
  vec3 c = texture(u_src, vec2(v_uv.x, 1.0 - v_uv.y)).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Keep only the energy above the knee, squared. A linear mask makes every
  // bright region contribute equally and flattens into one solid blob; the
  // square keeps specular highlights dominant, which is what actually throws
  // internal reflections in a real lens.
  float excess = max(l - u_threshold, 0.0) / max(1.0 - u_threshold, 0.001);
  outColor = vec4(c * excess * excess, 1.0);
}
`;

/** Lens flare ghost generation with chromatic aberration and optional anamorphic streaks. */
export const FLARE_GHOSTS_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_src;
uniform int u_ghostCount;
uniform float u_ghostDispersal;
uniform float u_chromaShift;
uniform float u_streakAmount;
uniform float u_flareAngle;
uniform float u_aspect;     // width/height, so radial math stays circular
uniform float u_haloWidth;  // radius of the chromatic halo ring
uniform float u_starburst;  // diffraction starburst intensity

const vec2 CENTER = vec2(0.5);

/**
 * Reads the blurred highlight mask. Returns black outside the frame: clamping
 * to the edge instead would stretch one border pixel into a bar across the
 * whole side, which is the single most artificial-looking flare artifact.
 */
vec3 tap(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
  return texture(u_src, vec2(uv.x, 1.0 - uv.y)).rgb;
}

/**
 * Lens dispersion is radial, not horizontal: each wavelength focuses at a
 * slightly different distance along the optical axis, so red and blue land on
 * different radii from the center. Sampling each channel at its own radius is
 * what gives real ghosts their colored fringes.
 */
vec3 tapDispersed(vec2 uv, float amount) {
  vec2 dir = uv - CENTER;
  return vec3(
    tap(CENTER + dir * (1.0 + amount)).r,
    tap(uv).g,
    tap(CENTER + dir * (1.0 - amount)).b
  );
}

void main() {
  vec2 asp = vec2(u_aspect, 1.0);
  float maxR = length(asp * 0.5);
  vec2 ghostVec = (CENTER - v_uv) * u_ghostDispersal;
  vec3 result = vec3(0.0);

  // Flare elements concentrate around the optical axis. Weighting only by
  // where a sample was READ puts no limit on where it is WRITTEN, which lets
  // ghost and halo energy pile up in a bright rim around the whole frame.
  // This falls the contribution off by the output pixel's own radius too.
  float dOut = length((v_uv - CENTER) * asp) / maxR;
  float axisFalloff = pow(clamp(1.0 - dOut * 0.9, 0.0, 1.0), 2.0);

  // Blurring the highlight mask spreads a small bright disk over a wide area,
  // which costs most of its peak intensity. This restores it so the ghosts are
  // actually visible without having to over-drive the composite.
  const float BLUR_GAIN = 4.0;

  // --- Ghosts: successive internal reflections down the optical axis ---
  for (int i = 1; i <= 8; i++) {
    if (i > u_ghostCount) break;
    float fi = float(i);
    vec2 offset = v_uv + ghostVec * fi;

    // Real internal reflections concentrate near the optical axis and fall off
    // toward the frame edge.
    float d = length((offset - CENTER) * asp) / maxR;
    float weight = pow(clamp(1.0 - d, 0.0, 1.0), 3.0) * BLUR_GAIN;
    // Higher reflection orders are dimmer.
    weight *= 1.0 / (1.0 + fi * 0.25);

    // Alternate ghosts sit on opposite sides of focus, so their fringes invert.
    float flip = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    result += tapDispersed(offset, u_chromaShift * 0.035 * fi * flip) * weight * axisFalloff;
  }

  // --- Halo: the wide chromatic ring thrown by the front element ---
  if (u_haloWidth > 0.0) {
    vec2 haloVec = normalize(ghostVec + vec2(1e-6)) * u_haloWidth;
    vec2 huv = v_uv + haloVec;
    float d = length((huv - CENTER) * asp) / maxR;
    float weight = pow(clamp(1.0 - d, 0.0, 1.0), 2.5);
    result += tapDispersed(huv, u_chromaShift * 0.08) * weight * BLUR_GAIN * 0.5 * axisFalloff;
  }

  // --- Anamorphic streak ---
  if (u_streakAmount > 0.0) {
    vec3 streak = vec3(0.0);
    float total = 0.0;
    vec2 axis = vec2(cos(u_flareAngle), sin(u_flareAngle)) / asp;
    // Wide, slowly-decaying tail along one axis only — an anamorphic element
    // squeezes the aperture in one direction, so the streak reaches several
    // times further than the highlight is tall.
    for (int i = -20; i <= 20; i++) {
      float fi = float(i);
      float w = exp(-0.006 * fi * fi);
      streak += tap(v_uv + axis * fi * 0.022) * w;
      total += w;
    }
    streak /= total;
    // Anamorphic streaks skew cool — the coating reflects blue more strongly.
    streak *= vec3(0.75, 0.9, 1.25);
    float d = length((v_uv - CENTER) * asp) / maxR;
    result += streak * u_streakAmount * BLUR_GAIN * pow(clamp(1.0 - d, 0.0, 1.0), 1.5);
  }

  // --- Starburst: diffraction spikes from aperture blades ---
  if (u_starburst > 0.0) {
    vec2 toCenter = v_uv - CENTER;
    float angle = atan(toCenter.y, toCenter.x);
    float dist = length(toCenter * asp);
    // 6-pointed star pattern from 3 overlapping cos waves
    float spikes = pow(abs(cos(angle * 3.0)), 12.0)
                 + pow(abs(cos(angle * 3.0 + 1.047)), 12.0) * 0.6;
    // Modulate by distance from bright source and falloff
    float dOut2 = dist / maxR;
    float starFall = pow(clamp(1.0 - dOut2 * 1.2, 0.0, 1.0), 2.0);
    vec3 starColor = tap(CENTER + toCenter * 0.1) * spikes * starFall * u_starburst * BLUR_GAIN * 0.4;
    // Warm tint on the spikes — aperture diffraction skews golden
    starColor *= vec3(1.2, 1.0, 0.7);
    result += starColor * axisFalloff;
  }

  outColor = vec4(result, 1.0);
}
`;

/** Composites the flare texture on top of the scene with additive blending. */
export const FLARE_COMPOSITE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_scene;
uniform sampler2D u_flare;
uniform float u_intensity;
void main() {
  vec2 fboUv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec3 scene = texture(u_scene, fboUv).rgb;
  vec3 flare = texture(u_flare, fboUv).rgb;
  // Light adds, so the flare is additive — but a raw sum flat-clips to white
  // and reads as pasted-on. Compress only the overshoot above 1.0 so the
  // flare blooms and keeps its hue instead of turning into a white patch.
  vec3 sum = scene + flare * u_intensity;
  outColor = vec4(sum / (1.0 + max(vec3(0.0), sum - 1.0)), 1.0);
}
`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler2D u_blur;     // broad blur (clarity / dehaze / bloom)
uniform sampler2D u_blurFine; // fine blur (texture / noise reduction)
uniform bool u_blurFlipY;
uniform bool u_blurFineFlipY;
uniform sampler2D u_curveLut; // 256x1 tone curve

// Crop / rotate (output UV -> source UV)
uniform vec2 u_cropOrigin;
uniform vec2 u_cropSize;
uniform float u_angle;
uniform int u_rotation;
uniform float u_srcAspect;
uniform vec2 u_texel; // 1 / source dimensions
uniform mat3 u_perspective;
uniform float u_perspectiveScale;
uniform vec2 u_perspectiveOffset;
uniform float u_perspectiveAspect;

// Tone
uniform float u_exposure, u_contrast, u_highlights, u_shadows, u_whites, u_blacks;
uniform vec3 u_wbGain;
uniform float u_saturation, u_vibrance;

// Presence / local contrast + sharpening + noise reduction
uniform float u_texture, u_clarity, u_dehaze, u_sharpness, u_lumaNR, u_colorNR;

// Color grading wheels (per-region hue/sat/lum + blending/balance masks)
uniform vec3 u_shadowHSL, u_midtoneHSL, u_highlightHSL, u_globalHSL;
uniform vec2 u_shadowBB, u_midtoneBB, u_highlightBB; // (blending, balance)
uniform bool u_gradingActive;

// HSL Color Mixer
uniform vec3 u_hslRed, u_hslOrange, u_hslYellow, u_hslGreen, u_hslAqua, u_hslBlue, u_hslPurple, u_hslMagenta;
uniform bool u_hslMixerActive;

// Gradient map (Photoshop-style luminance -> color ramp)
uniform sampler2D u_gradientLut;
uniform float u_gradientMix;      // 0 = off
uniform bool u_gradientPreserveLuma;

// Bloom: soft glow bled from bright regions (reuses the local-contrast blur)
uniform float u_bloom;

// Effects (Lightroom-native): vignette + grain (amount/size/roughness)
uniform float u_vignette, u_grain, u_grainSize, u_grainRoughness;

// Film halation: warm glow bleeding from bright highlights through the film base
uniform float u_halation;
uniform vec3 u_halationTint;
uniform sampler2D u_halo;
uniform sampler2D u_bloomTex;
uniform bool u_glowFlipY;
uniform float u_outAspect;
uniform float u_renderScale;
uniform float u_cornerSoft;
uniform float u_dust;
uniform float u_dustSeed;
uniform float u_dustDensity;
uniform float u_scratchDensity;
uniform float u_ca;
uniform float u_leak;
uniform float u_leakAngle;
uniform vec3 u_leakTint;
uniform float u_bleach;
uniform float u_crossProcess;
uniform float u_proMist;
uniform float u_filmBorder;
uniform float u_barrelDistortion;
uniform float u_filmFade;
uniform float u_gateWeave;
uniform float u_crtAmount;
uniform float u_crtScanlines;
uniform float u_crtVertical;
uniform float u_crtLines;
uniform float u_crtMask;
uniform float u_crtCurve;
uniform float u_crtGlow;
uniform float u_crtNoise;
uniform float u_crtRoll;
uniform sampler2D u_mask;
uniform bool u_maskActive;
uniform float u_maskExposure, u_maskTemp, u_maskSat, u_maskContrast, u_maskStrength;
uniform bool u_maskOverlay;
uniform vec3 u_maskOverlayColor;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float toneWeight(float l, float center, float width) {
  return 1.0 - smoothstep(0.0, width, abs(l - center));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Smooth value noise — bilinearly-interpolated hash. Unlike per-pixel white
// noise, this yields soft organic clumps, which is what real film grain (silver
// halide crystals) actually looks like up close.
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

vec3 hsl2rgb(vec3 hsl) {
  float h = hsl.x * 6.0; float s = hsl.y; float l = hsl.z;
  float c = (1.0 - abs(2.0 * l - 1.0)) * s;
  float x = c * (1.0 - abs(mod(h, 2.0) - 1.0));
  float m = l - c * 0.5;
  vec3 rgb;
  if (h < 1.0) rgb = vec3(c, x, 0.0);
  else if (h < 2.0) rgb = vec3(x, c, 0.0);
  else if (h < 3.0) rgb = vec3(0.0, c, x);
  else if (h < 4.0) rgb = vec3(0.0, x, c);
  else if (h < 5.0) rgb = vec3(x, 0.0, c);
  else rgb = vec3(c, 0.0, x);
  return rgb + m;
}

float curveChannel(float c) {
  return texture(u_curveLut, vec2((clamp(c, 0.0, 1.0) * 255.0 + 0.5) / 256.0, 0.5)).r;
}

void main() {
  // --- Crop + straighten ---
  vec2 uv = u_cropOrigin + v_uv * u_cropSize;
  if (u_rotation == 1) uv = vec2(uv.y, 1.0 - uv.x);
  else if (u_rotation == 2) uv = vec2(1.0 - uv.x, 1.0 - uv.y);
  else if (u_rotation == 3) uv = vec2(1.0 - uv.y, uv.x);
  vec2 p = uv - 0.5;
  p.x *= u_srcAspect;
  float cs = cos(u_angle), sn = sin(u_angle);
  p = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
  p.x /= u_srcAspect;
  uv = p + 0.5;
  vec3 warped = u_perspective * vec3(uv, 1.0);
  uv = warped.xy / max(abs(warped.z), 0.00001);
  uv = (uv - 0.5) * vec2(u_perspectiveScale * u_perspectiveAspect, u_perspectiveScale) + 0.5 + u_perspectiveOffset;

  // --- Gate weave: the film never sits still in the gate ---
  // A whole-frame drift and slight rotation, plus per-band horizontal
  // instability where the film is pulled past the gate.
  float frameMask = 1.0;
  if (u_gateWeave > 0.0) {
    float sd = floor(u_dustSeed * 7.3);
    float band = floor(uv.y * 90.0);
    float bandJit = (hash(vec2(band, sd + 3.0)) - 0.5) * 2.0;
    float bandOn = step(0.55, hash(vec2(band, sd + 9.0)));
    float frameX = (hash(vec2(sd, 0.0)) - 0.5) * 2.0;
    float frameY = (hash(vec2(sd, 1.0)) - 0.5) * 2.0;
    float rot = (hash(vec2(sd, 2.0)) - 0.5) * 0.02 * u_gateWeave;
    uv.x += (frameX * 0.006 + bandJit * bandOn * 0.0045) * u_gateWeave;
    uv.y += frameY * 0.006 * u_gateWeave;
    vec2 cc = uv - 0.5;
    uv = 0.5 + vec2(cc.x * cos(rot) - cc.y * sin(rot), cc.x * sin(rot) + cc.y * cos(rot));
  }

  // --- Barrel distortion: vintage lens curvature ---
  // Positive pulls samples inward at the edges, so content bulges outward
  // (barrel). Negative pushes samples out past the frame (pincushion), which
  // is masked to black below.
  if (u_barrelDistortion != 0.0) {
    vec2 dc = uv - 0.5;
    float r2 = dot(dc, dc);
    uv = 0.5 + dc * (1.0 - u_barrelDistortion * 0.6 * r2);
    vec2 edge = smoothstep(vec2(0.0), vec2(0.003), uv) * smoothstep(vec2(0.0), vec2(0.003), 1.0 - uv);
    frameMask = edge.x * edge.y;
  }

  // The CRT glass bows the picture outward, so samples pull in from the edges.
  if (u_crtAmount > 0.0 && u_crtCurve > 0.0) {
    vec2 cc = uv - 0.5;
    uv = 0.5 + cc * (1.0 - 0.25 * u_crtCurve * dot(cc, cc));
  }

  // --- Sample source + blur ---
  // Lateral chromatic aberration: a lens focuses each wavelength at a slightly
  // different magnification, so the colour planes land at different radii from
  // the optical axis. The shift grows with field height, which a plain radial
  // scale about the source centre reproduces exactly — and because the scale
  // is applied to the offset vector, the image aspect cancels out.
  vec3 color;
  if (u_ca > 0.0) {
    vec2 d = uv - 0.5;
    float amt = u_ca * 0.012;
    color = vec3(
      texture(u_image, uv + d * amt).r,
      texture(u_image, uv).g,
      texture(u_image, uv - d * amt).b
    );
  } else {
    color = texture(u_image, uv).rgb;
  }

  color *= frameMask;

  // Field curvature: a simple lens cannot hold the whole frame on the film
  // plane at once, so the centre stays sharp while the corners smear. Applied
  // here, at the source, because the lens softens the image before the film
  // records it. The radius is a fraction of the frame, so it survives export.
  if (u_cornerSoft > 0.0) {
    vec2 dC = (uv - 0.5) * vec2(u_srcAspect, 1.0);
    float rNorm = length(dC) / length(vec2(u_srcAspect, 1.0) * 0.5);
    float amt = smoothstep(0.30, 1.0, rNorm) * u_cornerSoft;
    if (amt > 0.001) {
      float rad = 0.014 * amt;
      // Two interleaved radii plus the centre tap: a single ring at one radius
      // samples a thin circle rather than a disc, which combs periodic detail
      // instead of softening it.
      vec3 soft = color;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7853981634;
        float rr = (i % 2 == 0) ? rad : rad * 0.55;
        soft += texture(u_image, uv + vec2(cos(a), sin(a) * u_srcAspect) * rr).rgb;
      }
      color = mix(color, soft / 9.0, amt);
    }
  }
  // --- White balance, exposure (applied to source AND both blurs so the ---
  // high/low-frequency split below is clean rather than gain-mismatched) ---
  float ev = exp2(u_exposure);
  color *= u_wbGain;
  color *= ev;
  vec2 broadUv = u_blurFlipY ? vec2(uv.x, 1.0 - uv.y) : uv;
  vec2 fineUv = u_blurFineFlipY ? vec2(uv.x, 1.0 - uv.y) : uv;
  vec3 blurBroad = texture(u_blur, broadUv).rgb * u_wbGain * ev;
  vec3 blurFine = texture(u_blurFine, fineUv).rgb * u_wbGain * ev;

  // --- Noise reduction (edge-preserving, reuses the fine blur) ---
  // Color NR: pull the pixel's CHROMA toward the blurred chroma while keeping
  // its own luminance — kills colored speckle without softening detail.
  if (u_colorNR > 0.0) {
    float y = luma(color);
    vec3 chroma = color - vec3(y);
    vec3 chromaBlur = blurFine - vec3(luma(blurFine));
    color = vec3(y) + mix(chroma, chromaBlur, u_colorNR);
  }
  // Luminance NR: shift luma toward the blurred luma, but back off on real
  // edges (large luma difference) so structure is preserved.
  if (u_lumaNR > 0.0) {
    float y = luma(color);
    float yb = luma(blurFine);
    float edge = smoothstep(0.05, 0.18, abs(y - yb));
    color += (yb - y) * u_lumaNR * (1.0 - edge) * 0.9;
  }

  // --- Local contrast: clarity (broad) + texture (fine), LUMINANCE-ONLY ---
  // Lightroom-style: clarity operates on broad local contrast in a midtone-weighted
  // band. Texture only operates on fine surface detail without shifting overall tones.

  float srcLuma = luma(color);
  float blurFineLuma = luma(blurFine);
  float blurBroadLuma = luma(blurBroad);

  // Texture is evaluated from native-resolution source taps so fine detail is
  // not lost in the lower-memory blur buffers. It changes luminance detail only.
  const float textureRadius = 2.0;
  vec2 tx = vec2(u_texel.x * textureRadius, 0.0);
  vec2 ty = vec2(0.0, u_texel.y * textureRadius);
  vec2 td = vec2(u_texel.x, u_texel.y) * textureRadius;
  float texMean = (
    luma(texture(u_image, uv + tx).rgb * u_wbGain * ev) +
    luma(texture(u_image, uv - tx).rgb * u_wbGain * ev) +
    luma(texture(u_image, uv + ty).rgb * u_wbGain * ev) +
    luma(texture(u_image, uv - ty).rgb * u_wbGain * ev) +
    luma(texture(u_image, uv + td).rgb * u_wbGain * ev) +
    luma(texture(u_image, uv - td).rgb * u_wbGain * ev) +
    luma(texture(u_image, uv + vec2(td.x, -td.y)).rgb * u_wbGain * ev) +
    luma(texture(u_image, uv - vec2(td.x, -td.y)).rgb * u_wbGain * ev)
  ) * 0.125;
  float texDetail = srcLuma - texMean;

  // Broad detail: mid-frequency component (facial contour, object edges)
  float clarDetail = srcLuma - blurBroadLuma;

  // Lightroom's clarity is heavily midtone-weighted — it protects highlights from
  // blowing and shadows from clipping. We use a wider bell mask centered at 0.5
  // with soft falloff at both ends.
  float clarMidtoneMask = smoothstep(0.0, 0.2, srcLuma) * smoothstep(1.0, 0.75, srcLuma);

  // Edge-aware halo suppression: limit clarity boost where the delta is already
  // large (those are real edges where halos would appear). Lightroom does this
  // with an adaptive bilateral filter; we approximate with a sigmoid clamp.
  float edgeDelta = abs(clarDetail);
  float haloGuard = 1.0 - smoothstep(0.08, 0.25, edgeDelta);

  // Clarity: broad local contrast, midtone-masked, halo-suppressed
  float clarBoost = clarDetail * u_clarity * 2.0 * clarMidtoneMask * haloGuard;

  // Positive Texture enhances surface detail; negative Texture softens it while
  // backing off on pronounced edges to keep their shape intact.
  float textureEdgeProtection = 1.0 - smoothstep(0.045, 0.16, abs(texDetail));
  float texBoost = u_texture >= 0.0
    ? texDetail * u_texture * 1.25 * (1.0 - 0.35 * smoothstep(0.12, 0.3, abs(texDetail)))
    : (texMean - srcLuma) * (-u_texture) * 0.85 * textureEdgeProtection;

  // Combine and soft-clip to prevent artifacts at extremes
  float localLuma = clarBoost + texBoost;
  color += clamp(localLuma, -0.45, 0.45);

  // Sharpening: fine-radius unsharp mask on luminance, edge-gated so it
  // enhances real edges instead of amplifying flat-area noise/grain.
  if (u_sharpness > 0.0) {
    float sd = texDetail; // srcLuma - blurFineLuma (fine high-frequency)
    float edgeAmt = smoothstep(0.015, 0.12, abs(sd));
    color += clamp(sd * u_sharpness * 1.7 * edgeAmt, -0.4, 0.4);
  }

  if (u_dehaze != 0.0) {
    // Dehaze ~ local contrast boost in low-contrast (hazy) areas.
    float localContrast = clamp(abs(clarDetail) * 5.0, 0.0, 1.0);
    float haze = (1.0 - localContrast);
    color = (color - 0.5) * (1.0 + u_dehaze * 0.6 * haze) + 0.5;
    color -= u_dehaze * 0.04 * haze; // hazy regions are usually too bright
  }

  // --- Tone region controls ---
  float l = luma(color);
  color += u_shadows * 0.35 * toneWeight(l, 0.0, 0.5);
  color += u_highlights * 0.35 * toneWeight(l, 1.0, 0.5);
  color += u_whites * 0.25 * smoothstep(0.7, 1.0, l);
  color += u_blacks * 0.25 * smoothstep(0.3, 0.0, l);

  // --- Contrast, curve ---
  color = (color - 0.5) * (1.0 + u_contrast) + 0.5;
  color = vec3(curveChannel(color.r), curveChannel(color.g), curveChannel(color.b));

  // --- Saturation, vibrance ---
  float postLuma = luma(color);
  vec3 gray = vec3(postLuma);
  
  // Basic saturation (linear mix from luma)
  color = mix(gray, color, 1.0 + u_saturation);
  
  // Refined vibrance: boosts muted colors more than saturated ones, and protects skin tones.
  float mx = max(color.r, max(color.g, color.b));
  float mn = min(color.r, min(color.g, color.b));
  float sat = mx - mn;
  
  // Skin tone mask: active when Red is dominant over Blue and Green.
  float skinMask = clamp((color.r - color.b) * 2.0, 0.0, 1.0) * clamp((color.r - color.g) * 2.0, 0.0, 1.0);
  
  float vibBoost = u_vibrance * (1.0 - sat) * (1.0 - skinMask * 0.65);
  color = mix(gray, color, 1.0 + vibBoost);

  // --- HSL Color Mixer ---
  if (u_hslMixerActive) {
    vec3 hsv = rgb2hsv(color);
    
    // We compute the angular distance on the hue wheel (0..1)
    // Red=0/360, Orange=30/360, Yellow=60/360, Green=120/360, Aqua=180/360, Blue=240/360, Purple=270/360, Magenta=300/360
    
    float h = hsv.x;
    
    // Smooth angular distance function (returns 1 at exact match, dropping to 0 at width)
    // Width of 1/6 (60 degrees) provides smooth, broad overlaps similar to Lightroom
    #define HUE_MASK(center) smoothstep(1.0/6.0, 0.0, min(abs(h - center), 1.0 - abs(h - center)))
    
    vec3 shift = vec3(0.0);
    
    float mRed = HUE_MASK(0.0);
    shift += u_hslRed * mRed;
    
    float mOrange = HUE_MASK(30.0/360.0);
    shift += u_hslOrange * mOrange;
    
    float mYellow = HUE_MASK(60.0/360.0);
    shift += u_hslYellow * mYellow;
    
    float mGreen = HUE_MASK(120.0/360.0);
    shift += u_hslGreen * mGreen;
    
    float mAqua = HUE_MASK(180.0/360.0);
    shift += u_hslAqua * mAqua;
    
    float mBlue = HUE_MASK(240.0/360.0);
    shift += u_hslBlue * mBlue;
    
    float mPurple = HUE_MASK(270.0/360.0);
    shift += u_hslPurple * mPurple;
    
    float mMagenta = HUE_MASK(300.0/360.0);
    shift += u_hslMagenta * mMagenta;
    
    // Apply shift: x=Hue (-0.1 to 0.1), y=Sat (-1 to 1), z=Lum (-1 to 1)
    // Increased hue shift range to ~90 degrees for more dramatic color changes
    hsv.x = fract(hsv.x + shift.x * 0.25);
    
    // Saturation scales multiplicatively for reduction, linearly for boost to max
    if (shift.y < 0.0) {
      hsv.y = hsv.y * (1.0 + shift.y);
    } else {
      hsv.y = mix(hsv.y, 1.0, shift.y);
    }
    
    // Luminance scales multiplicatively for reduction, linearly for boost to max
    if (shift.z < 0.0) {
      hsv.z = hsv.z * (1.0 + shift.z);
    } else {
      hsv.z = mix(hsv.z, 1.0, shift.z);
    }
    
    color = hsv2rgb(hsv);
  }

// --- Color grading wheels with Lightroom-style shared blending/balance ---
  // Blending controls tonal overlap; positive balance shifts emphasis to highlights.
  //   shadows    = shelf on the dark end feathering up,
  //   highlights = shelf on the bright end feathering down,
  //   midtones   = symmetric bump.
  // Hue is a PURE hue direction (fixed saturation in hsl2rgb) so the wheel's own
  // saturation controls strength LINEARLY, which reads far more accurately.
  if (u_gradingActive) {
    float fl = luma(color);

    float blend = u_shadowBB.x;
    float balance = u_shadowBB.y;
    float feather = mix(0.06, 0.30, blend);
    float shadowSplit = 0.35 - balance * 0.25;
    float highlightSplit = 0.65 - balance * 0.25;
    float sw = 1.0 - smoothstep(shadowSplit - feather, shadowSplit + feather, fl);
    float hw = smoothstep(highlightSplit - feather, highlightSplit + feather, fl);

    float mCenter = clamp(0.5 + balance * 0.18, 0.02, 0.98);
    float mRadius = mix(0.24, 0.42, blend);
    float mw = 1.0 - smoothstep(0.0, mRadius, abs(fl - mCenter));

    vec3 sTint = hsl2rgb(vec3(u_shadowHSL.x, 1.0, 0.5)) - 0.5;
    vec3 mTint = hsl2rgb(vec3(u_midtoneHSL.x, 1.0, 0.5)) - 0.5;
    vec3 hTint = hsl2rgb(vec3(u_highlightHSL.x, 1.0, 0.5)) - 0.5;
    color += sTint * u_shadowHSL.y * sw * 0.6;
    color += mTint * u_midtoneHSL.y * mw * 0.6;
    color += hTint * u_highlightHSL.y * hw * 0.6;
    color += sw * u_shadowHSL.z * 0.35 + mw * u_midtoneHSL.z * 0.35 + hw * u_highlightHSL.z * 0.35;
    vec3 globalTint = hsl2rgb(vec3(u_globalHSL.x, 1.0, 0.5)) - 0.5;
    color += globalTint * u_globalHSL.y * 0.6;
    color += u_globalHSL.z * 0.35;
  }

  color = clamp(color, 0.0, 1.0);

  // --- Halo (Pro-Mist diffusion effect) ---
  // A diffusion filter scatters light out of anything reasonably bright, not
  // only out of near-white. Blurring pulls peak luma well below the source's,
  // so the old near-white gate almost never opened and the slider did little
  // until its very top end. The softer knee lets midtones contribute, which
  // also produces the shadow lift a real Pro-Mist gives.
  if (u_bloom > 0.0) {
    // Reads the dedicated glow blur, whose radius is a fraction of the image
    // rather than a fixed pixel count — so the diffusion a user grades on a
    // preview is the same diffusion they get in a full-size export.
    vec2 glowUv = u_glowFlipY ? vec2(uv.x, 1.0 - uv.y) : uv;
    vec3 diffuse = texture(u_bloomTex, glowUv).rgb * u_wbGain * ev;
    float knee = smoothstep(0.1, 0.55, luma(diffuse));
    vec3 glow = clamp(diffuse * knee * u_bloom * 1.2, 0.0, 1.0);
    // Screen blend so the diffusion rolls off instead of clipping to white.
    color = 1.0 - (1.0 - color) * (1.0 - glow);
  }

  // --- Film halation ---
  // Light bouncing off the film base creates a warm red/orange glow around
  // bright highlights — the signature look of real celluloid.
  if (u_halation > 0.0) {
    // The halo blur comes out of runBlurPass vertically flipped, exactly like
    // u_blur/u_blurFine, so it needs the same compensation. Sampling it raw
    // mirrors the glow to the opposite side of the frame from its highlight.
    vec2 haloUv = u_glowFlipY ? vec2(uv.x, 1.0 - uv.y) : uv;
    vec3 halo = texture(u_halo, haloUv).rgb * u_wbGain * ev;
    float haloL = luma(halo);
    float knee = smoothstep(0.08, 0.5, haloL);
    vec3 glow = clamp(u_halationTint * haloL * knee * 2.8 * u_halation, 0.0, 1.0);
    color = 1.0 - (1.0 - color) * (1.0 - glow);
  }

  // --- Gradient map (luminance -> color ramp, Photoshop-style) ---
  if (u_gradientMix > 0.0) {
    float gl = luma(color);
    vec3 mapped = texture(u_gradientLut, vec2(clamp(gl, 0.0, 1.0), 0.5)).rgb;
    if (u_gradientPreserveLuma) {
      // Keep the scene's luminance, borrow only the gradient's chroma.
      float ml = luma(mapped);
      mapped += (gl - ml);
    }
    color = mix(color, clamp(mapped, 0.0, 1.0), u_gradientMix);
  }

  // --- Bleach bypass (silver retention) ---
  // Skipping the bleach step leaves the developed silver in place on top of
  // the colour dyes, so the frame carries a high-contrast monochrome layer
  // over a weakened colour one: harder contrast, denser blacks, less chroma.
  if (u_bleach > 0.0) {
    float y = luma(color);
    vec3 silver = vec3(clamp((y - 0.5) * 1.9 + 0.5, 0.0, 1.0));
    vec3 blended = mix(
      2.0 * color * silver,
      1.0 - 2.0 * (1.0 - color) * (1.0 - silver),
      step(0.5, silver)
    );
    blended = mix(vec3(luma(blended)), blended, 0.65);
    color = mix(color, clamp(blended, 0.0, 1.0), u_bleach);
  }

  // --- Cross-processing: E-6 slide film developed in C-41 chemistry ---
  // The signature split: green-cyan shadows, yellow-magenta highlights, and
  // hard per-channel curves that push the mids into saturated colour.
  if (u_crossProcess > 0.0) {
    vec3 xp = color;
    xp.r = smoothstep(-0.04, 1.05, xp.r);
    xp.g = smoothstep(-0.02, 1.0, xp.g);
    xp.b = smoothstep(0.08, 0.92, xp.b);
    float y = luma(xp);
    float shadow = 1.0 - smoothstep(0.0, 0.5, y);
    float high = smoothstep(0.5, 1.0, y);
    xp.g += shadow * 0.2;
    xp.b += shadow * 0.02;
    xp.r += high * 0.08;
    xp.b -= high * 0.12;
    xp = (xp - 0.5) * 1.34 + 0.5;
    color = mix(color, clamp(xp, 0.0, 1.0), u_crossProcess);
  }

  // --- Film colour fading: expired stock ---
  // Yellow dye goes first, so shadows slide cyan, highlights turn milky, and
  // the blacks never reach true black.
  if (u_filmFade > 0.0) {
    vec3 faded = color * (1.0 - 0.26 * u_filmFade) + vec3(0.11, 0.09, 0.12) * u_filmFade;
    float fy = luma(faded);
    float shadowW = 1.0 - smoothstep(0.0, 0.6, fy);
    faded.r -= shadowW * 0.09 * u_filmFade;
    faded.g += shadowW * 0.03 * u_filmFade;
    faded.b += shadowW * 0.06 * u_filmFade;
    faded.r += (1.0 - shadowW) * 0.03 * u_filmFade;
    faded.g -= (1.0 - shadowW) * 0.04 * u_filmFade;
    faded = mix(faded, vec3(luma(faded)), 0.45 * u_filmFade);
    color = clamp(faded, 0.0, 1.0);
  }

  // --- Pro-Mist diffusion ---
  // Scatters highlight light into the shadows around it. Glow comes from the
  // tight diffusion chain; it lowers local contrast and lifts the blacks, so
  // the result reads as haze rather than just brightness.
  if (u_proMist > 0.0) {
    vec2 mistUv = u_glowFlipY ? vec2(uv.x, 1.0 - uv.y) : uv;
    vec3 mist = texture(u_bloomTex, mistUv).rgb * u_wbGain * ev;
    float catchW = smoothstep(0.25, 0.9, luma(mist));
    vec3 scatter = clamp(mist * catchW * u_proMist * 1.2, 0.0, 1.0);
    color = mix(color, vec3(luma(color)), u_proMist * 0.2);
    color = 1.0 - (1.0 - color) * (1.0 - scatter);
    color = mix(color, color * 0.92 + 0.05, u_proMist * 0.5);
    color = clamp(color, 0.0, 1.0);
  }

  // --- Vignette (output/crop space) ---
  if (u_vignette != 0.0) {
    float d = distance(v_uv, vec2(0.5));
    float v = smoothstep(0.75, 0.35, d); // 1 center -> 0 corner
    if (u_vignette < 0.0) color *= (1.0 + u_vignette * (1.0 - v));
    else color = mix(color, min(color + 0.5, vec3(1.0)), u_vignette * (1.0 - v));
  }

  // --- Light leak ---
  // Light getting past a worn door seal fogs the emulsion from one edge of the
  // gate inward. It is added light, so it screens over the frame and can only
  // lift — and it is keyed to the output edge rather than the source, so the
  // leak still hugs the frame after a crop. Grain is applied after this, since
  // the fog exposes the same emulsion the grain lives in.
  if (u_leak > 0.0) {
    vec2 ldir = vec2(cos(u_leakAngle), sin(u_leakAngle));
    float t = dot(v_uv - 0.5, ldir) + 0.5;
    float edge = 1.0 - clamp(t, 0.0, 1.0);
    float fall = pow(edge, 2.6);
    // A real leak is uneven; a little low-frequency noise keeps it from
    // reading as a clean linear ramp.
    float n = 0.5 * (vnoise(v_uv * 2.7) + vnoise(v_uv * 5.3 + vec2(13.0, 7.0)));
    fall *= mix(0.72, 1.28, n);
    vec3 fog = clamp(u_leakTint * fall * u_leak * 1.15, 0.0, 1.0);
    color = 1.0 - (1.0 - color) * (1.0 - fog);
  }

  // --- Film grain: Authentic procedural grain that mimics actual film cameras ---
  if (u_grain > 0.0) {
    // Work in output pixels so grain size stays consistent in the exported
    // image regardless of source dimensions, crop, or display scale.
    // Grain is sized in output pixels, so a capped preview would otherwise
    // show coarser grain than the export. Scaling the cell by the render
    // scale keeps the grain the same size RELATIVE to the frame in both.
    float cellPx = mix(0.85, 5.5, pow(u_grainSize, 1.15)) * u_renderScale;
    vec2 gp = gl_FragCoord.xy / cellPx;
    vec2 cell = floor(gp);
    float softGrain = 0.5 * (vnoise(gp) + vnoise(gp * 1.7 + vec2(17.0, 31.0)));
    float randomGrain = (
      hash(cell + vec2(1.0, 3.0)) + hash(cell + vec2(7.0, 11.0)) +
      hash(cell + vec2(23.0, 19.0)) + hash(cell + vec2(41.0, 29.0)) - 2.0
    ) * 0.5;
    float roughness = u_grainRoughness;
    float grain = mix(softGrain - 0.5, randomGrain, roughness * 0.65);
    float clumped = (smoothstep(0.16, 0.84, grain + 0.5) - 0.5) * 1.65;
    grain = mix(grain, clumped, roughness * 0.55);

    // Film grain is most visible in midtones and tapers toward clipped ends.
    float y = luma(color);
    float tonalResponse = smoothstep(0.015, 0.35, y) * (1.0 - smoothstep(0.68, 0.99, y));
    color += grain * u_grain * 0.32 * tonalResponse;
  }

  // --- Dust and scratches ---
  // Physical damage on the negative. The seed offsets the hash so each value
  // generates a completely different speck/scratch pattern.
  if (u_dust > 0.0) {
    vec2 seedOff = vec2(u_dustSeed * 73.17, u_dustSeed * 37.91);

    // Dust specks — density controls the probability threshold
    float speckThresh = mix(0.9995, 0.9930, u_dustDensity);
    vec2 dp = v_uv * vec2(u_outAspect, 1.0) * 230.0;
    vec2 dcell = floor(dp);
    float dh = hash(dcell + seedOff);
    // Vary speck size per cell for organic feel
    float speckR = mix(0.08, 0.50, hash(dcell + seedOff + vec2(99.0, 13.0)));
    float speck = (1.0 - smoothstep(speckR * 0.3, speckR, length(fract(dp) - 0.5)))
                * step(speckThresh, dh);
    float polarity = hash(dcell + seedOff + vec2(3.7, 1.9)) > 0.4 ? 1.0 : -1.0;
    // Some specks are slightly warm-tinted (amber dust on scanner glass)
    float tintAmt = hash(dcell + seedOff + vec2(55.0, 23.0));
    vec3 speckColor = mix(vec3(1.0), vec3(1.1, 0.95, 0.75), tintAmt * 0.3);
    color += speck * polarity * u_dust * 0.8 * speckColor;

    // Second dust layer at different scale for depth
    vec2 dp2 = v_uv * vec2(u_outAspect, 1.0) * 140.0;
    vec2 dcell2 = floor(dp2);
    float dh2 = hash(dcell2 + seedOff + vec2(200.0, 150.0));
    float speck2 = (1.0 - smoothstep(0.06, 0.25, length(fract(dp2) - 0.5)))
                 * step(mix(0.9998, 0.9960, u_dustDensity), dh2);
    float pol2 = hash(dcell2 + seedOff + vec2(7.3, 4.1)) > 0.5 ? 1.0 : -1.0;
    color += speck2 * pol2 * u_dust * 0.5;

    // Transport scratches — density controls how many appear
    float scratchThresh = mix(0.9990, 0.9920, u_scratchDensity);
    float sCol = floor(v_uv.x * 430.0);
    float scratchSeed = hash(vec2(sCol, 11.0) + seedOff);
    float band = (1.0 - smoothstep(0.0, 0.8, abs(fract(v_uv.x * 430.0) - 0.5) * 2.0))
               * step(scratchThresh, scratchSeed);
    float scratchStart = hash(vec2(sCol, 5.0) + seedOff);
    float scratchLen = mix(0.15, 0.7, hash(vec2(sCol, 29.0) + seedOff));
    float along = 1.0 - smoothstep(0.05, scratchLen, abs(v_uv.y - scratchStart));
    // Scratches have slight width variation (wobble)
    float wobble = sin(v_uv.y * 180.0 + hash(vec2(sCol, 41.0) + seedOff) * 100.0) * 0.001;
    float bandWobble = (1.0 - smoothstep(0.0, 0.8, abs(fract(v_uv.x * 430.0 + wobble * 430.0) - 0.5) * 2.0))
                     * step(scratchThresh, scratchSeed);
    color += mix(band, bandWobble, 0.5) * along * u_dust * 0.45;
  }

  // --- Film border / rebate ---
  // A black rebate strip with dimly backlit sprocket holes.
  if (u_filmBorder > 0.0) {
    float bh = 0.085 * u_filmBorder;
    float bw = 0.022 * u_filmBorder;
    float top = 1.0 - smoothstep(bh - 0.003, bh, v_uv.y);
    float bot = 1.0 - smoothstep(bh - 0.003, bh, 1.0 - v_uv.y);
    float lft = 1.0 - smoothstep(bw - 0.002, bw, v_uv.x);
    float rgt = 1.0 - smoothstep(bw - 0.002, bw, 1.0 - v_uv.x);
    float strip = max(top, bot);
    float edge = max(strip, max(lft, rgt));

    float cell = fract(v_uv.x * u_outAspect / 0.12);
    float hx = abs(cell - 0.5) * 0.12;
    float dy = min(abs(v_uv.y - bh * 0.5), abs(v_uv.y - (1.0 - bh * 0.5)));
    float hole = (1.0 - smoothstep(0.042, 0.047, hx))
               * (1.0 - smoothstep(bh * 0.34, bh * 0.38, dy))
               * strip;

    vec3 orangeBase = vec3(0.012, 0.01, 0.009) * (0.8 + 0.2 * vnoise(v_uv * 60.0));
    vec3 holeLight = vec3(0.28, 0.25, 0.2);
    vec3 borderCol = mix(orangeBase, vec3(0.05, 0.03, 0.02), 0.2 * strip);
    borderCol = mix(borderCol, holeLight, hole);
    color = mix(color, borderCol, edge);
    float rebateLine = 1.0 - smoothstep(0.0, 0.5, abs(edge - 0.5));
    color *= 1.0 - 0.6 * rebateLine * u_filmBorder;
  }

  // Local adjustments use the mask in source-image coordinates so crop and
  // straighten keep the selection attached to the pixels it was made for.
  if (u_maskActive) {
    float weight = clamp(texture(u_mask, uv).r * u_maskStrength, 0.0, 1.0);
    if (weight > 0.001) {
      vec3 adjusted = color * exp2(u_maskExposure);
      adjusted *= vec3(1.0 + u_maskTemp * 0.30, 1.0, 1.0 - u_maskTemp * 0.30);
      adjusted = (adjusted - 0.5) * clamp(1.0 + u_maskContrast, 0.0, 2.0) + 0.5;
      float y = luma(adjusted);
      adjusted = mix(vec3(y), adjusted, clamp(1.0 + u_maskSat, 0.0, 2.0));
      color = mix(color, clamp(adjusted, 0.0, 1.0), weight);
    }
  }
  if (u_maskOverlay) {
    float weight = texture(u_mask, uv).r;
    color = mix(color, u_maskOverlayColor, weight * 0.45);
  }
  // --- CRT monitor ---
  // RGB phosphor stripes, scanlines, glow, a rolling bar and static, finished
  // with a darkened glass edge.
  if (u_crtAmount > 0.0) {
    float fx = mod(gl_FragCoord.x, 3.0);
    vec3 phos = vec3(
      1.0 - smoothstep(0.0, 1.5, abs(fx - 0.5)),
      1.0 - smoothstep(0.0, 1.5, abs(fx - 1.5)),
      1.0 - smoothstep(0.0, 1.5, abs(fx - 2.5))
    );
    float maskK = mix(0.3, 1.0, u_crtVertical);
    color *= mix(vec3(1.0), 0.3 + 0.7 * phos * 1.25, u_crtMask * u_crtAmount * maskK);

    float scanCoord = mix(v_uv.y, v_uv.x * u_outAspect, u_crtVertical) * u_crtLines;
    float scan = 0.5 + 0.5 * cos(scanCoord * 6.2831853);
    color *= 1.0 - u_crtScanlines * u_crtAmount * 0.5 * (1.0 - scan);

    vec2 crtGlowUv = u_glowFlipY ? vec2(uv.x, 1.0 - uv.y) : uv;
    vec3 phosGlow = texture(u_bloomTex, crtGlowUv).rgb * u_wbGain * ev;
    color = 1.0 - (1.0 - color) * (1.0 - clamp(phosGlow * u_crtGlow * u_crtAmount * 0.9, 0.0, 1.0));

    float barY = fract(u_dustSeed * 0.13 + 0.2);
    float barDist = abs(v_uv.y - barY);
    float bar = 1.0 - smoothstep(0.0, 0.08, barDist);
    float barLift = (1.0 - smoothstep(0.0, 0.02, barDist)) * 0.18;
    color = color * (1.0 - bar * 0.6 * u_crtRoll * u_crtAmount) + barLift * u_crtRoll * u_crtAmount;

    float n = hash(gl_FragCoord.xy + vec2(u_dustSeed * 17.0, 0.0)) - 0.5;
    color += n * u_crtNoise * u_crtAmount * 0.12;

    vec2 sq = pow(abs(v_uv - 0.5) * 2.0, vec2(4.0));
    float bezel = 1.0 - smoothstep(0.92, 1.0, pow(sq.x + sq.y, 0.25));
    color *= mix(1.0, bezel, u_crtCurve * u_crtAmount);

    float r = dot(v_uv - 0.5, v_uv - 0.5);
    float glass = 1.0 - 0.9 * smoothstep(0.12, 0.5, r);
    color *= mix(1.0, glass, 0.6 * u_crtAmount);
  }

  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
