/**
 * Pre-compaction memory flush.
 *
 * When the context window is nearly full and compaction is about to run,
 * this module extracts durable memories from the full conversation before
 * older messages get summarized away. This is the last chance to capture
 * important details that would otherwise be lost in compaction.
 *
 * Inspired by OpenClaw's memory flush system.
 */

import { generateText, type CoreMessage } from "ai";
import { kimi, DEFAULT_MODEL } from "@/lib/provider";
import { db } from "@/db";
import { memoryDocuments, memoryChunks } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { createHash } from "node:crypto";
import { generateEmbedding } from "./embeddings";
import { upsertChunkVector, upsertChunkFts, isVectorEnabled } from "@/db/vec";

// ---------------------------------------------------------------------------
// Flush prompt
// ---------------------------------------------------------------------------

const FLUSH_SYSTEM_PROMPT = `You are a memory preservation assistant. The conversation is about to be compacted (summarized) because it is approaching the context window limit. Your job is to extract ALL durable information that should survive compaction.

Be thorough — this is the LAST CHANCE to capture these details before they are lost.

Extract:
- **decisions**: Key decisions made with reasoning
- **tasks**: Open tasks, todos, deadlines, commitments
- **requirements**: User requirements, constraints, specifications
- **facts**: Project names, architecture choices, API endpoints, config values, important numbers/dates
- **people**: Names, roles, contact info mentioned
- **preferences**: User preferences, workflow habits, tool choices
- **context**: Project context, background info that would be needed to resume work

Rules:
- Be comprehensive but concise. Each item should be one clear sentence.
- Include enough context so the item is understandable standalone.
- Maximum 15 items.
- If genuinely nothing worth preserving, return exactly: NONE

Output format (strict JSON):
{"items":[{"category":"decisions","content":"Chose PostgreSQL over MySQL for the new project due to JSON support needs"},{"category":"tasks","content":"Implement OAuth2 login by next Friday (March 15)"}]}`;

const FLUSH_USER_PROMPT = `Pre-compaction memory flush. Review the full conversation above and extract all durable memories that should be preserved. This conversation will be summarized shortly — capture everything important now.`;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type FlushItem = {
  category: string;
  content: string;
};

// ---------------------------------------------------------------------------
// Main flush function
// ---------------------------------------------------------------------------

/**
 * Run memory flush before compaction.
 * Extracts durable memories from the full conversation and stores them.
 *
 * @returns Number of items flushed, or 0 if nothing to flush.
 */
export async function runMemoryFlush(
  messages: CoreMessage[],
  opts: {
    userId: string;
    sessionId: string;
  },
): Promise<number> {
  if (messages.length < 4) return 0; // Too short to flush

  // Build conversation text (cap at ~50k chars to fit in context)
  const conversationText = messages
    .map((m) => {
      const content =
        typeof m.content === "string"
          ? m.content
          : JSON.stringify(m.content);
      return `[${m.role}]: ${content.slice(0, 3000)}`;
    })
    .join("\n\n");

  const truncated =
    conversationText.length > 50000
      ? conversationText.slice(-50000)
      : conversationText;

  try {
    const { text } = await generateText({
      model: kimi(DEFAULT_MODEL),
      system: FLUSH_SYSTEM_PROMPT,
      messages: [
        { role: "user", content: truncated },
        { role: "user", content: FLUSH_USER_PROMPT },
      ],
      maxTokens: 1024,
      temperature: 0.1,
    });

    const trimmed = text.trim();
    if (trimmed === "NONE" || !trimmed.startsWith("{")) return 0;

    const parsed = JSON.parse(trimmed) as { items?: FlushItem[] };
    const items = parsed.items;
    if (!Array.isArray(items) || items.length === 0) return 0;

    const valid = items
      .filter((it) => it.category && it.content?.trim())
      .slice(0, 15);

    if (valid.length > 0) {
      await storeFlushMemories(valid, opts);
    }

    console.log(
      `[memory-flush] Flushed ${valid.length} items for session ${opts.sessionId}`,
    );
    return valid.length;
  } catch (err) {
    console.warn("[memory-flush] Flush failed:", err);
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

async function storeFlushMemories(
  items: FlushItem[],
  opts: { userId: string; sessionId: string },
) {
  const today = new Date().toISOString().slice(0, 10);
  const docTitle = `memory-flush:${today}:${opts.sessionId.slice(0, 8)}`;

  const fullText = items
    .map((it) => `[${it.category}] ${it.content}`)
    .join("\n");

  const contentHash = createHash("sha256")
    .update(fullText)
    .digest("hex")
    .slice(0, 16);

  // Check for duplicate flush (same content)
  const [existing] = await db
    .select()
    .from(memoryDocuments)
    .where(
      and(
        eq(memoryDocuments.userId, opts.userId),
        eq(memoryDocuments.contentHash, contentHash),
      ),
    );
  if (existing) return;

  const [doc] = await db
    .insert(memoryDocuments)
    .values({
      userId: opts.userId,
      title: docTitle,
      source: "session" as const,
      contentHash,
      chunkCount: 1,
    })
    .returning();

  const [chunk] = await db
    .insert(memoryChunks)
    .values({
      documentId: doc.id,
      chunkIndex: 0,
      text: fullText,
      model: "memory-flush",
      contentHash,
    })
    .returning();

  if (isVectorEnabled()) {
    const embedding = await generateEmbedding(fullText);
    await upsertChunkVector(chunk.id, embedding);
  }
  await upsertChunkFts(chunk.id, fullText);
}
