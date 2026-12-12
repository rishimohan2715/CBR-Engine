import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { getProviderConfig } from "./serverConfig";
import type { CopilotProvider } from "./types";
import type { LanguageModel } from "ai";

export function getModel(
  provider: CopilotProvider,
  modelOverride?: string
): LanguageModel {
  const config = getProviderConfig(provider);
  if (!config) {
    throw new Error(
      `Provider "${provider}" is not configured. Add its API key to .env.local.`
    );
  }

  const modelId = modelOverride || config.model;

  switch (provider) {
    case "openai": {
      const openai = createOpenAI({ apiKey: config.apiKey });
      return openai(modelId);
    }
    case "anthropic": {
      const anthropic = createAnthropic({ apiKey: config.apiKey });
      return anthropic(modelId);
    }
    case "gemini": {
      let id = modelId;
      if (id.startsWith("models/")) id = id.replace("models/", "");
      if (id.includes("1.5-flash")) id = "gemini-2.5-flash";
      else if (id.includes("1.5-pro")) id = "gemini-2.5-pro";
      const google = createGoogleGenerativeAI({ apiKey: config.apiKey });
      return google(id);
    }
    case "ollama": {
      const baseURL =
        (config.baseUrl ?? "http://localhost:11434").replace(/\/+$/, "") + "/v1";
      const ollama = createOpenAI({ baseURL, apiKey: "ollama" });
      return ollama(modelId);
    }
    default:
      throw new Error(`Unsupported provider: ${provider}`);
  }
}
