/**
 * GET /api/share/[id] — download a previously stashed XMP preset.
 *
 * This is the URL encoded in the QR code. Served with attachment headers so
 * phones treat it as a file download (savable straight into the Files app /
 * Downloads, then importable from Lightroom mobile).
 */

import { NextRequest, NextResponse } from "next/server";
import { getShare } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const entry = getShare(params.id);
  if (!entry) {
    return new NextResponse(
      "This preset link has expired or does not exist. Generate the preset again and rescan the QR code.",
      { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }
    );
  }

  return new NextResponse(entry.xml, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${entry.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
