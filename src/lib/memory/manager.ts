import { z } from "zod";
import { readFile, readdir, stat } from "fs/promises";
import { join, resolve, relative } from "path";
import type { AgentTool } from "@/lib/tools/types";
import type { SandboxProviderWithWorkspace } from "@/lib/sandbox";
import { hybridSearch } from "./search";
import { generateEmbedding } from "./embeddings";
import { chunkText } from "./chunking";
import {
  upsertChunkVector,
  upsertChunkFts,
  deleteDocumentVectors,
  isVectorEnabled,
} from "@/db/vec";
import { db } from "@/db";
import { memoryDocuments, memoryChunks } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { createHash } from "node:crypto";
import { invalidateSync } from "./sync-cache";

export class MemoryManager {
  constructor(
    private opts: {
      userId: string;
      agentId?: string;
      workspacePath?: string;
      sandbox?: SandboxProviderWithWorkspace;
    },
  ) {}

  // -----------------------------------------------------------------------
  // Index a document: chunk -> embedding -> store
  // Supports incremental indexing via content hash detection.
  // -----------------------------------------------------------------------

  async indexDocument(params: {
    title: string;
    content: string;
    source: "upload" | "url" | "text" | "session" | "file-sync";
    sourcePath?: string;
  }) {
    const contentHash = createHash("sha256")
      .update(params.content)
      .digest("hex")
      .slice(0, 16);

    // Incremental: check if already indexed with same hash
    const [existing] = await db
      .select()
      .from(memoryDocuments)
      .where(
        and(
          eq(memoryDocuments.userId, this.opts.userId),
          eq(memoryDocuments.contentHash, contentHash),
        ),
      );
    if (existing) return existing;

    // If same sourcePath exists with different hash, delete old version first
    if (params.sourcePath) {
      const [old] = await db
        .select()
        .from(memoryDocuments)
        .where(
          and(
            eq(memoryDocuments.userId, this.opts.userId),
            eq(memoryDocuments.sourcePath, params.sourcePath),
          ),
        );
      if (old) {
        await this.deleteDocument(old.id);
      }
    }

    // 1. Chunk text
    const chunks = chunkText(params.content);

    // 2. Create document record
    const [doc] = await db
      .insert(memoryDocuments)
      .values({
        userId: this.opts.userId,
        agentId: this.opts.agentId ?? null,
        title: params.title,
        source: params.source,
        sourcePath: params.sourcePath,
        contentHash,
        chunkCount: chunks.length,
      })
      .returning();

    // 3. Store each chunk, generate embeddings only if pgvector available
    for (const chunk of chunks) {
      const [chunkRecord] = await db
        .insert(memoryChunks)
        .values({
          documentId: doc.id,
          chunkIndex: chunk.index,
          text: chunk.text,
          startLine: chunk.startLine,
          endLine: chunk.endLine,
          model: "embo-01",
          contentHash: createHash("sha256")
            .update(chunk.text)
            .digest("hex")
            .slice(0, 16),
        })
        .returning();

      if (isVectorEnabled()) {
        const embedding = await generateEmbedding(chunk.text);
        await upsertChunkVector(chunkRecord.id, embedding);
      }
      await upsertChunkFts(chunkRecord.id, chunk.text);
    }

    return doc;
  }

  // -----------------------------------------------------------------------
  // Delete document and all its indexes
  // -----------------------------------------------------------------------

  async deleteDocument(documentId: string) {
    const chunks = await db
      .select()
      .from(memoryChunks)
      .where(eq(memoryChunks.documentId, documentId));
    const chunkIds = chunks.map((c) => c.id);

    // Delete from vector + FTS virtual tables
    await deleteDocumentVectors(chunkIds);

    // Delete chunk records
    await db.delete(memoryChunks)
      .where(eq(memoryChunks.documentId, documentId));

    // Delete document record
    await db.delete(memoryDocuments)
      .where(eq(memoryDocuments.id, documentId));
  }

  // -----------------------------------------------------------------------
  // Sync workspace memory files (MEMORY.md + memory/*.md)
  // Incremental: only re-indexes files whose content hash changed.
  // -----------------------------------------------------------------------

