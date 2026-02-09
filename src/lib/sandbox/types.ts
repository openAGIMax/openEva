/**
 * SandboxProvider — Abstraction layer for user filesystem + command execution.
 *
 * Two implementations:
 * - LocalSandboxProvider: wraps Node fs/child_process (dev / self-hosted)
 * - CloudflareSandboxProvider: calls Cloudflare Sandbox Worker (production)
 *
 * All paths are relative to the sandbox root (e.g. "src/index.ts", "memory/notes.md").
 * Implementations handle mapping to absolute paths / container paths internally.
 */

export interface SandboxFile {
  path: string;
  isDirectory: boolean;
  size?: number;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface SandboxProvider {
  /** Unique identifier (e.g. userId) */
  readonly id: string;

  // ---------------------------------------------------------------------------
  // File operations — all paths relative to sandbox root
  // ---------------------------------------------------------------------------

  readFile(path: string): Promise<string>;

  writeFile(
    path: string,
    content: string,
    options?: { createDirs?: boolean },
  ): Promise<void>;

  deleteFile(path: string): Promise<void>;

  exists(path: string): Promise<boolean>;

  mkdir(path: string): Promise<void>;

  readDir(
    path: string,
    options?: { recursive?: boolean; maxDepth?: number; pattern?: string },
  ): Promise<SandboxFile[]>;

  // ---------------------------------------------------------------------------
  // Command execution
  // ---------------------------------------------------------------------------

  exec(
    command: string,
    options?: { cwd?: string; timeout?: number },
  ): Promise<ExecResult>;

  // ---------------------------------------------------------------------------
  // Git
  // ---------------------------------------------------------------------------

  gitClone(
    repo: string,
    targetDir: string,
    options?: { branch?: string; shallow?: boolean },
  ): Promise<void>;

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  /** Ensure sandbox is initialized (create dirs, copy defaults, etc.) */
  init(): Promise<void>;

  /** Destroy the sandbox and free resources */
  destroy(): Promise<void>;
}
