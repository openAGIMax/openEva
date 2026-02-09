import { McpClientManager } from "@/lib/mcp/client";
import { db } from "@/db";
import { mcpServers } from "@/db/schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const [server] = await db
    .select()
    .from(mcpServers)
    .where(eq(mcpServers.id, id));
  if (!server) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    await McpClientManager.connect(server);
    return Response.json({ status: "connected" });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
