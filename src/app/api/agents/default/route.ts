import { db } from "@/db";
import { agents } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * GET /api/agents/default
 * Returns the user's default agent. Falls back to promoting the first existing agent
 * or creating a new default agent for backward compatibility.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id)
    return new Response("Unauthorized", { status: 401 });

  const userId = session.user.id;

  // Try to find an explicit default agent
  let [agent] = await db
    .select()
    .from(agents)
    .where(and(eq(agents.userId, userId), eq(agents.isDefault, true)));

  if (agent) return Response.json(agent);

  // Fallback: promote the first existing agent to default
  [agent] = await db
    .select()
    .from(agents)
    .where(eq(agents.userId, userId))
    .limit(1);

  if (agent) {
    await db.update(agents)
      .set({ isDefault: true })
      .where(eq(agents.id, agent.id));
    return Response.json({ ...agent, isDefault: true });
  }

  // No agents at all — create a default one
  [agent] = await db
    .insert(agents)
    .values({
      userId,
      name: "Assistant",
      description: "Your personal AI assistant",
      model: "kimi-for-coding",
      isDefault: true,
      memoryConfig: { enabled: true },
    })
    .returning();

  return Response.json(agent);
}
