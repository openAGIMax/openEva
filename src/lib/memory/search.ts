import { vectorSearch, ftsSearch, isVectorEnabled } from "@/db/vec";
import { db } from "@/db";
import { memoryChunks, memoryDocuments } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { generateEmbedding } from "./embeddings";

export type SearchResult = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  text: string;
  score: number;
  source: "vector" | "keyword" | "hybrid";
  /** Citation: source path (file path or URL) */
  sourcePath?: string;
  /** Citation: start line in original document */
  startLine?: number;
  /** Citation: end line in original document */
  endLine?: number;
  /** Formatted citation string: path#L{start}-L{end} */
  citation?: string;
};

/**
 * Hybrid search: vector similarity + FTS keyword, weighted merge.
 * Returns results with citation info (path + line numbers).
 */
export async function hybridSearch(
  query: string,
  opts: {
    userId: string;
    agentId?: string;
    maxResults?: number;
    vectorWeight?: number;
    keywordWeight?: number;
  },
): Promise<SearchResult[]> {
  const maxResults = opts.maxResults ?? 10;
  const vectorWeight = opts.vectorWeight ?? 0.7;
  const keywordWeight = opts.keywordWeight ?? 0.3;
  const candidateCount = maxResults * 3;

  // 1. Vector search (skipped if pgvector not available)
  let vecResults: { chunkId: string; distance: number }[] = [];
  if (isVectorEnabled()) {
    const embedding = await generateEmbedding(query);
    vecResults = await vectorSearch(embedding, candidateCount);
  }

  // 2. Full-text search (always available)
  const ftsResults = await ftsSearch(query, candidateCount);

  // 3. Merge scores
  const scoreMap = new Map<
    string,
    { vectorScore: number; keywordScore: number }
  >();

  const maxVecDist = Math.max(...vecResults.map((r) => r.distance), 1);
  for (const r of vecResults) {
    const similarity = 1 - r.distance / (maxVecDist + 1);
    scoreMap.set(r.chunkId, { vectorScore: similarity, keywordScore: 0 });
  }

  // When vector is disabled, give full weight to keyword search
  const effectiveKeywordWeight = isVectorEnabled() ? keywordWeight : 1;

  const maxRank = Math.max(...ftsResults.map((r) => Math.abs(r.rank)), 1);
  for (const r of ftsResults) {
    const normalizedRank = Math.abs(r.rank) / maxRank;
    const existing = scoreMap.get(r.chunkId);
    if (existing) {
      existing.keywordScore = normalizedRank;
    } else {
      scoreMap.set(r.chunkId, {
        vectorScore: 0,
        keywordScore: normalizedRank,
      });
    }
  }

  // 4. Fetch chunk details (with line info)
  const chunkIds = Array.from(scoreMap.keys());
  if (!chunkIds.length) return [];

  const chunks = await db
    .select()
    .from(memoryChunks)
    .where(inArray(memoryChunks.id, chunkIds));

  // 5. Fetch document metadata (title + sourcePath)
  const docIds = [...new Set(chunks.map((c) => c.documentId))];
  const docs = await db
    .select()
    .from(memoryDocuments)
    .where(inArray(memoryDocuments.id, docIds));
  const docMap = new Map(docs.map((d) => [d.id, d]));

  // 6. Merge, add citations, sort
  return chunks
    .map((chunk) => {
      const scores = scoreMap.get(chunk.id)!;
      const effectiveVectorWeight = isVectorEnabled() ? vectorWeight : 0;
      const finalScore =
        scores.vectorScore * effectiveVectorWeight +
        scores.keywordScore * effectiveKeywordWeight;
      const doc = docMap.get(chunk.documentId);

      let source: SearchResult["source"] = "vector";
      if (scores.vectorScore > 0 && scores.keywordScore > 0) {
        source = "hybrid";
      } else if (scores.keywordScore > 0) {
        source = "keyword";
      }

      // Build citation
      const sourcePath = doc?.sourcePath ?? doc?.title;
      const startLine = chunk.startLine ?? undefined;
      const endLine = chunk.endLine ?? undefined;
      let citation: string | undefined;
      if (sourcePath && startLine != null) {
        citation =
          endLine != null && endLine !== startLine
            ? `${sourcePath}#L${startLine + 1}-L${endLine + 1}`
            : `${sourcePath}#L${startLine + 1}`;
      }

      // Truncate long snippets (max 700 chars like OpenClaw)
      let text = chunk.text;
      if (text.length > 700) {
        text = text.slice(0, 650) + "\n... (truncated)";
      }

      return {
        chunkId: chunk.id,
        documentId: chunk.documentId,
        documentTitle: doc?.title ?? "Unknown",
        text,
        score: finalScore,
        source,
        sourcePath,
        startLine,
        endLine,
        citation,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);
}
