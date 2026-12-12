"use client";

/**
 * Main-thread client for the raw-decode Web Worker. Spins up a worker,
 * transfers the file bytes in, and resolves with an ImagePreview once the
 * decoded bitmap is transferred back. RAW files are never silently replaced
 * with low-resolution embedded previews or a lower-quality fallback decode.
 */

import type { RawWorkerResponse } from "./rawDecode.worker";
import type { ImagePreview } from "./types";

export class WorkerUnavailableError extends Error {
  constructor() {
    super("Full-resolution RAW development requires Web Workers, which are unavailable in this browser.");
    this.name = "WorkerUnavailableError";
  }
}

export async function decodeRawViaWorker(file: File): Promise<ImagePreview> {
  if (typeof Worker === "undefined") throw new WorkerUnavailableError();

  let worker: Worker;
  try {
    worker = new Worker(new URL("./rawDecode.worker.ts", import.meta.url));
  } catch {
    throw new WorkerUnavailableError();
  }

  const buffer = await file.arrayBuffer();

  return new Promise<ImagePreview>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<RawWorkerResponse>) => {
      const data = e.data;
      worker.terminate();
      if (data.ok) {
        resolve({
          bitmap: data.bitmap,
          width: data.width,
          height: data.height,
          fromEmbeddedThumbnail: false,
        });
      } else {
        reject(new Error(data.error));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "Raw decode worker failed."));
    };
    // Transfer the buffer to avoid a copy.
    worker.postMessage(buffer, [buffer]);
  });
}
