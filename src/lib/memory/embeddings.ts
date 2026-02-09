import { createHash } from "node:crypto";
import { sql } from "@/db/index";

// ---------------------------------------------------------------------------
// Embedding cache table (created once)
// ---------------------------------------------------------------------------

let cacheTableReady = false;

async function ensureCacheTable() {
  if (cacheTableReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS embedding_cache (
      content_hash TEXT PRIMARY KEY,
      model TEXT NOT NULL,
      embedding TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  cacheTableReady = true;
}

const EMBEDDING_MODEL = "moonshot-v1-embedding";

function contentHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

// ---------------------------------------------------------------------------
// Cache read/write
// ---------------------------------------------------------------------------

async function getCachedEmbedding(hash: string): Promise<number[] | null> {
  await ensureCacheTable();
  const rows = await sql`
    SELECT embedding FROM embedding_cache WHERE content_hash = ${hash} AND model = ${EMBEDDING_MODEL}
  `;
  if (rows.length === 0) return null;
  return JSON.parse(rows[0].embedding as string);
}

async function setCachedEmbedding(hash: string, embedding: number[]): Promise<void> {
  await ensureCacheTable();
  await sql`
    INSERT INTO embedding_cache (content_hash, model, embedding)
    VALUES (${hash}, ${EMBEDDING_MODEL}, ${JSON.stringify(embedding)})
    ON CONFLICT (content_hash) DO UPDATE SET embedding = EXCLUDED.embedding, model = EXCLUDED.model
  `;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate embedding with cache support.
 * Cache hit → return instantly. Cache miss → call API → cache result.
 * Falls back to hash-based pseudo-embedding if API unavailable.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const hash = contentHash(text);

  // 1. Check cache
  const cached = await getCachedEmbedding(hash);
  if (cached) return cached;

  // 2. Call API
  try {
    const res = await fetch("https://api.moonshot.ai/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.KIMI_API_KEY}`,
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: text,
      }),
    });

    if (res.ok) {
      const json = await res.json();
      const embedding: number[] = json.data[0].embedding;
      await setCachedEmbedding(hash, embedding);
      return embedding;
    }
  } catch {
    // Embedding API not available, fall through to hash fallback
  }

  // 3. Fallback: deterministic hash vector
  const fallback = hashEmbedding(text, 1536);
  await setCachedEmbedding(hash, fallback);
  return fallback;
}

export async function generateEmbeddings(
  texts: string[],
): Promise<number[][]> {
  const results: number[][] = [];
  for (const text of texts) {
    results.push(await generateEmbedding(text));
  }
  return results;
}

/**
 * Deterministic hash-based pseudo-embedding.
 * Not semantic, but allows the vector pipeline to function
 * when no embedding API is available. FTS5 search compensates.
 */
function hashEmbedding(text: string, dim: number): number[] {
  const vec = new Float64Array(dim);
  const normalized = text.toLowerCase().trim();
  for (let i = 0; i < normalized.length; i++) {
    const idx = (normalized.charCodeAt(i) * 31 + i * 7) % dim;
    vec[idx] += 1;
  }
  let norm = 0;
  for (let i = 0; i < dim; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(vec.map((v) => v / norm));
}
