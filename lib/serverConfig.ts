/**
 * Server-side provider configuration — reads API keys from environment
 * variables only. Keys never leave the server or appear in client bundles.
 */

import type { CopilotProvider } from "./types";

export interface ServerProviderConfig {
  provider: CopilotProvider;
  apiKey: string;
  baseUrl?: string;
  model: string;
}

export function getProviderConfig(
  provider: CopilotProvider
): ServerProviderConfig | null {
  switch (provider) {
    case "openai": {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) return null;
      return {
        provider: "openai",
        apiKey,
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      };
    }
    case "anthropic": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) return null;
      return {
        provider: "anthropic",
        apiKey,
        model:
          process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
      };
    }
    case "gemini": {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) return null;
      return {
        provider: "gemini",
        apiKey,
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      };
    }
    case "ollama":
      return {
        provider: "ollama",
        apiKey: "",
        baseUrl:
          process.env.OLLAMA_BASE_URL || "http://localhost:11434",
        model: process.env.OLLAMA_MODEL || "llama3.1",
      };
    default:
      return null;
  }
}

export function getAvailableProviders(): CopilotProvider[] {
  const providers: CopilotProvider[] = [];
  if (process.env.OPENAI_API_KEY) providers.push("openai");
  if (process.env.ANTHROPIC_API_KEY) providers.push("anthropic");
  if (process.env.GEMINI_API_KEY) providers.push("gemini");
  providers.push("ollama");
  return providers;
}

export function getRateLimitRPM(): number {
  const env = process.env.RATE_LIMIT_RPM;
  if (env) {
    const n = parseInt(env, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 20;
}
