import { db } from "@/db";
import { memoryDocuments, memoryChunks } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, desc, asc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const docs = await db
    .select()
    .from(memoryDocuments)
    .where(eq(memoryDocuments.userId, session.user.id))
    .orderBy(desc(memoryDocuments.createdAt));

  const result = [];
  for (const doc of docs) {
    const chunks = await db
      .select({ text: memoryChunks.text })
      .from(memoryChunks)
      .where(eq(memoryChunks.documentId, doc.id))
      .orderBy(asc(memoryChunks.chunkIndex));
    result.push({ ...doc, texts: chunks.map((c) => c.text) });
  }

  return Response.json(result);
}
