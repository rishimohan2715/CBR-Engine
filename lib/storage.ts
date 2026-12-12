import { CopilotConfig } from "./types";

const COPILOT_CONFIG_KEY = "cbr_engine_copilot_config";

export const DEFAULT_COPILOT_CONFIG: CopilotConfig = {
  provider: "openai",
  model: "",
};

export function loadCopilotConfig(): CopilotConfig {
  if (typeof window === "undefined") return DEFAULT_COPILOT_CONFIG;
  const stored = localStorage.getItem(COPILOT_CONFIG_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      return {
        provider: parsed.provider || DEFAULT_COPILOT_CONFIG.provider,
        model: parsed.model || "",
      };
    } catch {
      // ignore
    }
  }
  return DEFAULT_COPILOT_CONFIG;
}

export function saveCopilotConfig(config: CopilotConfig) {
  if (typeof window === "undefined") return;
  localStorage.setItem(
    COPILOT_CONFIG_KEY,
    JSON.stringify({ provider: config.provider, model: config.model })
  );
}
