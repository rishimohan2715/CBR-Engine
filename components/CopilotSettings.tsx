"use client";

import { useEffect, useState } from "react";
import type { CopilotConfig, CopilotProvider } from "@/lib/types";

interface ProviderInfo {
  provider: CopilotProvider;
  model: string;
  available: boolean;
}

interface CopilotSettingsProps {
  config: CopilotConfig;
  onSave: (config: CopilotConfig) => void;
  onCancel: () => void;
}

const PROVIDER_LABELS: Record<CopilotProvider, string> = {
  openai: "OpenAI",
  gemini: "Google Gemini",
  anthropic: "Anthropic (Claude)",
  ollama: "Ollama (Local)",
};

export default function CopilotSettings({
  config,
  onSave,
  onCancel,
}: CopilotSettingsProps) {
  const [draft, setDraft] = useState<CopilotConfig>(config);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/providers")
      .then((r) => r.json())
      .then((data) => {
        setProviders(data.providers ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleChange = (
    field: keyof CopilotConfig,
    value: string | CopilotProvider
  ) => {
    setDraft((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "provider" && prev.provider !== value) {
        next.model = "";
      }
      return next as CopilotConfig;
    });
  };

  const selectedProvider = providers.find((p) => p.provider === draft.provider);

  return (
    <div className="rounded-xl border border-edge bg-black/60 p-4">
      <h3 className="mb-4 text-sm font-semibold text-gray-200">
        Copilot Configuration
      </h3>

      {loading ? (
        <p className="text-xs text-gray-500 animate-pulse">
          Loading available providers…
        </p>
      ) : providers.length === 0 ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
          <p className="text-xs text-amber-300">
            No AI providers configured. Add API keys to your{" "}
            <code className="rounded bg-black/40 px-1 py-0.5 font-mono text-[10px]">
              .env.local
            </code>{" "}
            file and restart the server.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-gray-400">
              Provider
            </label>
            <select
              value={draft.provider}
              onChange={(e) =>
                handleChange("provider", e.target.value as CopilotProvider)
              }
              className="w-full rounded-md border border-edge bg-black/40 px-3 py-2 text-sm text-gray-200 outline-none focus:border-neon"
            >
              {providers.map((p) => (
                <option key={p.provider} value={p.provider}>
                  {PROVIDER_LABELS[p.provider]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-gray-400">
              Model Override (optional)
            </label>
            <input
              type="text"
              value={draft.model || ""}
              onChange={(e) => handleChange("model", e.target.value)}
              placeholder={selectedProvider?.model || "server default"}
              className="w-full rounded-md border border-edge bg-black/40 px-3 py-2 text-sm text-gray-200 outline-none focus:border-neon"
            />
            <p className="mt-1 text-[10px] text-gray-600">
              Leave empty to use the server-configured default.
            </p>
          </div>

          <div className="rounded-lg border border-edge bg-black/20 p-3">
            <p className="text-[11px] text-gray-500">
              API keys are configured securely on the server via environment
              variables. They never leave the server or appear in your browser.
            </p>
          </div>
        </div>
      )}

      <div className="mt-5 flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-xs text-gray-400 hover:text-white"
        >
          Cancel
        </button>
        <button
          onClick={() => onSave(draft)}
          disabled={providers.length === 0}
          className="rounded-md bg-neon px-4 py-1.5 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Save Settings
        </button>
      </div>
    </div>
  );
}
