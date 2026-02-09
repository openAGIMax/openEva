import { sql } from "./index";

const EMBEDDING_DIM = 1536;

/** Whether pgvector is available. Set during initVectorTables(). */
let vectorEnabled = false;

/**
 * Initialize FTS table (always) and pgvector table (if extension available).
 * Call once at startup. Safe to call repeatedly (idempotent).
 */
export async function initVectorTables() {
  // 1. Always create FTS table (pure PostgreSQL, no extensions needed)
  await sql`
    CREATE TABLE IF NOT EXISTS memory_chunks_fts (
      chunk_id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', text)) STORED
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS memory_chunks_fts_tsv_idx
    ON memory_chunks_fts USING GIN(tsv)
  `;

  // 2. Try to enable pgvector — if not installed, skip gracefully
  try {
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;
    await sql`
      CREATE TABLE IF NOT EXISTS memory_chunks_vec (
        chunk_id TEXT PRIMARY KEY,
        embedding vector(${sql.unsafe(String(EMBEDDING_DIM))})
      )
    `;
    vectorEnabled = true;
    console.log("[vec] pgvector enabled — hybrid search (vector + FTS)");
  } catch {
    vectorEnabled = false;
    console.log("[vec] pgvector not available — falling back to FTS-only search");
  }
}

/** Check if vector search is available at runtime. */
export function isVectorEnabled(): boolean {
  return vectorEnabled;
}

export async function upsertChunkVector(chunkId: string, embedding: number[]) {
  if (!vectorEnabled) return;
  const vec = `[${embedding.join(",")}]`;
  await sql`
    INSERT INTO memory_chunks_vec (chunk_id, embedding)
    VALUES (${chunkId}, ${vec}::vector)
    ON CONFLICT (chunk_id) DO UPDATE SET embedding = EXCLUDED.embedding
  `;
}

export async function upsertChunkFts(chunkId: string, text: string) {
  await sql`
    INSERT INTO memory_chunks_fts (chunk_id, text)
    VALUES (${chunkId}, ${text})
    ON CONFLICT (chunk_id) DO UPDATE SET text = EXCLUDED.text
  `;
}

export async function vectorSearch(
  queryEmbedding: number[],
  limit: number,
): Promise<{ chunkId: string; distance: number }[]> {
  if (!vectorEnabled) return [];
  const vec = `[${queryEmbedding.join(",")}]`;
  const rows = await sql`
    SELECT chunk_id, embedding <-> ${vec}::vector AS distance
    FROM memory_chunks_vec
    ORDER BY distance
    LIMIT ${limit}
  `;

  return rows.map((r) => ({ chunkId: r.chunk_id as string, distance: Number(r.distance) }));
}

export async function ftsSearch(
  query: string,
  limit: number,
): Promise<{ chunkId: string; rank: number }[]> {
  const rows = await sql`
    SELECT chunk_id, ts_rank(tsv, plainto_tsquery('simple', ${query})) AS rank
    FROM memory_chunks_fts
    WHERE tsv @@ plainto_tsquery('simple', ${query})
    ORDER BY rank DESC
    LIMIT ${limit}
  `;

  return rows.map((r) => ({ chunkId: r.chunk_id as string, rank: Number(r.rank) }));
}

export async function deleteDocumentVectors(chunkIds: string[]) {
  if (chunkIds.length === 0) return;
  if (vectorEnabled) {
    await sql`DELETE FROM memory_chunks_vec WHERE chunk_id = ANY(${chunkIds})`;
  }
  await sql`DELETE FROM memory_chunks_fts WHERE chunk_id = ANY(${chunkIds})`;
}
