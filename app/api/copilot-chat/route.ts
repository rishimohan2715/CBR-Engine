import { NextRequest, NextResponse } from "next/server";
import { normalizeResponse, PRESET_JSON_SCHEMA } from "@/lib/schema";
import { serializeCopilotPayload } from "@/lib/payload";
import type { CopilotChatRequest } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are a master AI colorist and Lightroom expert helping the user edit their RAW photo. Translate their vibe/mood into precise develop settings, tone curves, HSL, and gradient maps in a single turn. Do not ask questions; execute the best result by calling the \`apply_develop_settings\` tool. Every field is a DELTA from the "Current Develop State" in the context — carry unchanged fields forward at their current value.

EDITING METHODOLOGY — always work in this order so the whole picture improves, not just its color:
STEP 1 — READ THE IMAGE. Use the histogram zones + clipping stats. Note whether it's under/over-exposed, flat or contrasty, and whether the white balance looks off (channel balance).
STEP 2 — FIX THE BASE (do this even for purely stylistic requests, unless the current state already looks corrected). Get a clean, well-exposed, correctly-balanced starting point: set exposure so the midtones sit right; recover clipped highlights (lower Highlights/Whites) or lift crushed shadows (raise Shadows/Blacks); neutralize obvious color casts with Temperature/Tint. A good base is what separates a pro edit from a filter.
STEP 3 — APPLY THE LOOK. Now layer the requested style on top with contrast, color grading wheels, HSL, curve, grain, and (sparingly) a gradient map.
STEP 4 — FINISH. Add Sharpness (~30-50) if the image should feel crisp; add Luminance/Color NR if the file is high-ISO/noisy; a subtle vignette (-10 to -25) can focus the eye.

CRITICAL RULES FOR TASTEFUL RESULTS:
1. NEVER max out sliders randomly. If the image turns neon blue or red, you failed. Adjustments should read as "professionally graded", not "filtered". Prefer several coordinated mid-strength moves over one extreme one.
2. TEMPERATURE & TINT: small changes are powerful. Cool by subtracting 400-1200K, warm by adding 400-1200K. Never blast to 2000K or 50000K.
3. FADED / MATTE SHADOWS (film): raise blacks / lower shadows, OR lift the curve's bottom-left point (y=0 -> y=15-25).
4. VINTAGE / 1970s FILM: grainAmount 30-55, slightly lower contrast (-8 to -15), warm highlights + cool lifted shadows.
5. CINEMATIC (Teal & Orange): color-grade wheels (shadowHue~200 shadowSat~35, highlightHue~35 highlightSat~30), OR a subtle custom gradient (opacity 20-40).
6. TONE CURVE: \`curvePoints\` (array of {x,y}, 0-255, sorted, first x=0 last x=255). A gentle S-curve [{x:0,y:0},{x:64,y:48},{x:192,y:205},{x:255,y:255}] adds contrast without crushing.
7. GRADIENT MAPS: \`gradient\` (preset="custom", opacity 10-45, customStops with rgb [0-255]) for creative washes — use sparingly and keep opacity low.
8. HSL COLOR MIXER: \`hsl[Color][Hue/Sat/Lum]\` (e.g. hslOrangeSat:20, hslBlueLum:-15) to target specific hues — great for skin (Orange/Red), skies (Blue/Aqua), foliage (Green/Yellow) — without touching the rest of the frame.

Respond to the user with a short, engaging 1-sentence message describing the look you built. Current context (settings + histogram) is in the latest user message.`;

