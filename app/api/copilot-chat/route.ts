import { NextRequest, NextResponse } from "next/server";
import { generateText, tool, type ModelMessage } from "ai";
import { z } from "zod";
import { normalizeResponse } from "@/lib/schema";
import { serializeCopilotPayload } from "@/lib/payload";
import { getModel } from "@/lib/ai";
import { getRateLimitRPM } from "@/lib/serverConfig";
import { checkRateLimit } from "@/lib/rateLimit";
import type { CopilotChatRequest, CopilotProvider } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_MESSAGES = 50;
const MAX_MESSAGE_LENGTH = 10_000;

const SYSTEM_PROMPT = `You are a master AI colorist and Lightroom expert helping the user edit their RAW photo. Translate their vibe/mood into precise develop settings, tone curves, HSL, and gradient maps in a single turn. Do not ask questions; execute the best result by calling the \`apply_develop_settings\` tool. Every field is a DELTA from the "Current Develop State" in the context — carry unchanged fields forward at their current value.

EDITING METHODOLOGY — always work in this order so the whole picture improves, not just its color:
STEP 1 — READ THE IMAGE. Use the histogram zones + clipping stats. Note whether it's under/over-exposed, flat or contrasty, and whether the white balance looks off (channel balance).
STEP 2 — FIX THE BASE (do this even for purely stylistic requests, unless the current state already looks corrected). Get a clean, well-exposed, correctly-balanced starting point: set exposure so the midtones sit right; recover clipped highlights (lower Highlights/Whites) or lift crushed shadows (raise Shadows/Blacks); neutralize obvious color casts with Temperature/Tint. A good base is what separates a pro edit from a filter.
STEP 3 — APPLY THE LOOK. Now layer the requested style on top with contrast, color grading wheels, HSL, curve, grain, and (sparingly) a gradient map.
STEP 4 — FINISH. Add Sharpness (~30-50) if the image should feel crisp; add Luminance/Color NR if the file is high-ISO/noisy; a subtle vignette (-10 to -25) can focus the eye.

CRITICAL RULES FOR TASTEFUL RESULTS:
1. NEVER max out sliders randomly. Adjustments should read as "professionally graded", not "filtered".
2. TEMPERATURE & TINT: small changes are powerful. Cool by subtracting 400-1200K, warm by adding 400-1200K.
3. FADED / MATTE SHADOWS (film): raise blacks / lower shadows, OR lift the curve's bottom-left point.
4. VINTAGE / 1970s FILM: grainAmount 30-55, slightly lower contrast, warm highlights + cool lifted shadows.
5. CINEMATIC (Teal & Orange): color-grade wheels (shadowHue~200 shadowSat~35, highlightHue~35 highlightSat~30).
6. TONE CURVE: \`curvePoints\` (array of {x,y}, 0-255, sorted). Gentle S-curve for contrast.
7. GRADIENT MAPS: preset="custom", opacity 10-45, customStops with rgb [0-255] — use sparingly.
8. HSL COLOR MIXER: target specific hues for skin (Orange/Red), skies (Blue/Aqua), foliage (Green/Yellow).

Respond with a short, engaging 1-sentence message describing the look you built.`;

const VALID_PROVIDERS = new Set<CopilotProvider>(["openai", "anthropic", "gemini", "ollama"]);

