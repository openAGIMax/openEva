import { db } from "@/db";
import { cronJobs, agents } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and, desc } from "drizzle-orm";
import { computeNextRun } from "@/lib/cron/schedule";
import type { CronSchedule } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const jobs = await db
    .select()
    .from(cronJobs)
    .where(eq(cronJobs.userId, session.user.id))
    .orderBy(desc(cronJobs.createdAt));

  return Response.json(jobs);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const userId = session.user.id;
  const body = await req.json();

  const { name, description, agentId, schedule, message, deleteAfterRun } =
    body as {
      name: string;
      description?: string;
      agentId?: string;
      schedule: CronSchedule;
      message: string;
      deleteAfterRun?: boolean;
    };

  if (!name || !schedule || !message) {
    return Response.json(
      { error: "name, schedule, and message are required" },
      { status: 400 },
    );
  }

  // Validate agentId belongs to user if provided
  if (agentId) {
    const [agent] = await db
      .select()
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.userId, userId)));
    if (!agent) {
      return Response.json({ error: "Agent not found" }, { status: 404 });
    }
  }

  // Compute next run
  const nextRun = computeNextRun(schedule);

  const [job] = await db
    .insert(cronJobs)
    .values({
      userId,
      agentId: agentId ?? null,
      name,
      description: description ?? null,
      schedule,
      message,
      deleteAfterRun: deleteAfterRun ?? false,
      nextRunAt: nextRun ?? null,
    })
    .returning();

  return Response.json(job);
}
