"use client";

/**
 * Layer F — Safe Data Stream & Download Execution.
 *
 * Wraps the generated XML string in an application/xml Blob, mints a transient
 * object URL, drives a synthetic anchor click to trigger the browser download,
 * then immediately releases the object URL so we never leak blob memory.
 */

/** Trigger a browser download of `contents` as `fileName`. */
export function downloadTextFile(
  contents: string,
  fileName: string,
  mimeType = "application/xml"
): void {
  if (typeof document === "undefined") {
    throw new Error("downloadTextFile must run in the browser.");
  }

  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  // Detached anchors won't fire in every browser; attach, click, detach.
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Release on the next tick so the download has a chance to start first.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Domain-specific convenience wrapper for `.xmp` presets. */
export function downloadXmp(xml: string, fileName: string): void {
  downloadTextFile(xml, fileName, "application/xml");
}

/** Trigger a browser download of an already-built Blob (e.g. a rendered PNG). */
export function downloadBlob(blob: Blob, fileName: string): void {
  if (typeof document === "undefined") {
    throw new Error("downloadBlob must run in the browser.");
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
