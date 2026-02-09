import { db } from "@/db";
import { cronJobs, cronRuns } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;

  // Verify ownership
  const [job] = await db
    .select()
    .from(cronJobs)
    .where(and(eq(cronJobs.id, id), eq(cronJobs.userId, session.user.id)));

  if (!job) return Response.json({ error: "Not found" }, { status: 404 });

  const url = new URL(req.url);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 20), 100);

  const runs = await db
    .select()
    .from(cronRuns)
    .where(eq(cronRuns.jobId, id))
    .orderBy(desc(cronRuns.createdAt))
    .limit(limit);

  return Response.json(runs);
}