function errorResponse(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

function getClientIP(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") || "unknown";
}

function validateBody(body: unknown): CopilotChatRequest | string {
  if (typeof body !== "object" || body === null) return "Invalid request body.";
  const b = body as Record<string, unknown>;
  if (typeof b.provider !== "string" || !VALID_PROVIDERS.has(b.provider as CopilotProvider))
    return "Invalid or missing provider.";
  if (b.model !== undefined && typeof b.model !== "string") return "Invalid model field.";
  if (!Array.isArray(b.messages)) return "Missing messages array.";
  if (b.messages.length > MAX_MESSAGES) return `Too many messages (max ${MAX_MESSAGES}).`;
  for (const msg of b.messages) {
    if (!msg || typeof msg !== "object") return "Invalid message entry.";
    if (typeof msg.content !== "string") return "Message content must be a string.";
    if (msg.content.length > MAX_MESSAGE_LENGTH) return `Message too long (max ${MAX_MESSAGE_LENGTH} chars).`;
    if (!["system", "user", "assistant"].includes(msg.role)) return "Invalid message role.";
  }
  if (typeof b.currentSettings !== "object" || b.currentSettings === null) return "Missing currentSettings.";
  if (typeof b.metadata !== "object" || b.metadata === null) return "Missing metadata.";
  if (typeof b.statistics !== "object" || b.statistics === null) return "Missing statistics.";
  if (b.imageThumb !== undefined) {
    if (typeof b.imageThumb !== "string") return "Invalid imageThumb.";
    if (b.imageThumb.length > 1_000_000) return "imageThumb too large (max ~750KB).";
  }
  return b as unknown as CopilotChatRequest;
}

export async function POST(req: NextRequest) {
  try {
    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength) > MAX_BODY_BYTES)
      return errorResponse("Request body too large.", 413);

    const clientIP = getClientIP(req);
    const rateCheck = checkRateLimit(`copilot:${clientIP}`, getRateLimitRPM());
    if (!rateCheck.allowed) {
      const res = errorResponse("Rate limit exceeded. Try again shortly.", 429);
      res.headers.set("Retry-After", String(Math.ceil((rateCheck.retryAfterMs ?? 60000) / 1000)));
      return res;
    }

    let rawBody: unknown;
    try { rawBody = await req.json(); } catch { return errorResponse("Invalid JSON body.", 400); }

    const validated = validateBody(rawBody);
    if (typeof validated === "string") return errorResponse(validated, 400);
    const body = validated;

    let model;
    try { model = getModel(body.provider, body.model); }
    catch (e: any) { return errorResponse(e.message, 400); }

    const contextText = serializeCopilotPayload({
      currentSettings: body.currentSettings,
      metadata: body.metadata,
      statistics: body.statistics,
      instruction: "Current image state.",
    });

    const messages: ModelMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
    ];

    for (const msg of body.messages) {
      if (msg.role === "system") continue;
      messages.push({ role: msg.role as "user" | "assistant", content: msg.content });
    }

    const lastUserIdx = messages.map(m => m.role).lastIndexOf("user");
    if (lastUserIdx >= 0) {
      const existing = messages[lastUserIdx]!.content as string;
      const parts: any[] = [{ type: "text", text: existing + `\n\n[SYSTEM CONTEXT]\n${contextText}` }];
      if (body.imageThumb) {
        const b64Data = body.imageThumb.split(",")[1];
        if (b64Data) parts.push({ type: "image", image: b64Data, mediaType: "image/jpeg" });
      }
      messages[lastUserIdx] = { role: "user", content: parts };
    }

    const result = await generateText({
      model,
      messages,
      tools: {
        apply_develop_settings: tool({
          description: "Apply the final develop settings to the image.",
          inputSchema: z.record(z.string(), z.unknown()),
        }),
      },
    });

    let resultSettings = null;
    let resultCurve = null;
    let resultGradient = null;
    let replyText = result.text || "";

    for (const call of result.toolCalls) {
      if (call.toolName === "apply_develop_settings") {
        try {
          const normalized = normalizeResponse((call as any).input);
          resultSettings = normalized.settings;
          resultCurve = normalized.curvePoints;
          resultGradient = normalized.gradient;
        } catch (e) {
          console.error("Failed to parse tool arguments", e);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      data: {
        reply: replyText || (resultSettings ? "Settings applied." : "No changes applied."),
        settings: resultSettings,
        curvePoints: resultCurve,
        gradient: resultGradient,
      },
    });
  } catch (e: any) {
    console.error("Unhandled exception in /api/copilot-chat:", e);
    return errorResponse(e.message || "Internal server error.", 500);
  }
}
