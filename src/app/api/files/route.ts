import { extname } from "path";
import { auth } from "@/lib/auth";
import { createSandboxProvider } from "@/lib/sandbox";

export const dynamic = "force-dynamic";

export type FileEntry = {
  name: string;
  path: string; // relative to files root
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  extension: string;
};

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const sandbox = createSandboxProvider(session.user.id);

  const url = new URL(req.url);
  const dirParam = url.searchParams.get("path") ?? ".";

  try {
    await sandbox.init();
    const entries = await sandbox.readDir(dirParam === "" ? "." : dirParam);

    const files: FileEntry[] = entries
      .filter((e) => !e.path.split("/").pop()?.startsWith("."))
      .map((e) => {
        const name = e.path.split("/").pop() ?? e.path;
        return {
          name,
          path: dirParam && dirParam !== "."
            ? `${dirParam}/${name}`
            : name,
          isDirectory: e.isDirectory,
          size: e.size ?? 0,
          modifiedAt: new Date().toISOString(),
          extension: e.isDirectory ? "" : extname(name).slice(1),
        };
      });

    // Sort: directories first, then by name
    files.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return Response.json({
      path: dirParam === "." ? "" : dirParam,
      files,
    });
  } catch (err) {
    console.error("[files] GET error:", err);
    return Response.json({ path: dirParam, files: [] });
  }
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const sandbox = createSandboxProvider(session.user.id);

  const formData = await req.formData();
  const targetDir = (formData.get("path") as string) || ".";
  const files = formData.getAll("files") as File[];

  if (files.length === 0) {
    return Response.json({ error: "No files provided" }, { status: 400 });
  }

  try {
    await sandbox.init();
  } catch (err) {
    console.error("[files] init error:", err);
    return Response.json(
      { error: `Sandbox init failed: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    );
  }

  const uploaded: string[] = [];
  const errors: string[] = [];

  for (const file of files) {
    try {
      const filePath = targetDir && targetDir !== "."
        ? `${targetDir}/${file.name}`
        : file.name;
      const content = await file.text();
      await sandbox.writeFile(filePath, content, { createDirs: true });
      uploaded.push(filePath);
    } catch (err) {
      console.error(`[files] upload error for ${file.name}:`, err);
      errors.push(`${file.name}: ${err instanceof Error ? err.message : "Upload failed"}`);
    }
  }

  return Response.json({ uploaded, errors });
}
