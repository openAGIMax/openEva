import { MemoryManager } from "@/lib/memory/manager";
import { auth } from "@/lib/auth";
import { invalidateSync } from "@/lib/memory/sync-cache";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const manager = new MemoryManager({ userId: session.user.id });
  await manager.deleteDocument(id);

  invalidateSync(session.user.id);
  return Response.json({ ok: true });
}
