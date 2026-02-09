import { auth } from "@/lib/auth";
import { loadAllSkillsAsync } from "@/lib/skills/loader";
import { createSandboxProvider } from "@/lib/sandbox";
import { isR2Configured, deletePrefix as r2DeletePrefix } from "@/lib/storage/r2";
import { normalize, basename, join } from "path";
import { execSync } from "child_process";
import { mkdtempSync, rmSync, readdirSync, readFileSync, statSync } from "fs";
import { tmpdir } from "os";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const sandbox = createSandboxProvider(session.user.id);
  const skills = await loadAllSkillsAsync(sandbox);

  return Response.json(
    skills.map((s) => ({
      name: s.name,
      description: s.description,
      filePath: s.filePath,
      metadata: s.metadata,
      inputs: s.inputs,
    })),
  );
}

/**
 * Clone a git repo into the user's workspace skills directory.
 * Body: { url: string, name?: string }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const sandbox = createSandboxProvider(session.user.id);

  const { url, name } = await req.json();

  if (!url || typeof url !== "string") {
    return Response.json({ error: "Missing git URL" }, { status: 400 });
  }

  // Derive directory name from URL or use provided name
  let dirName = name?.trim();
  if (!dirName) {
    dirName = basename(url.replace(/\.git$/, "")).replace(
      /[^a-zA-Z0-9_-]/g,
      "-",
    );
  }

  const normalized = normalize(dirName);
  if (normalized.startsWith("..") || normalized.includes("/")) {
    return Response.json({ error: "Invalid skill name" }, { status: 400 });
  }

  // Check if skill already exists
  const alreadyExists = await sandbox.workspaceExists(
    `skills/${normalized}/SKILL.md`,
  );
  if (alreadyExists) {
    return Response.json(
      { error: `Skill directory "${normalized}" already exists` },
      { status: 409 },
    );
  }

  let tmpDir: string | null = null;
  try {
    // Clone into a local temp directory
    tmpDir = mkdtempSync(join(tmpdir(), "skill-clone-"));
    execSync(`git clone --depth 1 ${url} ${tmpDir}/repo`, {
      timeout: 60000,
      stdio: "pipe",
    });

    // Recursively walk the cloned directory and write each file to workspace
    const repoRoot = join(tmpDir, "repo");
    const filesToWrite: { relativePath: string; content: string }[] = [];

    function walkDir(dir: string, prefix: string) {
      const entries = readdirSync(dir);
      for (const entry of entries) {
        // Skip .git directory
        if (entry === ".git") continue;
        const fullPath = join(dir, entry);
        const relPath = prefix ? `${prefix}/${entry}` : entry;
        const stat = statSync(fullPath);
        if (stat.isDirectory()) {
          walkDir(fullPath, relPath);
        } else {
          const content = readFileSync(fullPath, "utf-8");
          filesToWrite.push({ relativePath: relPath, content });
        }
      }
    }

    walkDir(repoRoot, "");

    // Write all files to workspace via sandbox provider (→ R2 when configured)
    for (const file of filesToWrite) {
      await sandbox.writeWorkspaceFile(
        `skills/${normalized}/${file.relativePath}`,
        file.content,
      );
    }

    return Response.json({ cloned: normalized, url });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Git clone failed";
    return Response.json({ error: msg }, { status: 500 });
  } finally {
    // Clean up temp directory
    if (tmpDir) {
      try {
        rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

/**
 * Delete a user skill by name.
 * When R2 is configured, deletes directly from R2 without starting a container.
 */
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { name } = await req.json();
  if (!name || typeof name !== "string") {
    return Response.json({ error: "Missing skill name" }, { status: 400 });
  }

  const normalized = normalize(name);
  if (normalized.startsWith("..") || normalized.includes("/")) {
    return Response.json({ error: "Invalid skill name" }, { status: 400 });
  }

  try {
    if (isR2Configured()) {
      // Delete directly from R2 — no container needed
      const deleted = await r2DeletePrefix(
        session.user.id,
        `skills/${normalized}`,
      );
      return Response.json({ deleted: name, filesRemoved: deleted });
    }

    // Fallback: use sandbox exec for non-R2 environments
    const sandbox = createSandboxProvider(session.user.id);
    const result = await sandbox.exec(
      `rm -rf /workspace/skills/${normalized}`,
    );
    if (result.exitCode !== 0) {
      return Response.json(
        { error: result.stderr || "Failed to delete skill" },
        { status: 500 },
      );
    }
    return Response.json({ deleted: name });
  } catch {
    return Response.json({ error: "Failed to delete skill" }, { status: 500 });
  }
}
