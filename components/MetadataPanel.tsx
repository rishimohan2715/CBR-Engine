"use client";

import type { CaptureMetadata } from "@/lib/types";

interface MetadataPanelProps {
  metadata: CaptureMetadata;
}

function shutter(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  return seconds >= 1 ? `${seconds.toFixed(1)}s` : `1/${Math.round(1 / seconds)}s`;
}

/** Read-only display of the extracted capture telemetry (Layer A output). */
export default function MetadataPanel({ metadata }: MetadataPanelProps) {
  const rows: Array<[string, string]> = [
    ["Camera", metadata.cameraModel ?? "—"],
    ["Lens", metadata.lens ?? "—"],
    ["ISO", metadata.iso !== null ? String(metadata.iso) : "—"],
    ["Aperture", metadata.fNumber !== null ? `f/${metadata.fNumber.toFixed(1)}` : "—"],
    ["Shutter", shutter(metadata.exposureTime)],
    [
      "Exp. Bias",
      metadata.exposureBias !== null ? `${metadata.exposureBias.toFixed(2)} EV` : "—",
    ],
  ];

  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[11px] uppercase tracking-wide text-gray-500">
            {label}
          </dt>
          <dd className="truncate text-sm text-gray-100" title={value}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
