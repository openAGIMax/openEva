import { extname } from "path";
import { auth } from "@/lib/auth";
import { createSandboxProvider } from "@/lib/sandbox";

export const dynamic = "force-dynamic";

/**
 * Unified workspace file browser API.
 *
 * Query params:
 *   root — workspace subdirectory: "files", "memory", "skills", "knowledge", or "" (workspace root)
 *   path — relative path within root (default ".")
 *   action — "list" (default) or "read"
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const sandbox = createSandboxProvider(session.user.id);
  const url = new URL(req.url);
  const root = url.searchParams.get("root") ?? "files";
  const pathParam = url.searchParams.get("path") ?? ".";
  const action = url.searchParams.get("action") ?? "list";

  try {
    const wsPath = root && root !== "."
      ? (pathParam && pathParam !== "." ? `${root}/${pathParam}` : root)
      : pathParam;

    if (action === "read") {
      // Read file content
      const content = await sandbox.readWorkspaceFile(wsPath);
      return Response.json({ content, path: pathParam });
    }

    // List directory
    const entries = await sandbox.readWorkspaceDir(wsPath);

    const files = entries
      .filter((e) => {
        const name = e.path.split("/").pop() ?? "";
        return !name.startsWith(".");
      })
      .map((e) => {
        const name = e.path.split("/").pop() ?? e.path;
        return {
          name,
          path: pathParam && pathParam !== "."
            ? `${pathParam}/${name}`
            : name,
          isDirectory: e.isDirectory,
          size: (e as { size?: number }).size ?? 0,
          extension: e.isDirectory ? "" : extname(name).slice(1),
        };
      });

    files.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return Response.json({ path: pathParam === "." ? "" : pathParam, files });
  } catch (err) {
    console.error(`[workspace-files] GET error (root=${root}, path=${pathParam}):`, err);
    if (action === "read") {
      return Response.json(
        { error: `Failed to read file: ${err instanceof Error ? err.message : String(err)}` },
        { status: 404 },
      );
    }
    return Response.json({ path: pathParam, files: [] });
  }
}

/**
 * Write/save a file.
 * Body: { root, path, content }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const sandbox = createSandboxProvider(session.user.id);
  const body = await req.json();
  const root = body.root ?? "files";
  const path = body.path as string;
  const content = body.content as string;

  if (!path || content === undefined) {
    return Response.json({ error: "Missing path or content" }, { status: 400 });
  }

  try {
    const wsPath = root && root !== "." ? `${root}/${path}` : path;
    await sandbox.writeWorkspaceFile(wsPath, content);
    return Response.json({ ok: true });
  } catch (err) {
    console.error(`[workspace-files] POST error:`, err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Write failed" },
      { status: 500 },
    );
  }
}
