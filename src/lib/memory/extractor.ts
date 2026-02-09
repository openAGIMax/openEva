/**
 * Automatic memory extraction from conversations.
 *
 * After each assistant reply, a lightweight LLM call identifies
 * key information worth persisting (tasks, names, preferences,
 * decisions, facts). Results are stored as "auto-extract" memory
 * documents, keeping only the distilled essentials to save space.
 */

import { generateText } from "ai";
import { kimi, DEFAULT_MODEL } from "@/lib/provider";
import { db } from "@/db";
import { memoryDocuments, memoryChunks } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { createHash } from "node:crypto";
import { upsertChunkFts, upsertChunkVector, isVectorEnabled } from "@/db/vec";
import { generateEmbedding } from "./embeddings";

// ---------------------------------------------------------------------------
// Extraction prompt
// ---------------------------------------------------------------------------

const EXTRACTION_PROMPT = `You are a memory extraction assistant. You will receive messages from [user] (the human). Extract ONLY information worth remembering long-term.

Key context: [user] is the human talking to an AI assistant. When the user says "你" (you), it refers to the AI assistant. When the user says "我" (I/me), it refers to the user themselves.

Categories:
- **tasks**: Assignments, todos, deadlines
- **preferences**: User preferences, habits, working style, tool choices
- **people**: Names, roles, relationships
- **decisions**: Conclusions, architectural choices, approaches decided
- **facts**: Important numbers, dates, project names, technical specs

Rules:
- CRITICAL: Every extracted item MUST start with an explicit subject. Never use ambiguous pronouns like "其", "他", "它".
  - Use "用户" when the info is about the human
  - Use "AI助手" when the info is about the assistant
  - Use the person's actual name when about a third party
- Be extremely selective. Only extract genuinely important, reusable information.
- Skip greetings, small talk, transient debugging details, raw code snippets.
- Each item must be a single concise sentence (under 100 chars).
- Maximum 5 items total. If nothing worth remembering, return exactly: NONE

Examples of correct extraction:
- User says "我叫张三" → {"category":"people","content":"用户的名字是张三"}
- User says "记住你叫小红" → {"category":"facts","content":"AI助手被用户命名为小红"}
- User says "我喜欢用VS Code" → {"category":"preferences","content":"用户喜欢使用VS Code"}
- User says "我同事王伟负责后端" → {"category":"people","content":"用户的同事王伟负责后端"}
- User says "项目3月15号上线" → {"category":"tasks","content":"项目上线截止日期为3月15号"}

Output format (strict JSON):
{"items":[{"category":"people","content":"用户的名字是张三"},{"category":"facts","content":"AI助手被用户命名为小红"}]}`;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExtractedItem = {
  category: "tasks" | "preferences" | "people" | "decisions" | "facts";
  content: string;
};

// ---------------------------------------------------------------------------
// Main extraction function
// ---------------------------------------------------------------------------

/**
 * Extract key memories from the latest conversation exchange.
 * Designed to run asynchronously after the response stream closes.
 *
 * @param recentMessages - The last 2-4 messages (user + assistant pairs)
 * @param opts.userId - Owner of the memories
 * @param opts.sessionId - Session for dedup/grouping
 */
