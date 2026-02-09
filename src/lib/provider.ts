import { createAnthropic } from "@ai-sdk/anthropic";

export const kimi = createAnthropic({
  baseURL: "https://api.kimi.com/coding/v1",
  apiKey: process.env.KIMI_API_KEY!,
});

export const DEFAULT_MODEL = "kimi-for-coding";

export const VALID_MODELS = ["kimi-for-coding"] as const;

/** Ensure model name is valid for Kimi API, fallback to default */
export function resolveModel(model: string | null | undefined): string {
  if (!model) return DEFAULT_MODEL;
  if ((VALID_MODELS as readonly string[]).includes(model)) return model;
  console.warn(
    `[provider] Unknown model "${model}", falling back to ${DEFAULT_MODEL}`,
  );
  return DEFAULT_MODEL;
}
