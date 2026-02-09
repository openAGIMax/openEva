import { McpClientManager } from "@/lib/mcp/client";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  await McpClientManager.disconnect(id);
  return Response.json({ status: "disconnected" });
}
