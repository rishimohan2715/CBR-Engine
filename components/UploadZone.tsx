"use client";

import { useCallback, useRef, useState } from "react";
import { SUPPORTED_EXTENSIONS, isSupportedFile } from "@/lib/exif";

interface UploadZoneProps {
  onFile: (file: File) => void;
  disabled?: boolean;
}

/** Drag-and-drop + click-to-browse ingestion surface (Layer A entry UI). */
export default function UploadZone({ onFile, disabled }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      setError(null);
      const file = files?.[0];
      if (!file) return;
      if (!isSupportedFile(file.name)) {
        setError(
          `Unsupported file type. Accepts: ${SUPPORTED_EXTENSIONS.join(", ")}`
        );
        return;
      }
      onFile(file);
    },
    [onFile]
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragging(false);
      if (disabled) return;
      handleFiles(e.dataTransfer.files);
    },
    [disabled, handleFiles]
  );

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-disabled={disabled}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={[
          "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition",
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
          dragging
            ? "border-neon bg-neon/5"
            : "border-edge hover:border-neon/60 hover:bg-white/[0.02]",
        ].join(" ")}
      >
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neon/10 text-neon">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M12 16V4" />
            <path d="m6 10 6-6 6 6" />
            <path d="M4 20h16" />
          </svg>
        </div>
        <p className="text-sm font-medium text-gray-100">
          Drop a RAW file or JPEG here
        </p>
        <p className="mt-1 text-xs text-gray-500">
          .CR3 · .NEF · .ARW · .DNG · .JPG — parsed locally, never uploaded
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={[...SUPPORTED_EXTENSIONS, ...SUPPORTED_EXTENSIONS.map(e => e.toUpperCase())].join(",")}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}
