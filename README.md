# XMP Preset Engine

Image-adaptive AI preset engine. Ingest a RAW file (or JPEG), analyze its pixel
matrix **entirely in the browser**, describe the look you want, and download a
ready-to-install Adobe Lightroom `.xmp` develop preset. Only compact numeric
tokens (histogram, EXIF, prompt) ever leave the machine — never the image —
and the model itself runs **locally via Ollama**, so nothing leaves the
machine at all. No API key required.

## Pipeline

| Layer | Module | Responsibility |
| ----- | ------ | -------------- |
| A | [lib/exif.ts](lib/exif.ts) + [lib/rawDecode.ts](lib/rawDecode.ts) | Ingestion — embedded-preview extraction + `exifr.parse()` telemetry, with a CFA sensor decoder fallback |
| B | [lib/histogram.ts](lib/histogram.ts) | 64×64 canvas downsample → 256-bin luminance histogram, clip %, channel balance |
| C | [lib/payload.ts](lib/payload.ts) | Fuse prompt + metadata + stats into a deterministic markdown payload |
| D | [app/api/generate-preset/route.ts](app/api/generate-preset/route.ts) + [lib/schema.ts](lib/schema.ts) | Local Ollama call (`format` = JSON Schema) → clamped `DevelopSettings` |
| E | [lib/xmp.ts](lib/xmp.ts) | Interpolate settings into the Adobe Camera Raw (`crs:`) XML template |
| F | [lib/download.ts](lib/download.ts) | Blob → object URL → synthetic anchor click → `revokeObjectURL` |

The whole contract lives in [lib/types.ts](lib/types.ts).

## Setup

```bash
# 1. Install Ollama and pull a model (one-time)
brew install ollama          # or see https://ollama.com
ollama pull llama3.1

# 2. Install deps and run
npm install
npm run dev                  # http://localhost:3000
```

No API key or `.env.local` is required to run with defaults (`http://localhost:11434`,
model `llama3.1`). Copy `.env.local.example` to `.env.local` only if you want to
point at a different Ollama host or model.

## Scripts

- `npm run dev` — dev server
- `npm run build` / `npm start` — production build & serve
- `npm run typecheck` — `tsc --noEmit`

## Notes

- RAW previews are lifted from the embedded JPEG in the file header when one
  exists, so multi-megapixel sensor arrays are never decoded to canvas.
- **Pure-raw DNGs** (e.g. Nothing Phone, some Android apps) carry *no* embedded
  preview — the file is nothing but the sensor mosaic. For these,
  [lib/rawDecode.ts](lib/rawDecode.ts) decodes the uncompressed CFA (Bayer) data
  directly: it bins each 2×2 quad into an RGB pixel, applies black/white-level
  normalization, as-shot white balance, auto-exposure and an sRGB curve, and
  honors EXIF orientation. Compressed/lossless-JPEG raw is detected and reported
  with a clear message rather than failing opaquely.
- The model output is defensively re-clamped to valid Camera Raw ranges in
  [lib/schema.ts](lib/schema.ts) before the XMP is built. This matters more with
  Ollama than it did with OpenAI: Ollama's `format` (grammar-constrained JSON)
  enforces field shape/type but **not** `minimum`/`maximum`, so out-of-range
  numbers from the model are expected and the clamp is what actually guarantees
  valid output.
- Pinned to Next.js 14 per spec. `npm audit` flags advisories that only fully
  resolve on Next 16 (a breaking major); upgrade there if you don't need the 14 line.
