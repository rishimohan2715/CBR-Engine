"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

interface QrShareProps {
  /** The LAN-reachable download URL to encode. */
  url: string;
  /** Seconds until the link expires (display hint only). */
  expiresInSeconds: number;
}

/**
 * Renders the share URL as a scannable QR code. Scanning it on a phone that's
 * on the same Wi-Fi downloads the .xmp directly.
 */
export default function QrShare({ url, expiresInSeconds }: QrShareProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    QRCode.toCanvas(canvas, url, {
      width: 176,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0a0a0f", light: "#ffffff" },
    }).catch((err: unknown) => {
      setRenderError(
        err instanceof Error ? err.message : "Could not render QR code."
      );
    });
  }, [url]);

  const minutes = Math.round(expiresInSeconds / 60);

  if (renderError) {
    return <p className="text-xs text-red-400">{renderError}</p>;
  }

  return (
    <div className="flex items-center gap-4">
      <div className="shrink-0 overflow-hidden rounded-lg bg-white p-1.5">
        <canvas ref={canvasRef} className="block" />
      </div>
      <div className="min-w-0 text-xs text-gray-400">
        <p className="font-medium text-gray-200">Scan to download on your phone</p>
        <p className="mt-1">
          Phone must be on the same Wi-Fi as this machine. Link expires in ~{minutes}{" "}
          min.
        </p>
        <p className="mt-1 break-all font-mono text-[10px] text-gray-600">{url}</p>
      </div>
    </div>
  );
}
