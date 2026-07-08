"use client";

/**
 * User-saved presets — the looks you build by hand (or with the copilot) and
 * want to reuse across images. Persisted in localStorage; small enough to fit
 * comfortably (just DevelopSettings + optional curve/gradient, no pixels).
 * These surface in the Presets tab under a "My Presets" collection.
 */

import type { CurvePoint, DevelopSettings, GradientMapState } from "./types";

export interface CustomPreset {
  id: string;
  name: string;
  createdAt: number;
  develop: DevelopSettings;
  curvePoints?: CurvePoint[];
  gradient?: GradientMapState;
}

const KEY = "cbr_engine_custom_presets";

export function loadCustomPresets(): CustomPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as CustomPreset[];
  } catch {
    return [];
  }
}

function persist(list: CustomPreset[]): CustomPreset[] {
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {
      // Quota or serialization failure — return the in-memory list anyway so
      // the UI stays responsive; nothing here is load-bearing.
    }
  }
  return list;
}

/**
 * Add a preset, or overwrite an existing one that shares the same (case-
 * insensitive, trimmed) name. Returns the new full list, newest first.
 */
export function saveCustomPreset(
  preset: Omit<CustomPreset, "id" | "createdAt"> & { id?: string }
): CustomPreset[] {
  const list = loadCustomPresets();
  const name = preset.name.trim() || "Untitled preset";
  const existingIdx = list.findIndex(
    (p) => p.name.trim().toLowerCase() === name.toLowerCase()
  );
  const entry: CustomPreset = {
    id: preset.id ?? `custom-${Date.now()}`,
    name,
    createdAt: Date.now(),
    develop: preset.develop,
    curvePoints: preset.curvePoints,
    gradient: preset.gradient,
  };
  if (existingIdx >= 0) {
    entry.id = list[existingIdx]!.id;
    list.splice(existingIdx, 1);
  }
  return persist([entry, ...list]);
}

export function deleteCustomPreset(id: string): CustomPreset[] {
  return persist(loadCustomPresets().filter((p) => p.id !== id));
}
