import { auth } from "@/lib/auth";
import { createSandboxProvider, isSandboxConfigured } from "@/lib/sandbox";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const cloudflareConfigured = isSandboxConfigured();
  const type = cloudflareConfigured ? "cloudflare" : "local";

  try {
    const sandbox = createSandboxProvider(session.user.id);

    const entries = await sandbox.readWorkspaceDir("files");
    const fileCount = entries.length;

    return Response.json({ type, status: "ready", fileCount });
  } catch (err) {
    return Response.json({
      type,
      status: "error",
      fileCount: 0,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
