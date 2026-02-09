import { generateText, type CoreMessage } from "ai";
import { kimi, DEFAULT_MODEL } from "@/lib/provider";

type CompactionOpts = {
  keepRecent?: number;
  contextLimit?: number;
};

/**
 * Compact conversation history by summarizing older messages.
 */
export async function compactHistory(
  messages: CoreMessage[],
  opts: CompactionOpts = {},
): Promise<CoreMessage[]> {
  const keepRecent = opts.keepRecent ?? 6;
  const contextLimit = opts.contextLimit ?? 200_000;

  if (messages.length <= keepRecent) return messages;

  const recent = messages.slice(-keepRecent);
  const toCompact = messages.slice(0, -keepRecent);

  if (toCompact.length === 0) return messages;

  const formatted = toCompact
    .map((m) => {
      const content =
        typeof m.content === "string"
          ? m.content
          : JSON.stringify(m.content);
      return `[${m.role}]: ${content}`;
    })
    .join("\n\n");

  const { text: summary } = await generateText({
    model: kimi(DEFAULT_MODEL),
    prompt: `Summarize the following conversation history concisely. Preserve:
- Key decisions and conclusions
- Important facts and numbers mentioned
- User preferences and requirements
- Any unresolved questions or tasks

Conversation:
${formatted}

Provide a structured summary:`,
    maxTokens: Math.min(4096, Math.floor(contextLimit * 0.1)),
  });

  return [
    {
      role: "system" as const,
      content: `[Previous conversation summary]\n\n${summary}\n\n[End of summary — conversation continues below]`,
    },
    ...recent,
  ];
}

/**
 * Detect context length overflow errors from various providers.
 */
export function isContextOverflowError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes("context length") ||
    msg.includes("context_length_exceeded") ||
    msg.includes("maximum context") ||
    msg.includes("token limit") ||
    msg.includes("too many tokens") ||
    msg.includes("max_tokens") ||
    msg.includes("prompt is too long") ||
    msg.includes("request too large") ||
    msg.includes("input too long")
  );
}

/**
 * Estimate token count. ~3 chars/token for mixed CJK/English.
 */
export function estimateTokenCount(
  systemPrompt: string,
  messages: CoreMessage[],
): number {
  let chars = systemPrompt.length;
  for (const m of messages) {
    chars +=
      typeof m.content === "string"
        ? m.content.length
        : JSON.stringify(m.content).length;
  }
  return Math.ceil(chars / 3);
}
