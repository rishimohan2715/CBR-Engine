import { CopilotConfig } from "./types";

const COPILOT_CONFIG_KEY = "xmp_preset_engine_copilot_config";

export const DEFAULT_COPILOT_CONFIG: CopilotConfig = {
  provider: "openai",
  apiKey: "",
  model: "gpt-4o-mini",
};

export function loadCopilotConfig(): CopilotConfig {
  if (typeof window === "undefined") return DEFAULT_COPILOT_CONFIG;
  const stored = localStorage.getItem(COPILOT_CONFIG_KEY);
  if (stored) {
    try {
      return { ...DEFAULT_COPILOT_CONFIG, ...JSON.parse(stored) };
    } catch {
      // ignore
    }
  }
  return DEFAULT_COPILOT_CONFIG;
}

export function saveCopilotConfig(config: CopilotConfig) {
  if (typeof window === "undefined") return;
  localStorage.setItem(COPILOT_CONFIG_KEY, JSON.stringify(config));
}
