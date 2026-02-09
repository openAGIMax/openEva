import { db } from "@/db";
import { cronJobs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and } from "drizzle-orm";
import { runJobNow } from "@/lib/cron/service";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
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

  try {
    await runJobNow(id);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Execution failed" },
      { status: 500 },
    );
  }
}
