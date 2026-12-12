import { NextRequest, NextResponse } from "next/server";
import { generateText } from "ai";
import { getModel } from "@/lib/ai";
import { getRateLimitRPM } from "@/lib/serverConfig";
import { checkRateLimit } from "@/lib/rateLimit";
import type { CaptureMetadata, EnhanceRequest, EnhanceResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are a photo-editing prompt writer. The user gives you a short, often vague idea for how they want a photo graded. Rewrite it into ONE rich, specific, actionable editing brief that a Lightroom colorist could follow.

Rules:
- Keep it to 1-3 sentences, no preamble, no lists, no quotes — just the rewritten instruction.
- Name concrete directions: exposure/contrast feel, where the shadows and highlights should sit, temperature/tint mood, and a specific color-grade.
- Stay faithful to the user's intent — enrich it, don't replace it.
- Write it as a direct instruction the editor can execute.
Return only the rewritten instruction text.`;

function buildUserMessage(instruction: string, metadata?: CaptureMetadata): string {
  const parts = [`User idea: ${instruction.trim()}`];
  if (metadata?.cameraModel) parts.push(`Camera: ${metadata.cameraModel}`);
  if (metadata?.lens) parts.push(`Lens: ${metadata.lens}`);
  return parts.join("\n");
}

function parsePayload(body: unknown): EnhanceRequest {
  if (typeof body !== "object" || body === null) throw new Error("Request body must be a JSON object.");
  const b = body as Record<string, unknown>;
  if (typeof b.instruction !== "string" || !b.instruction.trim()) throw new Error("Missing 'instruction' text to enhance.");
  if (b.instruction.length > 5_000) throw new Error("Instruction too long.");
  return b as unknown as EnhanceRequest;
}

function errorResponse(message: string, status: number) {
  const body: EnhanceResult = { ok: false, error: message };
  return NextResponse.json(body, { status });
}

function getClientIP(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  const clientIP = getClientIP(req);
  const rateCheck = checkRateLimit(`enhance:${clientIP}`, getRateLimitRPM());
  if (!rateCheck.allowed) {
    const res = errorResponse("Rate limit exceeded. Try again shortly.", 429);
    res.headers.set("Retry-After", String(Math.ceil((rateCheck.retryAfterMs ?? 60000) / 1000)));
    return res;
  }

  let model;
  try { model = getModel("ollama"); }
  catch (e: any) { return errorResponse(e.message, 500); }

  let payload: EnhanceRequest;
  try { payload = parsePayload(await req.json()); }
  catch (err) { return errorResponse(err instanceof Error ? err.message : "Invalid request body.", 400); }

  try {
    const result = await generateText({
      model,
      system: SYSTEM_PROMPT,
      prompt: buildUserMessage(payload.instruction, payload.metadata),
      temperature: 0.8,
    });

    const prompt = result.text.replace(/^["']|["']$/g, "").trim();
    if (!prompt) return errorResponse("Model returned an empty response.", 502);
    return NextResponse.json({ ok: true, prompt } satisfies EnhanceResult);
  } catch (e: any) {
    return errorResponse(e.message || "Could not reach Ollama.", 502);
  }
}
