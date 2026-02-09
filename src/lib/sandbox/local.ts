/**
 * LocalSandboxProvider — wraps Node.js fs/child_process for local/self-hosted mode.
 *
 * Each user gets a workspace directory at data/workspaces/<userId>/.
 * The "files root" (tool sandbox) is workspace/files/.
 * Context files (SOUL.md etc.) live in the workspace root.
 */

import {
  readFile,
  writeFile,
  unlink,
  stat,
  mkdir,
  readdir,
  copyFile,
} from "fs/promises";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { exec as execCb } from "child_process";
import { join, resolve, relative } from "path";
import type { SandboxProvider, SandboxFile, ExecResult } from "./types";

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
 * Validate a relative path stays within a sandbox root. Throws on escape.
 */
function safePath(root: string, userPath: string): string {
  const absRoot = resolve(root);
  const absTarget = resolve(absRoot, userPath);
  const rel = relative(absRoot, absTarget);
  if (rel.startsWith("..") || resolve(rel) === rel) {
    throw new Error(`Access denied: path "${userPath}" is outside the sandbox`);
  }
  return absTarget;
}

export class LocalSandboxProvider implements SandboxProvider {
  readonly id: string;
  /** Absolute path to workspace root (data/workspaces/<userId>) */
  private wsRoot: string;
  /** Absolute path to files sandbox (workspace/files/) */
  private filesRoot: string;

  constructor(userId: string, workspacePath?: string | null) {
    this.id = userId;
    this.wsRoot = workspacePath ? resolve(workspacePath) : join(WORKSPACES_ROOT, userId);
    this.filesRoot = join(this.wsRoot, "files");
  }

  /** Get the workspace root (for context files, memory, skills) */
  get workspacePath(): string {
    return this.wsRoot;
  }

  /** Get the files root (for tools) */
  get sandboxRoot(): string {
    return this.filesRoot;
  }

  // ---------------------------------------------------------------------------
  // File operations — paths relative to files root (sandbox)
  // ---------------------------------------------------------------------------

  async readFile(path: string): Promise<string> {
    const abs = safePath(this.filesRoot, path);
    return readFile(abs, "utf-8");
  }

  async writeFile(
    path: string,
    content: string,
    options?: { createDirs?: boolean },
  ): Promise<void> {
    const abs = safePath(this.filesRoot, path);
    if (options?.createDirs !== false) {
      await mkdir(resolve(abs, ".."), { recursive: true });
    }
    await writeFile(abs, content, "utf-8");
  }

  async deleteFile(path: string): Promise<void> {
    const abs = safePath(this.filesRoot, path);
    await unlink(abs);
  }

  async exists(path: string): Promise<boolean> {
    try {
      const abs = safePath(this.filesRoot, path);
      await stat(abs);
      return true;
    } catch {
      return false;
    }
  }

  async mkdir(path: string): Promise<void> {
    const abs = safePath(this.filesRoot, path);
    await mkdir(abs, { recursive: true });
  }

  async readDir(
    path: string,
    options?: { recursive?: boolean; maxDepth?: number; pattern?: string },
  ): Promise<SandboxFile[]> {
    const abs = safePath(this.filesRoot, path);
    const results: SandboxFile[] = [];
    const maxFiles = 500;

    if (options?.recursive) {
      await this.walkDir(
        abs,
        abs,
        options.pattern,
        results,
        maxFiles,
        0,
        options.maxDepth ?? 5,
      );
    } else {
      const entries = await readdir(abs, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        if (options?.pattern && !this.matchGlob(entry.name, options.pattern)) {
          continue;
        }
        const entryPath = relative(this.filesRoot, join(abs, entry.name));
        if (entry.isDirectory()) {
          results.push({ path: entryPath + "/", isDirectory: true });
        } else {
          const s = await stat(join(abs, entry.name)).catch(() => null);
          results.push({
            path: entryPath,
            isDirectory: false,
            size: s?.size,
          });
        }
      }
      results.sort((a, b) => a.path.localeCompare(b.path));
    }

    return results;
  }

  // ---------------------------------------------------------------------------
  // Command execution
  // ---------------------------------------------------------------------------

