"use client";

/**
 * Edited-image library — a local, persistent history of the photos you've
 * worked on, cached in IndexedDB (not localStorage: the base preview images are
 * far too large for the ~5MB localStorage quota).
 *
 * Each entry stores the ORIGINAL preview image as a Blob (so reopening
 * re-applies the develop settings fresh rather than baking them in twice) plus
 * a small edited-look thumbnail (data URL, cheap to render directly as <img
 * src>) for the gallery and the full editor state. Nothing here ever leaves
 * the browser. The DB connection is opened once and reused across calls
 * instead of per-operation, and the base image is kept as a Blob rather than
 * a base64 data URL — IndexedDB stores Blobs natively, which avoids the ~33%
 * size overhead and the main-thread cost of base64 encode/decode.
 */

import type {
  CaptureMetadata,
  CropState,
  CurvePoint,
  DevelopSettings,
  EffectSettings,
  GradientMapState,
} from "./types";

export interface LibraryEntry {
  id: string;
  createdAt: number;
  updatedAt: number;
  presetName: string;
  fileName: string;
  fileSizeBytes: number;
  /** Small edited-look preview (jpeg data URL) shown in the gallery. */
  thumb: string;
  /** Original, unedited preview image, stored as a Blob to avoid base64 bloat. */
  base: Blob;
  baseWidth: number;
  baseHeight: number;
  fromEmbeddedThumbnail: boolean;
  metadata: CaptureMetadata;
  develop: DevelopSettings;
  curvePoints: CurvePoint[];
  crop: CropState;
  gradient: GradientMapState;
  effects: EffectSettings;
}

const DB_NAME = "cbr_engine";
const STORE = "library";
const DB_VERSION = 1;

/** Cached connection — opened once and reused, not per-operation. */
let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      dbPromise = null;
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

/** Insert or update an entry (keyed by `id`). */
export async function saveLibraryEntry(entry: LibraryEntry): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** All entries, newest-edited first. */
export async function listLibraryEntries(): Promise<LibraryEntry[]> {
  const db = await openDB();
  const entries = await new Promise<LibraryEntry[]>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as LibraryEntry[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  return entries.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteLibraryEntry(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearLibrary(): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Approximate bytes used by the library store (sums base blob + thumb sizes). */
export async function getLibraryUsageBytes(): Promise<number> {
  const entries = await listLibraryEntries();
  return entries.reduce((sum, e) => sum + e.base.size + e.thumb.length, 0);
}
