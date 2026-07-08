/**
 * Layer D (part 2) — Structured Local-LLM API route.
 *
 * POST /api/generate-preset
 * Body: PresetPayload (JSON)
 * Returns: GeneratePresetResult
 *
 * Calls a locally-running Ollama server (no API key, no external network
 * calls — everything stays on the machine). Uses Ollama's `format` parameter
 * (grammar-constrained JSON decoding) for structured output, then defensively
 * re-clamps every numeric field server-side, since Ollama's grammar enforces
 * shape/type but not numeric min/max.
 */

import { NextRequest, NextResponse } from "next/server";
import { serializePayload } from "@/lib/payload";
import { normalizeResponse, PRESET_JSON_SCHEMA } from "@/lib/schema";
import type { GeneratePresetResult, PresetPayload } from "@/lib/types";

export const runtime = "nodejs";
// Always run fresh — every image is unique, nothing to cache.
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are a professional RAW developer engine. Analyze the image metadata, hardware state, and luminance histogram distribution against the user's stylistic intent. Predict the absolute optimal non-destructive develop adjustments. You must strictly constrain numerical ranges to valid Adobe Camera Raw parameters — every field has a hard MUST-be-between range documented in the schema. Never exceed it.

Guidance:
- Read the histogram zones: heavy shadow clipping means lift shadows/blacks; heavy highlight clipping means recover highlights/whites.
- Use the channel balance to inform Temperature and Tint for creative or corrective white balance.
- Let the user's creative intent drive saturation, vibrance, contrast, and the overall mood; let the measured tonal state keep the result printable.

Color grading wheels (shadowHue/Sat/Lum, midtoneHue/Sat/Lum, highlightHue/Sat/Lum):
- These are Lightroom's three color wheels. Hue is an angle in degrees: 0=red, 30=orange, 45=warm orange, 60=yellow, 120=green, 180=cyan, 200=teal, 240=blue, 280=purple, 300=magenta.
- Saturation is the wheel's strength: 0 means that wheel does nothing; 10-25 is a subtle professional grade; 40+ is a strong stylized look.
- Classic looks: "teal & orange" = shadows toward teal (hue ~200, sat 15-30) and highlights toward orange (hue ~40, sat 10-25). "Moody cyberpunk" = shadows toward blue/cyan (hue ~220), highlights toward magenta/cyan. "Warm film" = highlights toward warm yellow (hue ~50, sat 8-15), shadows slightly green-teal.
- colorGradeBlending controls how much the wheel ranges overlap (50 is the Lightroom default; higher = smoother transition). colorGradeBalance shifts emphasis: negative pushes the grade into shadows, positive into highlights.
- Only give a wheel non-zero saturation when the user's intent calls for split-tone color; a neutral corrective edit keeps all wheel saturations at 0.
- Respond with JSON only, matching the schema exactly.`;

/** Narrow an unknown request body into a PresetPayload, or throw. */
function parsePayload(body: unknown): PresetPayload {
  if (typeof body !== "object" || body === null) {
    throw new Error("Request body must be a JSON object.");
  }
  const b = body as Record<string, unknown>;
  if (typeof b.userPrompt !== "string") {
    throw new Error("Missing 'userPrompt' string.");
  }
  if (typeof b.metadata !== "object" || b.metadata === null) {
    throw new Error("Missing 'metadata' object.");
  }
  if (typeof b.statistics !== "object" || b.statistics === null) {
    throw new Error("Missing 'statistics' object.");
  }
  return b as unknown as PresetPayload;
}

function errorResponse(message: string, status: number) {
  const body: GeneratePresetResult = { ok: false, error: message };
  return NextResponse.json(body, { status });
}

interface OllamaChatResponse {
  message?: { role: string; content: string };
  error?: string;
}

export async function POST(req: NextRequest) {
  const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/+$/, "");
  const model = process.env.OLLAMA_MODEL ?? "llama3.1";

  let payload: PresetPayload;
  try {
    payload = parsePayload(await req.json());
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Invalid request body.",
      400
    );
  }

  const userMarkdown = serializePayload(payload);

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
  const body: GeneratePresetResult = { ok: true, data };
  return NextResponse.json(body);
}