  async exec(
    command: string,
    options?: { cwd?: string; timeout?: number },
  ): Promise<ExecResult> {
    const cwd = options?.cwd
      ? safePath(this.filesRoot, options.cwd)
      : this.filesRoot;
    const timeout = options?.timeout ?? 30000;

    return new Promise((res) => {
      execCb(
        command,
        {
          cwd,
          timeout,
          maxBuffer: 1024 * 1024,
          env: { ...process.env, FORCE_COLOR: "0" },
        },
        (error, stdout, stderr) => {
          res({
            stdout: String(stdout ?? ""),
            stderr: String(stderr ?? ""),
            exitCode: error ? (error.code ?? 1) : 0,
          });
        },
      );
    });
  }

  // ---------------------------------------------------------------------------
  // Git
  // ---------------------------------------------------------------------------

  async gitClone(
    repo: string,
    targetDir: string,
    options?: { branch?: string; shallow?: boolean },
  ): Promise<void> {
    const abs = safePath(this.filesRoot, targetDir);
    const args = ["git", "clone"];
    if (options?.shallow) args.push("--depth", "1");
    if (options?.branch) args.push("--branch", options.branch);
    args.push(repo, abs);

    const result = await this.exec(args.join(" "), { timeout: 60000 });
    if (result.exitCode !== 0) {
      throw new Error(`git clone failed: ${result.stderr}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  async init(): Promise<void> {
    // Create workspace root and subdirs
    mkdirSync(this.wsRoot, { recursive: true });
    for (const dir of WORKSPACE_DIRS) {
      mkdirSync(join(this.wsRoot, dir), { recursive: true });
    }

    // Copy default context files from project root
    const projectRoot = process.cwd();
    for (const file of CONTEXT_FILES) {
      const dest = join(this.wsRoot, file);
      if (existsSync(dest)) continue;

      const src = join(projectRoot, file);
      if (existsSync(src)) {
        await copyFile(src, dest);
      } else {
        writeFileSync(dest, `# ${file.replace(".md", "")}\n`, "utf-8");
      }
    }
  }

  async destroy(): Promise<void> {
    // No-op for local provider — we don't delete workspace dirs
  }

  // ---------------------------------------------------------------------------
  // Workspace-level file reads (context files, memory, skills)
  // These read from wsRoot, NOT filesRoot
  // ---------------------------------------------------------------------------

  async readWorkspaceFile(path: string): Promise<string> {
    const abs = safePath(this.wsRoot, path);
    return readFile(abs, "utf-8");
  }

  async workspaceExists(path: string): Promise<boolean> {
    try {
      const abs = safePath(this.wsRoot, path);
      await stat(abs);
      return true;
    } catch {
      return false;
    }
  }

  async writeWorkspaceFile(path: string, content: string): Promise<void> {
    const abs = safePath(this.wsRoot, path);
    await mkdir(resolve(abs, ".."), { recursive: true });
    await writeFile(abs, content, "utf-8");
  }

  async readWorkspaceDir(path: string): Promise<SandboxFile[]> {
    const abs = safePath(this.wsRoot, path);
    const results: SandboxFile[] = [];
    try {
      const entries = await readdir(abs, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const entryPath = join(path, entry.name);
        results.push({
          path: entryPath,
          isDirectory: entry.isDirectory(),
        });
      }
    } catch {
      // Directory doesn't exist
    }
    return results;
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  private async walkDir(
    dir: string,
    base: string,
    pattern: string | undefined,
    results: SandboxFile[],
    maxFiles: number,
    depth: number,
    maxDepth: number,
  ): Promise<void> {
    if (results.length >= maxFiles || depth > maxDepth) return;

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;

      const full = join(dir, entry.name);
      const rel = relative(base, full);

      if (entry.isDirectory()) {
        results.push({ path: rel + "/", isDirectory: true });
        await this.walkDir(full, base, pattern, results, maxFiles, depth + 1, maxDepth);
      } else if (entry.isFile()) {
        if (pattern && !this.matchGlob(rel, pattern) && !this.matchGlob(entry.name, pattern)) {
          continue;
        }
        const s = await stat(full).catch(() => null);
        results.push({ path: rel, isDirectory: false, size: s?.size });
      }
    }
  }

  private matchGlob(name: string, glob: string): boolean {
    const pattern = glob
      .replace(/\./g, "\\.")
      .replace(/\{([^}]+)\}/g, (_, g) => `(${g.split(",").join("|")})`)
      .replace(/\*\*/g, "__DOUBLESTAR__")
      .replace(/\*/g, "[^/]*")
      .replace(/__DOUBLESTAR__/g, ".*");
    return new RegExp(`^${pattern}$`).test(name);
  }
}
