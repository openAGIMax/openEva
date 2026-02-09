import { db } from "@/db";
import { mcpServers } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const list = await db
    .select()
    .from(mcpServers)
    .where(eq(mcpServers.userId, session.user.id))
    .orderBy(desc(mcpServers.createdAt));

  return Response.json(list);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const body = await req.json();
  const [server] = await db
    .insert(mcpServers)
    .values({
      userId: session.user.id,
      name: body.name,
      transport: body.transport,
      command: body.command,
      args: body.args,
      env: body.env,
      url: body.url,
      headers: body.headers,
    })
    .returning();

  return Response.json(server);
}
