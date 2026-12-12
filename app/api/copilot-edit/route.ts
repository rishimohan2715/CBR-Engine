import { NextRequest, NextResponse } from "next/server";
import { generateText } from "ai";
import { normalizeResponse } from "@/lib/schema";
import { serializeCopilotPayload } from "@/lib/payload";
import { getModel } from "@/lib/ai";
import { getRateLimitRPM } from "@/lib/serverConfig";
import { checkRateLimit } from "@/lib/rateLimit";
import type { CopilotRequest, CopilotResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are a professional RAW developer engine acting as an editing copilot. The user already has a develop state applied to their image (shown as "Current Develop State" in the request) — your job is to ADJUST it per their instruction, not generate a fresh preset from scratch.

MOST IMPORTANT RULE — make the edit VISIBLE. A timid, barely-perceptible change is a failure. When the user asks for a look, COMMIT to it with confident, clearly-noticeable moves. Real Lightroom edits routinely use ±20 to ±60 on the -100..100 sliders and ±0.3 to ±1.5 EV of exposure.

Respond with JSON only, matching the apply_develop_settings schema exactly. Every field in the schema is required — always return the complete state, with unchanged fields set to their current value.`;

function errorResponse(message: string, status: number) {
  const body: CopilotResult = { ok: false, error: message };
  return NextResponse.json(body, { status });
}

function getClientIP(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") || "unknown";
}

function parsePayload(body: unknown): CopilotRequest {
  if (typeof body !== "object" || body === null) throw new Error("Request body must be a JSON object.");
  const b = body as Record<string, unknown>;
  if (typeof b.instruction !== "string") throw new Error("Missing 'instruction' string.");
  if (b.instruction.length > 10_000) throw new Error("Instruction too long.");
  if (typeof b.currentSettings !== "object" || b.currentSettings === null) throw new Error("Missing 'currentSettings' object.");
  if (typeof b.metadata !== "object" || b.metadata === null) throw new Error("Missing 'metadata' object.");
  if (typeof b.statistics !== "object" || b.statistics === null) throw new Error("Missing 'statistics' object.");
  return b as unknown as CopilotRequest;
}

export async function POST(req: NextRequest) {
  const clientIP = getClientIP(req);
  const rateCheck = checkRateLimit(`copilot:${clientIP}`, getRateLimitRPM());
  if (!rateCheck.allowed) {
    const res = errorResponse("Rate limit exceeded. Try again shortly.", 429);
    res.headers.set("Retry-After", String(Math.ceil((rateCheck.retryAfterMs ?? 60000) / 1000)));
    return res;
  }

  let model;
  try { model = getModel("ollama"); }
  catch (e: any) { return errorResponse(e.message, 500); }

  let payload: CopilotRequest;
  try { payload = parsePayload(await req.json()); }
  catch (err) { return errorResponse(err instanceof Error ? err.message : "Invalid request body.", 400); }

  const userMarkdown = serializeCopilotPayload(payload);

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
    return NextResponse.json({ ok: true, data } satisfies CopilotResult);
  } catch (e: any) {
    return errorResponse(e.message || "Could not reach Ollama.", 502);
  }
}
