"use client";

import { useState } from "react";
import type { CopilotConfig, CopilotProvider } from "@/lib/types";

interface CopilotSettingsProps {
  config: CopilotConfig;
  onSave: (config: CopilotConfig) => void;
  onCancel: () => void;
}

export default function CopilotSettings({
  config,
  onSave,
  onCancel,
}: CopilotSettingsProps) {
  const [draft, setDraft] = useState<CopilotConfig>(config);

  const handleChange = (
    field: keyof CopilotConfig,
    value: string | CopilotProvider
  ) => {
    setDraft((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "provider" && prev.provider !== value) {
        // When provider changes, clear the model so it defaults correctly
        next.model = "";
      }
      return next as CopilotConfig;
    });
  };

  const handleSave = () => {
    onSave(draft);
  };

  return (
    <div className="rounded-xl border border-edge bg-black/60 p-4">
      <h3 className="mb-4 text-sm font-semibold text-gray-200">
        Copilot Configuration
      </h3>
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs text-gray-400">Provider</label>
          <select
            value={draft.provider}
            onChange={(e) =>
              handleChange("provider", e.target.value as CopilotProvider)
            }
            className="w-full rounded-md border border-edge bg-black/40 px-3 py-2 text-sm text-gray-200 outline-none focus:border-neon"
          >
            <option value="openai">OpenAI (Recommended)</option>
            <option value="gemini">Google Gemini</option>
            <option value="anthropic">Anthropic</option>
            <option value="ollama">Ollama (Local)</option>
          </select>
        </div>

        {draft.provider !== "ollama" && (
          <div>
            <label className="mb-1 block text-xs text-gray-400">API Key</label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => handleChange("apiKey", e.target.value)}
              placeholder={`Your ${draft.provider === "openai" ? "OpenAI" : draft.provider === "gemini" ? "Gemini" : "Anthropic"} API Key`}
              className="w-full rounded-md border border-edge bg-black/40 px-3 py-2 text-sm text-gray-200 outline-none focus:border-neon"
            />
          </div>
        )}

        {draft.provider === "ollama" && (
          <div>
            <label className="mb-1 block text-xs text-gray-400">
              Base URL (Optional)
            </label>
            <input
              type="text"
              value={draft.baseUrl || ""}
              onChange={(e) => handleChange("baseUrl", e.target.value)}
              placeholder="http://localhost:11434"
              className="w-full rounded-md border border-edge bg-black/40 px-3 py-2 text-sm text-gray-200 outline-none focus:border-neon"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs text-gray-400">
            Model (Optional)
          </label>
          <input
            type="text"
            value={draft.model || ""}
            onChange={(e) => handleChange("model", e.target.value)}
            placeholder={
              draft.provider === "openai"
                ? "gpt-4o-mini"
                : draft.provider === "gemini"
                ? "gemini-2.5-flash"
                : draft.provider === "anthropic"
                ? "claude-3-haiku-20240307"
                : "llama3.1"
            }
            className="w-full rounded-md border border-edge bg-black/40 px-3 py-2 text-sm text-gray-200 outline-none focus:border-neon"
          />
        </div>
      </div>

      <div className="mt-5 flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-xs text-gray-400 hover:text-white"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          className="rounded-md bg-neon px-4 py-1.5 text-xs font-semibold text-black hover:bg-amber-400"
        >
          Save Settings
        </button>
      </div>
    </div>
  );
}
