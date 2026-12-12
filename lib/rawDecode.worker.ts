/// <reference lib="webworker" />

/**
 * Full-resolution RAW development in a worker. The sensor data is demosaiced
 * at native dimensions; embedded camera thumbnails and half-size modes are
 * deliberately excluded from the editing path.
 */

import { FlashRaw } from "flashraw";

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
  let raw: FlashRaw | undefined;
  try {
    raw = await FlashRaw.open(e.data);
    const frame = await raw.decode({
      output: "rgba8",
      backend: "auto",
      demosaic: "auto",
      noiseReduction: "off",
      tone: "standard",
      highlights: "reconstruct",
      crop: true,
    });
    const imageData = frame.toImageData();
    const { width, height } = frame;
    const bitmap = await createImageBitmap(imageData);
    frame.free();
    const msg: RawWorkerResponse = { ok: true, bitmap, width, height };
    (self as unknown as Worker).postMessage(msg, [bitmap]);
  } catch (err) {
    const msg: RawWorkerResponse = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    (self as unknown as Worker).postMessage(msg);
  } finally {
    raw?.close();
  }
};
