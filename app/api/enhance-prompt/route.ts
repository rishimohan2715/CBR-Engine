/**
 * Prompt enhancement route — expands a short/terse user instruction into a
 * vivid, specific photographic editing brief the copilot can act on decisively.
 *
 * POST /api/enhance-prompt
 * Body: EnhanceRequest { instruction, metadata? }
 * Returns: EnhanceResult
 *
 * Same local Ollama backend as the copilot route, but this call returns plain
 * text (no JSON schema) — it's a creative rewrite, not a settings prediction.
 */

import { NextRequest, NextResponse } from "next/server";
import type { CaptureMetadata, EnhanceRequest, EnhanceResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are a photo-editing prompt writer. The user gives you a short, often vague idea for how they want a photo graded. Rewrite it into ONE rich, specific, actionable editing brief that a Lightroom colorist could follow.

Rules:
- Keep it to 1-3 sentences, no preamble, no lists, no quotes — just the rewritten instruction.
- Name concrete directions: exposure/contrast feel, where the shadows and highlights should sit, temperature/tint mood, and a specific color-grade (e.g. "teal shadows, warm amber highlights").
- Stay faithful to the user's intent — enrich it, don't replace it. If they said "moody", commit to moody; don't turn it into "bright and airy".
- Write it as a direct instruction ("Deepen the shadows...", "Push a cool cyan into the...") the editor can execute.
Return only the rewritten instruction text.`;

function buildUserMessage(instruction: string, metadata?: CaptureMetadata): string {
  const parts = [`User idea: ${instruction.trim()}`];
  if (metadata?.cameraModel) parts.push(`Camera: ${metadata.cameraModel}`);
  if (metadata?.lens) parts.push(`Lens: ${metadata.lens}`);
  return parts.join("\n");
}

function parsePayload(body: unknown): EnhanceRequest {
  if (typeof body !== "object" || body === null) {
    throw new Error("Request body must be a JSON object.");
  }
  const b = body as Record<string, unknown>;
  if (typeof b.instruction !== "string" || !b.instruction.trim()) {
    throw new Error("Missing 'instruction' text to enhance.");
  }
  return b as unknown as EnhanceRequest;
}

function errorResponse(message: string, status: number) {
  const body: EnhanceResult = { ok: false, error: message };
  return NextResponse.json(body, { status });
}

interface OllamaChatResponse {
  message?: { role: string; content: string };
  error?: string;
}

export async function POST(req: NextRequest) {
  const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/+$/, "");
  const model = process.env.OLLAMA_MODEL ?? "llama3.1";

  let payload: EnhanceRequest;
  try {
    payload = parsePayload(await req.json());
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Invalid request body.", 400);
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: 0.8 },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildUserMessage(payload.instruction, payload.metadata) },
        ],
      }),
    });
  } catch {
    return errorResponse(
      `Could not reach Ollama at ${baseUrl}. Make sure it's running (\`ollama serve\`) and that model "${model}" is pulled.`,
      502
    );
  }

  let json: OllamaChatResponse;
  try {
    json = await res.json();
  } catch {
    return errorResponse("Ollama returned a non-JSON response.", 502);
  }

  if (!res.ok) {
    return errorResponse(json.error ?? `Ollama request failed with status ${res.status}.`, 502);
  }

  const content = json.message?.content?.trim();
  if (!content) {
    return errorResponse("Model returned an empty response.", 502);
  }

  // Strip any accidental surrounding quotes the model may add.
  const prompt = content.replace(/^["']|["']$/g, "").trim();
  const body: EnhanceResult = { ok: true, prompt };
  return NextResponse.json(body);
}