export async function extractMemories(
  recentMessages: { role: string; content: string }[],
  opts: { userId: string; sessionId: string },
): Promise<ExtractedItem[]> {
  console.log("[memory-extractor] Starting extraction for session:", opts.sessionId);

  if (recentMessages.length === 0) {
    console.log("[memory-extractor] No messages, skipping");
    return [];
  }

  const conversationText = recentMessages
    .map((m) => `[${m.role}]: ${m.content.slice(0, 2000)}`)
    .join("\n\n");

  console.log("[memory-extractor] Conversation text length:", conversationText.length);

  try {
    const { text } = await generateText({
      model: kimi(DEFAULT_MODEL),
      system: EXTRACTION_PROMPT,
      prompt: conversationText,
      maxTokens: 512,
      temperature: 0.1,
    });

    const trimmed = text.trim();
    console.log("[memory-extractor] LLM response:", trimmed);

    if (trimmed === "NONE" || !trimmed.startsWith("{")) {
      console.log("[memory-extractor] Nothing worth extracting");
      return [];
    }

    const parsed = JSON.parse(trimmed) as { items?: ExtractedItem[] };
    const items = parsed.items;
    if (!Array.isArray(items) || items.length === 0) {
      console.log("[memory-extractor] No valid items parsed");
      return [];
    }

    // Validate and cap at 5
    const valid = items
      .filter((it) => it.category && it.content?.trim())
      .slice(0, 5);

    console.log("[memory-extractor] Extracted items:", JSON.stringify(valid));

    if (valid.length > 0) {
      await storeExtractedMemories(valid, opts);
      console.log("[memory-extractor] Stored", valid.length, "items successfully");
    }

    return valid;
  } catch (err) {
    console.error("[memory-extractor] Extraction failed:", err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Storage: append extracted items to a per-session document
// ---------------------------------------------------------------------------

async function storeExtractedMemories(
  items: ExtractedItem[],
  opts: { userId: string; sessionId: string },
) {
  const docTitle = `auto-extract:${opts.sessionId}`;
  console.log("[memory-store] Storing items for doc:", docTitle);

  // Find existing auto-extract doc for this session
  const [existing] = await db
    .select()
    .from(memoryDocuments)
    .where(
      and(
        eq(memoryDocuments.userId, opts.userId),
        eq(memoryDocuments.title, docTitle),
        eq(memoryDocuments.source, "auto-extract" as "text"),
      ),
    );

  // Build the new text block
  const newText = items
    .map((it) => `[${it.category}] ${it.content}`)
    .join("\n");

  console.log("[memory-store] New text to store:", newText);

  const contentHash = createHash("sha256")
    .update(newText)
    .digest("hex")
    .slice(0, 16);

  if (existing) {
    console.log("[memory-store] Appending to existing doc:", existing.id);
    // Append new chunks to existing document
    const existingChunks = await db
      .select()
      .from(memoryChunks)
      .where(eq(memoryChunks.documentId, existing.id));
    const nextIndex = existingChunks.length;

    // Dedup: skip if identical content hash already stored
    const alreadyStored = existingChunks.some(
      (c) => c.contentHash === contentHash,
    );
    if (alreadyStored) {
      console.log("[memory-store] Skipped — duplicate content hash:", contentHash);
      return;
    }

    // Cap total chunks per session at 20 (prevent unbounded growth)
    if (nextIndex >= 20) {
      console.log("[memory-store] Skipped — chunk cap reached (20)");
      return;
    }

    const [chunk] = await db
      .insert(memoryChunks)
      .values({
        documentId: existing.id,
        chunkIndex: nextIndex,
        text: newText,
        model: "auto-extract",
        contentHash,
      })
      .returning();

    console.log("[memory-store] Chunk inserted:", chunk.id, "indexing...");
    if (isVectorEnabled()) {
      const embedding = await generateEmbedding(newText);
      await upsertChunkVector(chunk.id, embedding);
    }
    await upsertChunkFts(chunk.id, newText);
    console.log("[memory-store] Indexed chunk:", chunk.id, isVectorEnabled() ? "(vector + FTS)" : "(FTS only)");

    await db.update(memoryDocuments)
      .set({ chunkCount: nextIndex + 1, updatedAt: new Date() })
      .where(eq(memoryDocuments.id, existing.id));
  } else {
    console.log("[memory-store] Creating new doc for:", docTitle);
    // Create new document
    const [doc] = await db
      .insert(memoryDocuments)
      .values({
        userId: opts.userId,
        title: docTitle,
        source: "auto-extract" as "text",
        contentHash,
        chunkCount: 1,
      })
      .returning();

    const [chunk] = await db
      .insert(memoryChunks)
      .values({
        documentId: doc.id,
        chunkIndex: 0,
        text: newText,
        model: "auto-extract",
        contentHash,
      })
      .returning();

    console.log("[memory-store] Doc:", doc.id, "Chunk:", chunk.id, "indexing...");
    if (isVectorEnabled()) {
      const embedding = await generateEmbedding(newText);
      await upsertChunkVector(chunk.id, embedding);
    }
    await upsertChunkFts(chunk.id, newText);
    console.log("[memory-store] New doc indexed", isVectorEnabled() ? "(vector + FTS)" : "(FTS only)");
  }
}
