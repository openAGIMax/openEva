import { MemoryManager } from "@/lib/memory/manager";
import { auth } from "@/lib/auth";
import { invalidateSync } from "@/lib/memory/sync-cache";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const text = formData.get("text") as string | null;
  const title = (formData.get("title") as string) ?? "Untitled";
  const agentId = formData.get("agentId") as string | null;

  const manager = new MemoryManager({
    userId: session.user.id,
    agentId: agentId ?? undefined,
  });

  let content: string;
  let source: "upload" | "text";

  if (file) {
    content = await file.text();
    source = "upload";
  } else if (text) {
    content = text;
    source = "text";
  } else {
    return Response.json(
      { error: "Either file or text is required" },
      { status: 400 },
    );
  }

  const doc = await manager.indexDocument({
    title,
    content,
    source,
    sourcePath: file?.name,
  });

  invalidateSync(session.user.id);
  return Response.json(doc);
}
