import { db } from "@/db";
import { cronJobs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and } from "drizzle-orm";
import { computeNextRun } from "@/lib/cron/schedule";
import type { CronSchedule } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const [job] = await db
    .select()
    .from(cronJobs)
    .where(and(eq(cronJobs.id, id), eq(cronJobs.userId, session.user.id)));

  if (!job) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(job);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const body = await req.json();

  // Verify ownership
  const [existing] = await db
    .select()
    .from(cronJobs)
    .where(and(eq(cronJobs.id, id), eq(cronJobs.userId, session.user.id)));
  if (!existing) return Response.json({ error: "Not found" }, { status: 404 });

  // If schedule changed, recompute nextRunAt
  let nextRunAt = existing.nextRunAt;
  if (body.schedule) {
    const nextRun = computeNextRun(body.schedule as CronSchedule);
    nextRunAt = nextRun ?? null;
  }

  await db.update(cronJobs)
    .set({
      ...(body.name != null && { name: body.name }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.agentId !== undefined && { agentId: body.agentId }),
      ...(body.schedule != null && { schedule: body.schedule }),
      ...(body.message != null && { message: body.message }),
      ...(body.enabled != null && { enabled: body.enabled }),
      ...(body.deleteAfterRun != null && {
        deleteAfterRun: body.deleteAfterRun,
      }),
      nextRunAt,
      updatedAt: new Date(),
    })
    .where(eq(cronJobs.id, id));

  const [updated] = await db.select().from(cronJobs).where(eq(cronJobs.id, id));
  return Response.json(updated);
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  await db.delete(cronJobs)
    .where(and(eq(cronJobs.id, id), eq(cronJobs.userId, session.user.id)));

  return Response.json({ ok: true });
}
