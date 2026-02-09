import { db } from "@/db";
import { sessions, agents } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return Response.json([], { status: 401 });

  const list = await db
    .select()
    .from(sessions)
    .where(eq(sessions.userId, session.user.id))
    .orderBy(desc(sessions.updatedAt));

  return Response.json(list);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const userId = session.user.id;
  const body = await req.json();

  // Auto-fill agentId from user's default agent if not provided
  let agentId = body.agentId;
  if (!agentId) {
    const [defaultAgent] = await db
      .select()
      .from(agents)
      .where(and(eq(agents.userId, userId), eq(agents.isDefault, true)));
    agentId = defaultAgent?.id;
  }

  if (!agentId) {
    return Response.json({ error: "No agent available" }, { status: 400 });
  }

  const [chatSession] = await db
    .insert(sessions)
    .values({
      userId,
      agentId,
      title: body.title ?? "New Work",
    })
    .returning();

  return Response.json(chatSession);
}
