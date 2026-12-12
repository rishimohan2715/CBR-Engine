"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import LandingHero from "@/components/LandingHero";
import EditorHeader from "@/components/EditorHeader";
import PreviewColumn from "@/components/PreviewColumn";
import ControlPanel from "@/components/ControlPanel";
import ExportPanel from "@/components/ExportPanel";
import LibraryDrawer from "@/components/LibraryDrawer";
import { useEditorStore } from "@/lib/store";
import { useEditorActions } from "@/hooks/useEditorActions";

export default function Home() {
  const init = useEditorStore((s) => s.init);
  const phase = useEditorStore((s) => s.phase);
  const error = useEditorStore((s) => s.error);
  const notice = useEditorStore((s) => s.notice);
  const libraryOpen = useEditorStore((s) => s.libraryOpen);
  const setLibraryOpen = useEditorStore((s) => s.setLibraryOpen);
  const libraryVersion = useEditorStore((s) => s.libraryVersion);
  const currentLibraryId = useEditorStore((s) => s.currentLibraryId);
  const saveCustomPreset = useEditorStore((s) => s.saveCustomPreset);

  const {
    editorRef,
    handleFile,
    handleCopilotChat,
    handleDownload,
    handleShareNow,
    handleSaveImage,
    handleCopyXmp,
    handleSaveToLibrary,
    handleOpenLibraryEntry,
  } = useEditorActions();

  const editorSectionRef = useRef<HTMLDivElement>(null);
  const [editorOpened, setEditorOpened] = useState(false);

  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);
  const resetEdits = useEditorStore((s) => s.resetEdits);

  useEffect(() => { init(); }, [init]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        if (canUndo()) undo();
      } else if (mod && e.key === "z" && e.shiftKey) {
        e.preventDefault();
        if (canRedo()) redo();
      } else if (mod && e.key === "0") {
        e.preventDefault();
        resetEdits();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [undo, redo, canUndo, canRedo, resetEdits]);

  const scrollToEditor = useCallback(() => {
    editorSectionRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const showLanding = !editorOpened;

  const openEditor = useCallback(() => {
    setEditorOpened(true);
    requestAnimationFrame(() => editorSectionRef.current?.scrollIntoView({ behavior: "smooth" }));
  }, []);

  if (showLanding) return <LandingHero onGetStarted={openEditor} />;

  return (
    <>
      <main
        ref={editorSectionRef}
        className={`mx-auto max-w-[1500px] px-3 py-5 sm:px-5 sm:py-10 lg:py-14 ${phase === "ready" ? "mobile-editor-shell" : ""}`}
      >
        <EditorHeader />

        <div className={`grid gap-6 lg:grid-cols-[1.8fr_0.9fr] ${phase === "ready" ? "mobile-editor-layout" : ""}`}>
          <PreviewColumn editorRef={editorRef} onFile={handleFile} mobileWorkspace={phase === "ready"} />

          <section className={`space-y-6 ${phase === "ready" ? "mobile-editor-controls" : ""}`}>
            <ControlPanel onCopilotChat={handleCopilotChat} />

            {error && (
              <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-300">
                {error}
              </div>
            )}

            <ExportPanel
              onDownload={handleDownload}
              onShareNow={handleShareNow}
              onSaveImage={handleSaveImage}
              onCopyXmp={handleCopyXmp}
              onSaveToLibrary={handleSaveToLibrary}
              onSavePreset={saveCustomPreset}
            />
          </section>
        </div>

        <footer className="mt-14 border-t border-edge pt-6 text-center text-xs text-gray-600">
          Ingestion, pixel analysis, and live rendering run in your browser via
          WebGL2. When you use the AI copilot, a downscaled preview plus your
          instruction are sent to the model provider you configure.
        </footer>

        <LibraryDrawer
          open={libraryOpen}
          onClose={() => setLibraryOpen(false)}
          onOpenEntry={handleOpenLibraryEntry}
          refreshKey={libraryVersion}
          activeId={currentLibraryId}
        />

        {notice && (
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
            <div className="pointer-events-auto rounded-full border border-neon/40 bg-panel/95 px-4 py-2 text-sm font-medium text-neon shadow-lg backdrop-blur">
              {notice}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