  async syncWorkspaceFiles(workspaceDir: string): Promise<{
    indexed: string[];
    skipped: string[];
    errors: string[];
  }> {
    const result = { indexed: [] as string[], skipped: [] as string[], errors: [] as string[] };
    const sandbox = this.opts.sandbox;

    // Collect memory files: { name, relPath }
    const files: { name: string; relPath: string }[] = [];
    console.log("[memory-sync] Starting workspace sync for user:", this.opts.userId);

    if (sandbox) {
      // Sandbox mode: read via provider
      for (const name of ["MEMORY.md", "memory.md"]) {
        const exists = await sandbox.workspaceExists(name);
        if (exists) {
          files.push({ name, relPath: name });
          break;
        }
      }

      const memEntries = await sandbox.readWorkspaceDir("memory");
      for (const entry of memEntries) {
        if (!entry.isDirectory && entry.path.endsWith(".md")) {
          const filename = entry.path.split("/").pop() ?? entry.path;
          // Normalize: always use memory/{filename} as relPath regardless of provider
          const relPath = entry.path.startsWith("memory/")
            ? entry.path
            : `memory/${filename}`;
          files.push({ name: `memory/${filename}`, relPath });
        }
      }
    } else {
      // Legacy local filesystem mode
      const dir = resolve(workspaceDir);

      for (const name of ["MEMORY.md", "memory.md"]) {
        const filePath = join(dir, name);
        try {
          await stat(filePath);
          files.push({ name, relPath: name });
          break;
        } catch {
          // Not found
        }
      }

      const memoryDir = join(dir, "memory");
      try {
        const entries = await readdir(memoryDir, { withFileTypes: true });
        for (const entry of entries) {
          if (
            entry.isFile() &&
            entry.name.endsWith(".md") &&
            !entry.name.startsWith(".")
          ) {
            files.push({
              name: `memory/${entry.name}`,
              relPath: `memory/${entry.name}`,
            });
          }
        }
      } catch {
        // No memory/ directory
      }
    }

    console.log("[memory-sync] Found", files.length, "workspace files:", files.map(f => f.relPath));

    // Index each file (incremental)
    const syncedSourcePaths = new Set<string>();
    for (const file of files) {
      try {
        let content: string;
        if (sandbox) {
          content = await sandbox.readWorkspaceFile(file.relPath);
        } else {
          const dir = resolve(workspaceDir);
          content = await readFile(join(dir, file.relPath), "utf-8");
        }

        if (!content.trim()) {
          result.skipped.push(file.name);
          continue;
        }

        const doc = await this.indexDocument({
          title: file.name,
          content,
          source: "file-sync",
          sourcePath: file.relPath,
        });
        syncedSourcePaths.add(file.relPath);

        const contentHash = createHash("sha256")
          .update(content)
          .digest("hex")
          .slice(0, 16);
        if (doc.contentHash === contentHash && doc.chunkCount && doc.chunkCount > 0) {
          result.indexed.push(file.name);
        } else {
          result.indexed.push(file.name);
        }
      } catch (err) {
        result.errors.push(
          `${file.name}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // Cleanup: remove stale documents no longer backed by R2 files
    // Keep only: current file-sync docs + user uploads/urls
    const KEEP_SOURCES = new Set(["upload", "url"]);
    const allUserDocs = await db
      .select()
      .from(memoryDocuments)
      .where(eq(memoryDocuments.userId, this.opts.userId));

    for (const doc of allUserDocs) {
      // Always keep user-uploaded / URL documents
      if (KEEP_SOURCES.has(doc.source)) continue;

      // Keep file-sync docs that still match a current R2 file
      if (doc.source === "file-sync" && doc.sourcePath && syncedSourcePaths.has(doc.sourcePath)) {
        continue;
      }

      // Delete everything else: session, auto-extract, orphaned file-sync, text, etc.
      await this.deleteDocument(doc.id);
      console.log("[memory-sync] Cleaned up stale document:", doc.title, `(source: ${doc.source})`);
    }

    return result;
  }

  // -----------------------------------------------------------------------
  // Generate agent tools: memory_search + memory_get + memory_write
  // -----------------------------------------------------------------------

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  asTools(): AgentTool<any>[] {
    return [
      // Tool 1: memory_search — hybrid semantic + keyword search
      {
        name: "memory_search",
        description:
          "Search the knowledge base for relevant documents and notes. Use when the user asks about previously discussed topics, stored documents, or uploaded files.",
        parameters: z.object({
          query: z.string().describe("Natural language search query"),
          maxResults: z.number().optional().default(5),
        }),
        execute: async (params: {
          query: string;
          maxResults?: number;
        }) => {
          const results = await hybridSearch(params.query, {
            ...this.opts,
            maxResults: params.maxResults,
          });

          if (results.length === 0) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: "No relevant documents found in the knowledge base.",
                },
              ],
            };
          }

          const formatted = results
            .map((r, i) => {
              const cite = r.citation ? ` | Source: ${r.citation}` : "";
              return `[${i + 1}] **${r.documentTitle}** (score: ${r.score.toFixed(3)}${cite})\n${r.text}`;
            })
            .join("\n\n---\n\n");

          return {
            content: [{ type: "text" as const, text: formatted }],
            details: results,
          };
        },
        metadata: { source: "builtin", group: "memory" },
      },

      // Tool 2: memory_get — read specific lines from a source file
      {
        name: "memory_get",
        description:
          "Read a specific section from a memory source file by path and line range. Use after memory_search to get more context around a result.",
        parameters: z.object({
          path: z
            .string()
            .describe("Relative path of the source file (from memory_search citation)"),
          from: z
            .number()
            .int()
            .min(1)
            .describe("Start line number (1-based)"),
          lines: z
            .number()
            .int()
            .min(1)
            .max(100)
            .optional()
            .default(20)
            .describe("Number of lines to read (max 100)"),
        }),
        execute: async (params: {
          path: string;
          from: number;
          lines?: number;
        }) => {
          try {
            let content: string;
            if (this.opts.sandbox) {
              content = await this.opts.sandbox.readWorkspaceFile(params.path);
            } else {
              const baseDir = this.opts.workspacePath ?? process.cwd();
              const filePath = resolve(baseDir, params.path);
              content = await readFile(filePath, "utf-8");
            }
            const allLines = content.split("\n");
            const startIdx = Math.max(0, params.from - 1);
            const count = params.lines ?? 20;
            const slice = allLines.slice(startIdx, startIdx + count);

            const numbered = slice
              .map((line, i) => `${String(startIdx + i + 1).padStart(4)} | ${line}`)
              .join("\n");

            return {
              content: [
                {
                  type: "text" as const,
                  text: `File: ${params.path} (lines ${startIdx + 1}-${startIdx + slice.length} of ${allLines.length})\n\n${numbered}`,
                },
              ],
            };
          } catch (err) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error reading ${params.path}: ${err instanceof Error ? err.message : String(err)}`,
                },
              ],
              isError: true,
            };
          }
        },
        metadata: { source: "builtin", group: "memory" },
      },

      // Tool 3: memory_write — persist a memory entry to workspace
      {
        name: "memory_write",
        description:
          "Save a memory entry to the persistent knowledge base. Automatically appends to today's memory file (memory/YYYY-MM-DD.md). Use this whenever the user mentions names, preferences, decisions, tasks, deadlines, people, or any fact worth remembering.",
        parameters: z.object({
          content: z
            .string()
            .describe(
              "The memory content to save. Use concise markdown. Start with a clear subject (who/what).",
            ),
        }),
        execute: async (params: { content: string }) => {
          try {
            const today = new Date().toISOString().slice(0, 10);
            const filePath = `memory/${today}.md`;

            let existing = "";
            try {
              if (this.opts.sandbox) {
                existing = await this.opts.sandbox.readWorkspaceFile(filePath);
              }
            } catch {
              // File doesn't exist yet, that's fine
            }

            const separator = existing.trim() ? "\n\n" : "";
            const newContent = existing.trim() + separator + params.content.trim() + "\n";

            if (this.opts.sandbox) {
              await this.opts.sandbox.writeWorkspaceFile(filePath, newContent);
            } else {
              // Fallback: local filesystem
              const { writeFile: fsWrite, mkdir } = await import("fs/promises");
              const { join: pathJoin, dirname } = await import("path");
              const baseDir = this.opts.workspacePath ?? process.cwd();
              const fullPath = pathJoin(baseDir, filePath);
              await mkdir(dirname(fullPath), { recursive: true });
              await fsWrite(fullPath, newContent, "utf-8");
            }

            // Invalidate sync so next request re-indexes the updated file
            invalidateSync(this.opts.userId);

            const lines = newContent.split("\n").length;

            return {
              content: [
                {
                  type: "text" as const,
                  text: `Memory saved to ${filePath} (${lines} lines). Entry appended successfully.`,
                },
              ],
            };
          } catch (err) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error saving memory: ${err instanceof Error ? err.message : String(err)}`,
                },
              ],
              isError: true,
            };
          }
        },
        metadata: { source: "builtin", group: "memory" },
      },
    ];
  }
}
