/**
 * POST /api/share — stash a generated XMP and mint a LAN-reachable QR URL.
 *
 * Body: ShareRequest { fileName, xml }
 * Returns: ShareResult { ok, url, expiresInSeconds }
 */

import { NextRequest, NextResponse } from "next/server";
import { lanIPv4, putShare, MAX_XML_BYTES, SHARE_TTL_MS } from "@/lib/shareStore";
import { toXmpFileName } from "@/lib/xmp";
import { checkRateLimit } from "@/lib/rateLimit";
import type { ShareResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(message: string, status: number) {
  const body: ShareResult = { ok: false, error: message };
  return NextResponse.json(body, { status });
}

function getClientIP(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export async function POST(req: NextRequest) {
  const clientIP = getClientIP(req);
  const rateCheck = checkRateLimit(`share:${clientIP}`, 30);
  if (!rateCheck.allowed) {
    return errorResponse("Rate limit exceeded.", 429);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Request body must be JSON.", 400);
  }

  const b = (body ?? {}) as Record<string, unknown>;
  const xml = typeof b.xml === "string" ? b.xml : "";
  const rawName = typeof b.fileName === "string" ? b.fileName : "";

  if (!xml.trim()) {
    return errorResponse("Missing 'xml' string.", 400);
  }
  if (new TextEncoder().encode(xml).byteLength > MAX_XML_BYTES) {
    return errorResponse("XMP payload too large.", 413);
  }
  // Basic shape check so this endpoint only relays presets, not arbitrary blobs.
  if (!xml.includes("<x:xmpmeta") || !xml.includes("camera-raw-settings")) {
    return errorResponse("Payload does not look like a camera-raw XMP preset.", 400);
  }

  // Re-sanitize server-side; never trust a client-supplied file name.
  const fileName = toXmpFileName(rawName.replace(/\.xmp$/i, ""));
  const id = putShare(fileName, xml);

  // Build a URL the phone can reach: LAN IP + whatever port this server is on.
  const host = req.headers.get("host") ?? "localhost:3000";
  const port = host.includes(":") ? host.split(":")[1] : "80";
  const ip = lanIPv4();
  if (!ip) {
    return errorResponse(
      "Could not determine this machine's LAN IP — is it connected to a network?",
      500
    );
  }

  const result: ShareResult = {
    ok: true,
    url: `http://${ip}:${port}/api/share/${id}`,
    expiresInSeconds: Math.floor(SHARE_TTL_MS / 1000),
  };
  return NextResponse.json(result);
}
