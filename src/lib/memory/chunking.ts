export type Chunk = {
  text: string;
  index: number;
  startLine: number;
  endLine: number;
};

/**
 * Split text into chunks by paragraph/fixed size with overlap.
 * Default: 500 chars, 80 char overlap (closer to token-based chunking).
 */
export function chunkText(
  text: string,
  opts: { maxChunkSize?: number; overlap?: number } = {},
): Chunk[] {
  const maxSize = opts.maxChunkSize ?? 500;
  const overlap = opts.overlap ?? 80;

  const lines = text.split("\n");
  const chunks: Chunk[] = [];

  let currentChunk = "";
  let chunkStart = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const candidate = currentChunk + (currentChunk ? "\n" : "") + line;

    if (candidate.length > maxSize && currentChunk.length > 0) {
      chunks.push({
        text: currentChunk.trim(),
        index: chunks.length,
        startLine: chunkStart,
        endLine: i - 1,
      });

      const overlapText = currentChunk.slice(-overlap);
      currentChunk = overlapText + "\n" + line;
      chunkStart = i;
    } else {
      if (!currentChunk) chunkStart = i;
      currentChunk = candidate;
    }
  }

  if (currentChunk.trim()) {
    chunks.push({
      text: currentChunk.trim(),
      index: chunks.length,
      startLine: chunkStart,
      endLine: lines.length - 1,
    });
  }

  return chunks;
}
