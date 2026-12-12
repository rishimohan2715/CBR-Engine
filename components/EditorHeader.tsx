"use client";

import Logo from "@/components/Logo";
import { useEditorStore } from "@/lib/store";

const HEADER_BADGES = [
  "WebGL2 live preview",
  "AI copilot grading",
  "Film halation",
  "Lens flare",
  "Lightroom .xmp export",
  "RGB Parade scope",
];

export default function EditorHeader() {
  const setLibraryOpen = useEditorStore((s) => s.setLibraryOpen);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);
  const resetEdits = useEditorStore((s) => s.resetEdits);
  const phase = useEditorStore((s) => s.phase);

  return (
    <header className="mb-6 sm:mb-10">
      <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap sm:gap-4">
        <div className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neon/25 bg-gradient-to-br from-neon/15 to-transparent shadow-[0_0_30px_-8px_rgba(245,158,11,0.6)] sm:h-12 sm:w-12 sm:rounded-2xl">
          <span className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/5 sm:rounded-2xl" />
          <Logo size={20} className="sm:hidden" />
          <Logo size={28} className="hidden sm:block" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="whitespace-nowrap bg-gradient-to-r from-white via-white to-amber-200/80 bg-clip-text pr-2 text-lg font-semibold tracking-tight text-transparent sm:pr-0 sm:text-[2.25rem] sm:leading-none">
              CBR Engine
            </h1>
            {/* Decorative, and at phone widths it wraps to three lines and
                pushes the photo off screen — so it is desktop-only. */}
            <span className="hidden rounded-full border border-neon/30 bg-neon/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-neon sm:inline-flex">
              RAW &middot; Live &middot; AI
            </span>
          </div>
          <p className={`${phase === "ready" ? "hidden sm:block " : ""}mt-2 max-w-2xl text-xs leading-relaxed text-gray-400 sm:mt-2.5 sm:text-sm`}>
            A live color-grading studio for RAW photos. Drag sliders and color
            wheels or just{" "}
            <span className="text-gray-200">describe the look you want</span>{" "}
            and let the AI copilot grade it &mdash; every edit renders in real
            time on the GPU. Export the result as a ready-to-install Adobe
            Lightroom{" "}
            <span className="font-mono text-amber-200/90">.xmp</span> preset,
            or save your images and looks to your library.
          </p>
          <div className="mt-4 hidden flex-wrap gap-2 sm:flex">
            {HEADER_BADGES.map((b) => (
              <span
                key={b}
                className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-black/30 px-2.5 py-1 text-[11px] text-gray-400"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-neon/70" />
                {b}
              </span>
            ))}
          </div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2 sm:mt-0.5">
          {phase === "ready" && (
            <div className="flex items-center gap-1 rounded-xl border border-edge bg-black/30 p-1">
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo()}
                title="Undo (Cmd+Z)"
                className="rounded-lg p-1.5 text-gray-400 transition hover:bg-neon/10 hover:text-neon disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="1 4 1 10 7 10" />
                  <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                </svg>
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo()}
                title="Redo (Cmd+Shift+Z)"
                className="rounded-lg p-1.5 text-gray-400 transition hover:bg-neon/10 hover:text-neon disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.13-9.36L23 10" />
                </svg>
              </button>
              <button
                type="button"
                onClick={resetEdits}
                title="Reset all (Cmd+0)"
                className="rounded-lg p-1.5 text-gray-400 transition hover:bg-red-500/10 hover:text-red-400"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-edge bg-black/30 px-3 py-2 text-sm font-semibold text-gray-300 transition hover:border-neon/50 hover:text-neon"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
            Library
          </button>
        </div>
      </div>
    </header>
  );
}
