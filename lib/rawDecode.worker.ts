/// <reference lib="webworker" />

/**
 * Web Worker wrapper for the CFA raw decoder. Keeps the ~1s decode of a
 * multi-megapixel pure-sensor DNG off the main thread so the UI stays
 * responsive during upload. Receives the raw file bytes (ArrayBuffer,
 * transferred in), returns a decoded ImageBitmap (transferred out).
 */

import { decodeCfaToRgba } from "./rawDecode";

export interface RawWorkerSuccess {
  ok: true;
  bitmap: ImageBitmap;
  width: number;
  height: number;
}
export interface RawWorkerError {
  ok: false;
  error: string;
}
export type RawWorkerResponse = RawWorkerSuccess | RawWorkerError;

self.onmessage = async (e: MessageEvent<ArrayBuffer>) => {
  try {
    const { rgba, width, height } = await decodeCfaToRgba(e.data);
    // See rawDecode.ts's decodeRawDng for why this cast is safe.
    const bitmap = await createImageBitmap(
      new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height)
    );
    const msg: RawWorkerResponse = { ok: true, bitmap, width, height };
    (self as unknown as Worker).postMessage(msg, [bitmap]);
  } catch (err) {
    const msg: RawWorkerResponse = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    (self as unknown as Worker).postMessage(msg);
  }
};
