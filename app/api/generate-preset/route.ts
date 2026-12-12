import { NextRequest, NextResponse } from "next/server";
import { generateText } from "ai";
import { serializePayload } from "@/lib/payload";
import { normalizeResponse } from "@/lib/schema";
import { getModel } from "@/lib/ai";
import { getRateLimitRPM } from "@/lib/serverConfig";
import { checkRateLimit } from "@/lib/rateLimit";
import type { GeneratePresetResult, PresetPayload } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are a professional RAW developer engine. Analyze the image metadata, hardware state, and luminance histogram distribution against the user's stylistic intent. Predict the absolute optimal non-destructive develop adjustments. You must strictly constrain numerical ranges to valid Adobe Camera Raw parameters — every field has a hard MUST-be-between range documented in the schema. Never exceed it.

Guidance:
- Read the histogram zones: heavy shadow clipping means lift shadows/blacks; heavy highlight clipping means recover highlights/whites.
- Use the channel balance to inform Temperature and Tint for creative or corrective white balance.
- Let the user's creative intent drive saturation, vibrance, contrast, and the overall mood; let the measured tonal state keep the result printable.
- Respond with JSON only, matching the schema exactly.`;

function errorResponse(message: string, status: number) {
  const body: GeneratePresetResult = { ok: false, error: message };
  return NextResponse.json(body, { status });
}

function getClientIP(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") || "unknown";
}

function parsePayload(body: unknown): PresetPayload {
  if (typeof body !== "object" || body === null) throw new Error("Request body must be a JSON object.");
  const b = body as Record<string, unknown>;
  if (typeof b.userPrompt !== "string") throw new Error("Missing 'userPrompt' string.");
  if (b.userPrompt.length > 10_000) throw new Error("Prompt too long.");
  if (typeof b.metadata !== "object" || b.metadata === null) throw new Error("Missing 'metadata' object.");
  if (typeof b.statistics !== "object" || b.statistics === null) throw new Error("Missing 'statistics' object.");
  return b as unknown as PresetPayload;
}

export async function POST(req: NextRequest) {
  const clientIP = getClientIP(req);
  const rateCheck = checkRateLimit(`preset:${clientIP}`, getRateLimitRPM());
  if (!rateCheck.allowed) {
    const res = errorResponse("Rate limit exceeded. Try again shortly.", 429);
    res.headers.set("Retry-After", String(Math.ceil((rateCheck.retryAfterMs ?? 60000) / 1000)));
    return res;
  }

  let model;
  try { model = getModel("ollama"); }
  catch (e: any) { return errorResponse(e.message, 500); }

  let payload: PresetPayload;
  try { payload = parsePayload(await req.json()); }
  catch (err) { return errorResponse(err instanceof Error ? err.message : "Invalid request body.", 400); }

  const userMarkdown = serializePayload(payload);

  try {
    const result = await generateText({
      model,
      system: SYSTEM_PROMPT,
      prompt: userMarkdown,
    });

    let parsed: unknown;
    try { parsed = JSON.parse(result.text); }
    catch { return errorResponse("Model returned malformed JSON.", 502); }

    const data = normalizeResponse(parsed);
    return NextResponse.json({ ok: true, data } satisfies GeneratePresetResult);
  } catch (e: any) {
    return errorResponse(e.message || "Could not reach Ollama.", 502);
  }
}
