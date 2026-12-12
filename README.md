# CBR Engine

A live color-grading studio for RAW photos, in the browser. Drag sliders and
color wheels, or describe the look you want to an AI copilot — every edit
renders in real time on the GPU via WebGL2 — then export a ready-to-install
Adobe Lightroom `.xmp` develop preset.

## Philosophy: grading, not generating

The AI copilot **never touches pixels directly**. It doesn't inpaint, doesn't
run diffusion, doesn't hallucinate new image content. It reads the photo's
histogram and EXIF data (plus an optional downscaled preview for vision-capable
models), and responds with the exact same parametric controls a human colorist
would reach for — exposure, contrast, the HSL color mixer, tone curve points,
color-grading wheels, a gradient map — expressed as structured `DevelopSettings`
values.

Those values then drive the identical WebGL2 shader pipeline your hand-dragged
sliders drive. The AI is a colorist sitting at the same console you are, not a
black box that regenerates the photo. That means every AI edit is:

- **Authentic** — it's still your photo's real pixels, just graded differently.
- **Transparent** — every adjustment is a named, bounded, human-readable slider
  value, visible and further tweakable in the panel.
- **Reversible** — full undo/redo history, and you can always drag a slider
  back.
- **Portable** — the exact same output is what gets baked into the `.xmp`
  preset, so it opens correctly in Lightroom Classic / Camera Raw.

## Features

**Live develop engine** ([lib/webgl/](lib/webgl/))
- Single-pass + blur-pass WebGL2 fragment shader pipeline — sliders redraw at
  interactive frame rates, no server round-trip.
- Tone: exposure, contrast, highlights/shadows/whites/blacks, white balance
  (temperature/tint).
- Presence: texture, clarity, dehaze, sharpness (edge-gated unsharp mask), and
  fast local luminance + color noise reduction.
- 8-band HSL color mixer (hue/saturation/luminance per color).
- Three-way color-grading wheels (shadows/midtones/highlights) with
  blending/balance controls.
- Gradient map (Photoshop-style duotone/tritone LUT) with built-in presets and
  a custom-stop editor.
- Tone curve editor with histogram overlay.
- Crop, straighten, and aspect-ratio presets.
- Film grain modeled with value-noise (soft, camera-like clumping — not flat
  per-pixel static) and a halo/bloom "Pro-Mist" glow effect.

**AI copilot** ([app/api/copilot-chat/route.ts](app/api/copilot-chat/route.ts))
- Multi-provider: OpenAI, Anthropic (Claude), Google Gemini, or a
  self-hosted Ollama model — bring your own API key, or run fully local.
- Conversational: it remembers the current develop state and treats your next
  message as an adjustment, not a from-scratch regeneration.
- Structured, schema-validated, and defensively clamped
  ([lib/schema.ts](lib/schema.ts)) — malformed or out-of-range model output
  can never corrupt the render or crash the app.

**Library & presets**
- Edit history library ([lib/library.ts](lib/library.ts)) — cached in
  IndexedDB in your browser, so you can revisit and continue past edits.
- Save any look as a reusable custom preset
  ([lib/customPresets.ts](lib/customPresets.ts)), on top of the bundled
  "Rishi's Top Picks" collection ([lib/presets.ts](lib/presets.ts)).
- Adjustable preset intensity (blend 0–200% toward a preset).

**Export**
- Download or copy a fully-formed Adobe Camera Raw `.xmp` preset
  ([lib/xmp.ts](lib/xmp.ts)), save the graded image as a PNG, or generate a QR
  code to pull the preset onto your phone.

## Pipeline

| Layer | Module | Responsibility |
| ----- | ------ | -------------- |
| A | [lib/exif.ts](lib/exif.ts) + [lib/rawDecode.ts](lib/rawDecode.ts) | Ingestion — embedded-preview extraction + `exifr.parse()` telemetry, with a CFA sensor decoder fallback |
| B | [lib/histogram.ts](lib/histogram.ts) | 64×64 canvas downsample → 256-bin luminance histogram, clip %, channel balance |
| C | [lib/webgl/](lib/webgl/) | `DevelopSettings` → shader uniforms → live GPU-rendered preview |
| D | [app/api/copilot-chat/route.ts](app/api/copilot-chat/route.ts) + [lib/schema.ts](lib/schema.ts) | AI copilot call (OpenAI / Anthropic / Gemini / Ollama) → clamped `DevelopSettings` |
| E | [lib/xmp.ts](lib/xmp.ts) | Interpolate settings into the Adobe Camera Raw (`crs:`) XML template |
| F | [lib/library.ts](lib/library.ts) + [lib/customPresets.ts](lib/customPresets.ts) | IndexedDB edit history + localStorage custom presets |
| G | [lib/download.ts](lib/download.ts) | Blob → object URL → synthetic anchor click → `revokeObjectURL` |

The whole contract lives in [lib/types.ts](lib/types.ts).

## Setup

```bash
npm install
npm run dev                  # http://localhost:3000
```

Open the Copilot tab's settings (gear icon) to choose a provider:

- **Ollama** (default, no API key) — install Ollama, `ollama pull llama3.1`,
  and it talks to `http://localhost:11434`.
- **OpenAI / Anthropic / Gemini** — paste an API key in the settings panel
  (stored in `localStorage` only).

Copy `.env.local.example` to `.env.local` only if you want to point the
Ollama route at a different host or model.

## Scripts

- `npm run dev` — dev server
- `npm run build` / `npm start` — production build & serve
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — Vitest unit suite

## Notes

- RAW previews are lifted from the embedded JPEG in the file header when one
  exists, so multi-megapixel sensor arrays are never decoded to canvas.
- **Pure-raw DNGs** (e.g. Nothing Phone, some Android apps) carry *no* embedded
  preview — the file is nothing but the sensor mosaic. For these,
  [lib/rawDecode.ts](lib/rawDecode.ts) decodes the uncompressed CFA (Bayer) data
  directly: it bins each 2×2 quad into an RGB pixel, applies black/white-level
  normalization, as-shot white balance, DNG baseline exposure and an sRGB curve, and
  honors EXIF orientation. Compressed/lossless-JPEG raw is detected and reported
  with a clear message rather than failing opaquely.
- AI output is defensively re-clamped to valid ranges in
  [lib/schema.ts](lib/schema.ts) before it ever reaches the renderer or the
  XMP builder — out-of-range or malformed values from any provider are
  expected and handled, not trusted.
- Ingestion, pixel analysis, and the live preview all run in your browser.
  When you use the AI copilot, a downscaled preview image plus your
  instruction are sent to whichever model provider you've configured — that
  request leaves the browser; nothing else does.
- Pinned to Next.js 14 per spec. `npm audit` flags advisories that only fully
  resolve on Next 16 (a breaking major); upgrade there if you don't need the 14 line.
