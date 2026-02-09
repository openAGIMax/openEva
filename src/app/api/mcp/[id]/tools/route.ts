import { McpClientManager } from "@/lib/mcp/client";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const tools = await McpClientManager.listServerTools(id);
  return Response.json(tools);
}
