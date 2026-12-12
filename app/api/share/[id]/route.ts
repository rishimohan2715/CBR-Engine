/**
 * GET /api/share/[id] — download a previously stashed XMP preset.
 * Validates the ID format before lookup.
 */

import { NextRequest, NextResponse } from "next/server";
import { getShare } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_PATTERN = /^[a-z0-9]{12}$/;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!ID_PATTERN.test(id)) {
    return new NextResponse("Invalid share ID.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const entry = getShare(id);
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
