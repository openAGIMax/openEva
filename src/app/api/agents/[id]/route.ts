import { db } from "@/db";
import { agents } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const [agent] = await db.select().from(agents).where(eq(agents.id, id));
  if (!agent) return Response.json({ error: "Not found" }, { status: 404 });

  return Response.json(agent);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const body = await req.json();

  await db.update(agents)
    .set({
      ...(body.name != null && { name: body.name }),
      ...(body.description != null && { description: body.description }),
      ...(body.systemPrompt != null && { systemPrompt: body.systemPrompt }),
      ...(body.temperature != null && { temperature: body.temperature }),
      ...(body.maxTokens != null && { maxTokens: body.maxTokens }),
      ...(body.toolPolicy != null && { toolPolicy: body.toolPolicy }),
      ...(body.skillIds != null && { skillIds: body.skillIds }),
      ...(body.mcpServerIds != null && { mcpServerIds: body.mcpServerIds }),
      ...(body.memoryConfig != null && { memoryConfig: body.memoryConfig }),
      ...(body.subagentConfig != null && {
        subagentConfig: body.subagentConfig,
      }),
      updatedAt: new Date(),
    })
    .where(eq(agents.id, id));

  const [updated] = await db.select().from(agents).where(eq(agents.id, id));
  return Response.json(updated);
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  await db.delete(agents).where(eq(agents.id, id));
  return Response.json({ ok: true });
}
