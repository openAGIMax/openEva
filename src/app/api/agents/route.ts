import { db } from "@/db";
import { agents } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return Response.json([], { status: 401 });

  const list = await db
    .select()
    .from(agents)
    .where(eq(agents.userId, session.user.id))
    .orderBy(desc(agents.createdAt));

  return Response.json(list);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const body = await req.json();
  const [agent] = await db
    .insert(agents)
    .values({
      userId: session.user.id,
      name: body.name ?? "New Agent",
      description: body.description,
      systemPrompt: body.systemPrompt,
      model: body.model ?? "kimi-for-coding",
    })
    .returning();

  return Response.json(agent);
}
