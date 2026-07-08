"use client";

import { useCallback, useEffect, useState } from "react";
import {
  clearLibrary,
  deleteLibraryEntry,
  listLibraryEntries,
  type LibraryEntry,
} from "@/lib/library";

interface LibraryDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenEntry: (entry: LibraryEntry) => void;
  /** Bumped by the parent after a save so the gallery reloads. */
  refreshKey: number;
  /** The entry currently loaded in the editor, highlighted in the grid. */
  activeId: string | null;
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

/**
 * Slide-over gallery of previously edited images (cached in IndexedDB). Click a
 * card to reopen it in the editor with its full develop state restored.
 */
export default function LibraryDrawer({
  open,
  onClose,
  onOpenEntry,
  refreshKey,
  activeId,
}: LibraryDrawerProps) {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setEntries(await listLibraryEntries());
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void reload();
  }, [open, refreshKey, reload]);

  // Close on Escape while the drawer is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleDelete = useCallback(
    async (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      await deleteLibraryEntry(id);
      void reload();
    },
    [reload]
  );

  const handleClearAll = useCallback(async () => {
    if (!window.confirm("Remove every image from your library? This cannot be undone.")) {
      return;
    }
    await clearLibrary();
    void reload();
  }, [reload]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Scrim */}
      <button
        type="button"
        aria-label="Close library"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />

      {/* Panel */}
      <div className="relative ml-auto flex h-full w-full max-w-xl flex-col border-l border-edge bg-panel shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-edge px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">Library</h2>
            <p className="text-[11px] text-gray-500">
              {entries.length} {entries.length === 1 ? "image" : "images"} · cached in this browser
            </p>
          </div>
          <div className="flex items-center gap-2">
            {entries.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded-lg border border-edge px-2.5 py-1.5 text-[11px] font-semibold text-gray-400 transition hover:border-red-400/50 hover:text-red-300"
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-edge px-2.5 py-1.5 text-[11px] font-semibold text-gray-400 transition hover:border-neon/50 hover:text-neon"
            >
              Close
            </button>
          </div>
        </div>

        <div className="scroll-slim flex-1 overflow-y-auto p-5">
          {loading ? (
            <p className="mt-10 text-center text-sm text-gray-500">Loading…</p>
          ) : entries.length === 0 ? (
            <div className="mt-16 text-center">
              <p className="text-sm font-medium text-gray-300">Nothing saved yet</p>
              <p className="mx-auto mt-2 max-w-xs text-xs leading-relaxed text-gray-500">
                Edit a photo, then use <span className="text-neon">Save to library</span> in
                the export panel. Your images and their looks are cached here on
                this device.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {entries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onOpenEntry(entry)}
                  className={[
                    "group relative overflow-hidden rounded-xl border text-left transition",
                    entry.id === activeId
                      ? "border-neon/70 ring-1 ring-neon/40"
                      : "border-edge hover:border-neon/40",
                  ].join(" ")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={entry.thumb}
                    alt={entry.presetName}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <span
                    role="button"
                    tabIndex={-1}
                    onClick={(e) => handleDelete(e, entry.id)}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-xs text-gray-300 opacity-0 transition hover:bg-red-500/80 hover:text-white group-hover:opacity-100"
                    title="Delete from library"
                  >
                    ×
                  </span>
                  <div className="px-2.5 py-2">
                    <p className="truncate text-xs font-semibold text-gray-100">
                      {entry.presetName}
                    </p>
                    <p className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-gray-500">
                      <span className="truncate font-mono">{entry.fileName}</span>
                      <span className="shrink-0">{relativeTime(entry.updatedAt)}</span>
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
