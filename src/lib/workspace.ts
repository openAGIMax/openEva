import { join, resolve, relative } from "path";
import { mkdirSync, existsSync, copyFileSync, writeFileSync } from "fs";

const WORKSPACES_ROOT = resolve(process.cwd(), "data", "workspaces");

const WORKSPACE_DIRS = ["memory", "skills", "knowledge", "files"] as const;

const CONTEXT_FILES = [
  "SOUL.md",
  "MEMORY.md",
  "IDENTITY.md",
  "USER.md",
  "TOOLS.md",
  "AGENTS.md",
] as const;

/**
 * Resolve the absolute workspace path for a user.
 * If a custom path is stored, use it; otherwise default to data/workspaces/<userId>/.
 */
export function resolveWorkspacePath(
  userId: string,
  workspacePath?: string | null,
): string {
  if (workspacePath) return resolve(workspacePath);
  return join(WORKSPACES_ROOT, userId);
}

/**
 * Create workspace directory structure and copy default context files.
 * Returns the absolute workspace path.
 *
 * @deprecated Use sandbox.init() instead for new code.
 */
export function initializeWorkspace(userId: string): string {
  const wsPath = resolveWorkspacePath(userId);

  mkdirSync(wsPath, { recursive: true });
  for (const dir of WORKSPACE_DIRS) {
    mkdirSync(join(wsPath, dir), { recursive: true });
  }

  const projectRoot = process.cwd();
  for (const file of CONTEXT_FILES) {
    const dest = join(wsPath, file);
    if (existsSync(dest)) continue;

    const src = join(projectRoot, file);
    if (existsSync(src)) {
      copyFileSync(src, dest);
    } else {
      writeFileSync(dest, `# ${file.replace(".md", "")}\n`, "utf-8");
    }
  }

  return wsPath;
}

/**
 * Ensure a user's workspace exists. Lazy-creates if missing.
 * Returns the absolute workspace path.
 *
 * @deprecated Use sandbox.init() instead for new code.
 */
export function ensureWorkspace(
  userId: string,
  workspacePath?: string | null,
): string {
  const wsPath = resolveWorkspacePath(userId, workspacePath);

  if (!existsSync(wsPath)) {
    return initializeWorkspace(userId);
  }

  for (const dir of WORKSPACE_DIRS) {
    const dirPath = join(wsPath, dir);
    if (!existsSync(dirPath)) {
      mkdirSync(dirPath, { recursive: true });
    }
  }

  return wsPath;
}

/**
 * Get the user files root directory within a workspace.
 */
export function getUserFilesRoot(workspacePath: string): string {
  return join(workspacePath, "files");
}

/**
 * Validate and resolve a path to ensure it stays within the sandbox root.
 * Returns the absolute path if valid, throws if it escapes the sandbox.
 */
export function sandboxPath(sandboxRoot: string, userPath: string): string {
  const absRoot = resolve(sandboxRoot);
  const absTarget = resolve(absRoot, userPath);
  const rel = relative(absRoot, absTarget);

  if (rel.startsWith("..") || resolve(rel) === rel) {
    throw new Error(`Access denied: path "${userPath}" is outside the workspace`);
  }

  return absTarget;
}