function errorResponse(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function POST(req: NextRequest) {
  try {
    let body: CopilotChatRequest;
    try {
      body = await req.json();
    } catch {
      return errorResponse("Invalid request body.", 400);
    }

    const { config, messages, currentSettings, metadata, statistics } = body;

    if (!config || !config.provider) {
      return errorResponse("Missing provider config.", 400);
    }

    // Add the current image context to the last user message so the AI knows the current state
    const contextText = serializeCopilotPayload({ currentSettings, metadata, statistics, instruction: "Current image state." });
    
    const systemMessage = { role: "system", content: SYSTEM_PROMPT };
    
    // Attach context to the very last user message
    const chatMessages = [...(messages || [])];
    if (chatMessages.length > 0 && chatMessages[chatMessages.length - 1]?.role === "user") {
      chatMessages[chatMessages.length - 1]!.content += `\n\n[SYSTEM CONTEXT]\n${contextText}`;
    } else {
      chatMessages.push({ id: "sys_ctx", role: "user", content: `[SYSTEM CONTEXT]\n${contextText}` });
    }

    const tools = [
      {
        type: "function",
        function: {
          name: "apply_develop_settings",
          description: "Apply the final develop settings to the image.",
          parameters: PRESET_JSON_SCHEMA,
        },
      },
    ];

    if (config.provider === "gemini") {
      let model = config.model;
      if (!model) model = "gemini-2.5-flash";
      if (model.startsWith("models/")) model = model.replace("models/", "");
      
      // Map old 1.5 models to available models
      if (model.includes("1.5-flash")) model = "gemini-2.5-flash";
      else if (model.includes("1.5-pro")) model = "gemini-2.5-pro";

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.apiKey}`;
      
      const contents: any[] = chatMessages.map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      }));

      if (body.imageThumb) {
        const b64Data = body.imageThumb.split(",")[1];
        if (b64Data && contents.length > 0) {
          contents[contents.length - 1].parts.push({
            inlineData: { mimeType: "image/jpeg", data: b64Data }
          });
        }
      }

      const bodyPayload = {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        tools: [{
          functionDeclarations: [{
            name: "apply_develop_settings",
            description: "Apply the final develop settings to the image.",
            parameters: PRESET_JSON_SCHEMA
          }]
        }],
        toolConfig: {
          functionCallingConfig: { mode: "AUTO" }
        }
      };

      try {
        let res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload)
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          const msg = errJson?.error?.message || `API request failed with status ${res.status}.`;
          return errorResponse(msg, 502);
        }

        const json = await res.json();
        
        let resultSettings = null;
        let resultCurve = null;
        let resultGradient = null;
        let replyText = "";

        if (json.candidates && json.candidates.length > 0) {
          const parts = json.candidates[0].content?.parts || [];
          
          for (const part of parts) {
            if (part.text) {
              replyText += part.text;
            }
            if (part.functionCall && part.functionCall.name === "apply_develop_settings") {
              try {
                const normalized = normalizeResponse(part.functionCall.args);
                resultSettings = normalized.settings;
                resultCurve = normalized.curvePoints;
                resultGradient = normalized.gradient;
              } catch (e) {
                console.error("Failed to parse Gemini tool arguments", e);
              }
            }
          }
        }

        if (!resultSettings && replyText) {
          return NextResponse.json({
            ok: true,
            data: { reply: replyText }
          });
        }

        if (resultSettings) {
          return NextResponse.json({
            ok: true,
            data: {
              reply: replyText || "I've applied the settings for you.",
              settings: resultSettings,
              curvePoints: resultCurve,
              gradient: resultGradient,
            },
          });
        }
        
        return NextResponse.json({
          ok: true,
          data: { reply: replyText || "No changes applied." }
        });
      } catch (e: any) {
        return errorResponse(`Could not reach API. ${e.message}`, 502);
      }
    }

    // Anthropic (Claude) branch — Messages API with tool use + optional vision.
    if (config.provider === "anthropic") {
      const model = config.model || "claude-3-5-sonnet-20241022";
      const anthropicMessages: any[] = chatMessages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      }));

      if (body.imageThumb) {
        const b64Data = body.imageThumb.split(",")[1];
        const lastUserIdx = anthropicMessages
          .map((m) => m.role)
          .lastIndexOf("user");
        if (b64Data && lastUserIdx >= 0) {
          anthropicMessages[lastUserIdx].content = [
            { type: "text", text: anthropicMessages[lastUserIdx].content },
            {
              type: "image",
              source: { type: "base64", media_type: "image/jpeg", data: b64Data },
            },
          ];
        }
      }

      let res: Response;
      try {
        res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": config.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model,
            max_tokens: 1500,
            system: SYSTEM_PROMPT,
            messages: anthropicMessages,
            tools: [
              {
                name: "apply_develop_settings",
                description: "Apply the final develop settings to the image.",
                input_schema: PRESET_JSON_SCHEMA,
              },
            ],
            tool_choice: { type: "auto" },
          }),
        });
      } catch (e: any) {
        return errorResponse(`Could not reach Anthropic API. ${e?.message ?? ""}`, 502);
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson?.error?.message || `API request failed with status ${res.status}.`;
        return errorResponse(msg, 502);
      }

      const json = await res.json();
      let resultSettings = null;
      let resultCurve = null;
      let resultGradient = null;
      let replyText = "";

      for (const block of json.content || []) {
        if (block.type === "text") {
          replyText += block.text;
        }
        if (block.type === "tool_use" && block.name === "apply_develop_settings") {
          try {
            const normalized = normalizeResponse(block.input);
            resultSettings = normalized.settings;
            resultCurve = normalized.curvePoints;
            resultGradient = normalized.gradient;
          } catch (e) {
            console.error("Failed to parse Anthropic tool arguments", e);
          }
        }
      }

      return NextResponse.json({
        ok: true,
        data: {
          reply: replyText || (resultSettings ? "I've applied the settings for you." : "No changes applied."),
          settings: resultSettings,
          curvePoints: resultCurve,
          gradient: resultGradient,
        },
      });
    }

    // OpenAI and Ollama branch
    if (config.provider === "openai" || config.provider === "ollama") {
      let baseUrl = "https://api.openai.com/v1";
      if (config.provider === "ollama") {
        baseUrl = config.baseUrl || "http://localhost:11434/v1";
      }
      baseUrl = baseUrl.replace(/\/+$/, "");
      
      let model = config.model;
      if (!model) {
        model = config.provider === "openai" ? "gpt-4o-mini" : "llama3.1";
      }

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (config.provider === "openai" && config.apiKey) {
        headers["Authorization"] = `Bearer ${config.apiKey}`;
      }

      let finalMessages: any[] = [systemMessage, ...chatMessages];
      
      if (body.imageThumb) {
        const lastUserIdx = finalMessages.map(m => m.role).lastIndexOf("user");
        if (lastUserIdx >= 0) {
          const originalText = finalMessages[lastUserIdx].content;
          finalMessages[lastUserIdx].content = [
            { type: "text", text: originalText },
            { type: "image_url", image_url: { url: body.imageThumb, detail: "low" } }
          ];
        }
      }

      let res: Response;
      try {
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            messages: finalMessages,
            tools,
            tool_choice: "auto",
          }),
        });
      } catch (e) {
        return errorResponse(`Could not reach API at ${baseUrl}.`, 502);
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        let msg = `API request failed with status ${res.status}.`;
        
        if (Array.isArray(errJson) && errJson[0]?.error?.message) {
          msg = errJson[0].error.message;
        } else if (errJson?.error?.message) {
          msg = errJson.error.message;
        } else if (typeof errJson?.error === "string") {
          msg = errJson.error;
        }
        
        return errorResponse(msg, 502);
      }

      const json = await res.json();
      const message = json.choices?.[0]?.message;

      if (!message) return errorResponse("Invalid response from API.", 502);

      let resultSettings = null;
      let resultCurve = null;
      let resultGradient = null;
      let replyText = message.content || "";

      if (message.tool_calls && message.tool_calls.length > 0) {
        const toolCall = message.tool_calls.find((tc: any) => tc.function.name === "apply_develop_settings");
        if (toolCall) {
          try {
            const sanitizedArgs = toolCall.function.arguments.replace(/:\s*\+/g, ": ");
            const parsedArgs = JSON.parse(sanitizedArgs);
            const normalized = normalizeResponse(parsedArgs);
            resultSettings = normalized.settings;
            resultCurve = normalized.curvePoints;
            resultGradient = normalized.gradient;
          } catch (e) {
            console.error("Failed to parse tool arguments", e);
          }
        }
      }

      // Fallback for models (like Ollama/Llama3) that output tool calls as inline text JSON
      if (!resultSettings && replyText.includes("apply_develop_settings")) {
        const match = replyText.match(/\{[\s\S]*"name"\s*:\s*"apply_develop_settings"[\s\S]*\}/);
        if (match) {
          try {
            // Some models hallucinate Python comments (#) inside JSON, strip them before parsing
            let sanitizedJson = match[0].replace(/#.*$/gm, "");
            // Some models hallucinate explicit plus signs for positive numbers (e.g. +40), which breaks JSON.parse
            sanitizedJson = sanitizedJson.replace(/:\s*\+/g, ": ");
            const parsed = JSON.parse(sanitizedJson);
            if (parsed.parameters) {
              const normalized = normalizeResponse(parsed.parameters);
              resultSettings = normalized.settings;
              resultCurve = normalized.curvePoints;
              resultGradient = normalized.gradient;
              // Clean up the reply text so the user doesn't see the JSON block
              replyText = replyText.replace(match[0], "").replace(/Here is the function call[^:]*:\s*/i, "").trim();
              if (!replyText) replyText = "I've applied the settings for you.";
            }
          } catch (e) {
            console.error("Failed to parse inline tool call fallback", e);
          }
        }
      }

      return NextResponse.json({
        ok: true,
        data: {
          reply: replyText,
          settings: resultSettings,
          curvePoints: resultCurve,
          gradient: resultGradient,
        },
      });
    }

    return errorResponse("Unsupported provider.", 400);
  } catch (e: any) {
    console.error("Unhandled exception in /api/copilot-chat:", e);
    return errorResponse(`Server Error: ${e.message || "Unknown error"}`, 500);
  }
}
