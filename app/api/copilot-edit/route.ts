/**
 * Layer D copilot variant — edits the SAME live develop state the manual
 * controls (sliders, color wheels) edit, instead of blindly generating a
 * fresh preset from nothing.
 *
 * POST /api/copilot-edit
 * Body: CopilotRequest { currentSettings, instruction, metadata, statistics }
 * Returns: CopilotResult
 *
 * Sibling to /api/generate-preset (kept for now as a rollback path) rather
 * than a replacement, since the request shape is meaningfully different.
 * Same local Ollama call, same clamp/normalize pass — only the payload
 * serialization and system prompt differ.
 */

import { NextRequest, NextResponse } from "next/server";
import { serializeCopilotPayload } from "@/lib/payload";
import { normalizeResponse, PRESET_JSON_SCHEMA } from "@/lib/schema";
import type { CopilotRequest, CopilotResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are a professional RAW developer engine acting as an editing copilot. The user already has a develop state applied to their image (shown as "Current Develop State" in the request) — your job is to ADJUST it per their instruction, not generate a fresh preset from scratch.

MOST IMPORTANT RULE — make the edit VISIBLE. A timid, barely-perceptible change is a failure. When the user asks for a look, COMMIT to it with confident, clearly-noticeable moves. Real Lightroom edits routinely use ±20 to ±60 on the -100..100 sliders and ±0.3 to ±1.5 EV of exposure. Use that range. Do not nudge a value by 3 points and call it done.

Guidance:
- Treat the instruction as a delta relative to the current state. If it says "more contrast", meaningfully increase the CURRENT contrast (e.g. +25 to +45), don't reset it to a generic default. Carry forward every field's current value unless the instruction or a full-restyle request implies otherwise.
- If the instruction is a full restyle request ("turn this into a moody film look"), set values decisively across tone, color, presence AND the color-grading wheels so the whole frame clearly transforms — while still respecting the measured histogram/clipping state so the result stays printable.
- Read the histogram zones: heavy shadow clipping means lift shadows/blacks; heavy highlight clipping means recover highlights/whites.
- Use the channel balance to inform Temperature and Tint for creative or corrective white balance. For "warmer"/"cooler" moves, shift Temperature by 400-1500K, not 50K.

Color grading wheels — this is your strongest tool for a "look", so use it liberally for any stylistic request. Each of the three regions is INDEPENDENT and has five fields:
- Shadows: shadowHue, shadowSat, shadowLum, shadowBlending, shadowBalance
- Midtones: midtoneHue, midtoneSat, midtoneLum, midtoneBlending, midtoneBalance
- Highlights: highlightHue, highlightSat, highlightLum, highlightBlending, highlightBalance
Field meanings:
- Hue is an angle in degrees: 0=red, 30=orange, 60=yellow, 120=green, 180=cyan, 200=teal, 240=blue, 300=magenta.
- Sat is that region's strength: 0 means it does nothing. To be visible a graded region needs Sat around 25-60. A classic teal-shadows / orange-highlights cinematic grade is shadowHue~190 shadowSat~40, highlightHue~35 highlightSat~35.
- Lum shifts that region's brightness (-100..100).
- Blending (0..100, default 50) is that region's mask WIDTH — higher lets it bleed into neighbouring tones.
- Balance (-100..100, default 0) shifts that region's mask CENTER along the tonal range.
- Only touch a region's fields when the instruction is stylistic/color-related; leave them at their current values for purely tonal requests ("brighter", "more contrast"). Usually Hue/Sat are enough — only move Blending/Balance when you specifically want to widen, narrow, or reposition a region's reach.

Respond with JSON only, matching the schema exactly. Every field in the schema is required — always return the complete state, with unchanged fields set to their current value.`;

function parsePayload(body: unknown): CopilotRequest {
  if (typeof body !== "object" || body === null) {
    throw new Error("Request body must be a JSON object.");
  }
  const b = body as Record<string, unknown>;
  if (typeof b.instruction !== "string") {
    throw new Error("Missing 'instruction' string.");
  }
  if (typeof b.currentSettings !== "object" || b.currentSettings === null) {
    throw new Error("Missing 'currentSettings' object.");
  }
  if (typeof b.metadata !== "object" || b.metadata === null) {
    throw new Error("Missing 'metadata' object.");
  }
  if (typeof b.statistics !== "object" || b.statistics === null) {
    throw new Error("Missing 'statistics' object.");
  }
  return b as unknown as CopilotRequest;
}

function errorResponse(message: string, status: number) {
  const body: CopilotResult = { ok: false, error: message };
  return NextResponse.json(body, { status });
}

interface OllamaChatResponse {
  message?: { role: string; content: string };
  error?: string;
}

export async function POST(req: NextRequest) {
  const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/+$/, "");
  const model = process.env.OLLAMA_MODEL ?? "llama3.1";

  let payload: CopilotRequest;
  try {
    payload = parsePayload(await req.json());
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Invalid request body.",
      400
    );
  }

  const userMarkdown = serializeCopilotPayload(payload);

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userMarkdown },
        ],
        format: PRESET_JSON_SCHEMA,
      }),
    });
  } catch {
    return errorResponse(
      `Could not reach Ollama at ${baseUrl}. Make sure it's running (\`ollama serve\`) and that model "${model}" is pulled (\`ollama pull ${model}\`).`,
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
    const message = json.error ?? `Ollama request failed with status ${res.status}.`;
    const hint = message.toLowerCase().includes("not found")
      ? ` Run: ollama pull ${model}`
      : "";
    return errorResponse(`${message}${hint}`, 502);
  }

  const content = json.message?.content;
  if (!content) {
    return errorResponse("Model returned an empty response.", 502);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return errorResponse("Model returned malformed JSON.", 502);
  }

  const data = normalizeResponse(parsed);
  const body: CopilotResult = { ok: true, data };
  return NextResponse.json(body);
}
