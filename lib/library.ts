"use client";

/**
 * Edited-image library — a local, persistent history of the photos you've
 * worked on, cached in IndexedDB (not localStorage: the base preview images are
 * far too large for the ~5MB localStorage quota).
 *
 * Each entry stores the ORIGINAL preview image (so reopening re-applies the
 * develop settings fresh rather than baking them in twice) plus a small
 * edited-look thumbnail for the gallery and the full editor state. Nothing here
 * ever leaves the browser.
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
  /** Original, unedited preview image (jpeg data URL) used to re-open for editing. */
  baseDataUrl: string;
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

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Insert or update an entry (keyed by `id`). */
export async function saveLibraryEntry(entry: LibraryEntry): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** All entries, newest-edited first. */
export async function listLibraryEntries(): Promise<LibraryEntry[]> {
  const db = await openDB();
  try {
    const entries = await new Promise<LibraryEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as LibraryEntry[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    return entries.sort((a, b) => b.updatedAt - a.updatedAt);
  } finally {
    db.close();
  }
}

export async function deleteLibraryEntry(id: string): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function clearLibrary(): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
