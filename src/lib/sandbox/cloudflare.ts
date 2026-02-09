/**
 * CloudflareSandboxProvider — HTTP client that calls the Cloudflare Sandbox Worker.
 *
 * Set SANDBOX_WORKER_URL and SANDBOX_API_KEY env vars to enable.
 */

import { ProxyAgent, fetch as undiciFetch } from "undici";
import type { SandboxProvider, SandboxFile, ExecResult } from "./types";
import * as r2 from "@/lib/storage/r2";

// ---------------------------------------------------------------------------
// Module-level workspace file cache (survives across request instances)
// ---------------------------------------------------------------------------

const WS_CACHE_TTL = 2 * 60_000; // 2 minutes

type FileCacheEntry = { content: string; ts: number };
type DirCacheEntry = { entries: SandboxFile[]; ts: number };

const wsFileCache = new Map<string, Map<string, FileCacheEntry>>();
const wsDirCache = new Map<string, Map<string, DirCacheEntry>>();

function getUserFileCache(userId: string): Map<string, FileCacheEntry> {
  let m = wsFileCache.get(userId);
  if (!m) {
    m = new Map();
    wsFileCache.set(userId, m);
  }
  return m;
}

function getUserDirCache(userId: string): Map<string, DirCacheEntry> {
  let m = wsDirCache.get(userId);
  if (!m) {
    m = new Map();
    wsDirCache.set(userId, m);
  }
  return m;
}

/**
 * Invalidate the workspace file cache for a user (or all users).
 */
export function invalidateWorkspaceCache(userId?: string): void {
  if (userId) {
    wsFileCache.delete(userId);
    wsDirCache.delete(userId);
  } else {
    wsFileCache.clear();
    wsDirCache.clear();
  }
}

let cachedDispatcher: ProxyAgent | undefined;
let cachedProxyUrl: string | undefined;

function getProxyDispatcher(): ProxyAgent | undefined {
  const proxyUrl =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy;
  if (!proxyUrl) return undefined;
  if (cachedDispatcher && cachedProxyUrl === proxyUrl) return cachedDispatcher;
  cachedProxyUrl = proxyUrl;
  cachedDispatcher = new ProxyAgent(proxyUrl);
  return cachedDispatcher;
}

export class CloudflareSandboxProvider implements SandboxProvider {
  readonly id: string;
  private baseUrl: string;
  private apiKey: string;
  private initPromise: Promise<void> | null = null;

  constructor(userId: string, baseUrl: string, apiKey: string) {
    this.id = userId;
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.apiKey = apiKey;
  }

  // ---------------------------------------------------------------------------
  // HTTP helpers
  // ---------------------------------------------------------------------------

  /** Raw HTTP call without auto-init (used by init itself) */
  private async rawPost<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
    const url = `${this.baseUrl}/sandbox/${encodeURIComponent(this.id)}/${action}`;
    const dispatcher = getProxyDispatcher();
    const res = await undiciFetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      ...(dispatcher && { dispatcher }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
      throw new Error(
        `Sandbox API error [${action}]: ${errBody.error ?? res.statusText}`,
      );
    }

    return res.json() as Promise<T>;
  }

  /** Ensure sandbox is initialized, then make the request */
  private async post<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
    await this.ensureInit();
    return this.rawPost<T>(action, body);
  }

  /** Lazy init: only connects on first actual use, deduplicates concurrent calls */
  private ensureInit(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.rawPost<void>("init", {}).catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise!;
  }

  // ---------------------------------------------------------------------------
  // File operations — files root (sandbox)
  // ---------------------------------------------------------------------------

  async readFile(path: string): Promise<string> {
    const data = await this.post<{ content: string }>("files/read", { path });
    return data.content;
  }

  async writeFile(
    path: string,
    content: string,
    options?: { createDirs?: boolean },
  ): Promise<void> {
    await this.post("files/write", {
      path,
      content,
      createDirs: options?.createDirs,
    });
  }

  async deleteFile(path: string): Promise<void> {
    await this.post("files/delete", { path });
  }

  async exists(path: string): Promise<boolean> {
    const data = await this.post<{ exists: boolean }>("files/exists", { path });
    return data.exists;
  }

  async mkdir(path: string): Promise<void> {
    await this.post("files/mkdir", { path });
  }

  async readDir(
    path: string,
    options?: { recursive?: boolean; maxDepth?: number; pattern?: string },
  ): Promise<SandboxFile[]> {
    const data = await this.post<{ entries: SandboxFile[] }>("files/readdir", {
      path,
      recursive: options?.recursive,
      maxDepth: options?.maxDepth,
      pattern: options?.pattern,
    });
    return data.entries;
  }

  // ---------------------------------------------------------------------------
  // Command execution
  // ---------------------------------------------------------------------------

  async exec(
    command: string,
    options?: { cwd?: string; timeout?: number },
  ): Promise<ExecResult> {
    return this.post<ExecResult>("exec", {
      command,
      cwd: options?.cwd,
      timeout: options?.timeout,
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
    await this.post("git/clone", {
      repo,
      targetDir,
      branch: options?.branch,
      shallow: options?.shallow,
    });
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  async init(contextFiles?: Record<string, string>): Promise<void> {
    if (contextFiles && Object.keys(contextFiles).length > 0) {
      // If context files provided, force a fresh init with them
      this.initPromise = this.rawPost("init", { contextFiles });
      await this.initPromise;
    } else {
      await this.ensureInit();
    }
  }

  async destroy(): Promise<void> {
    await this.post("destroy");
  }

  // ---------------------------------------------------------------------------
  // Workspace-level file reads (context files, memory, skills)
  // ---------------------------------------------------------------------------

  async readWorkspaceFile(path: string): Promise<string> {
    const cache = getUserFileCache(this.id);
    const hit = cache.get(path);
    if (hit && Date.now() - hit.ts < WS_CACHE_TTL) return hit.content;

    let content: string;
    if (r2.isR2Configured()) {
      content = await r2.readFile(this.id, path);
    } else {
      const data = await this.post<{ content: string }>("files/read-workspace", { path });
      content = data.content;
    }
    cache.set(path, { content, ts: Date.now() });
    return content;
  }

  async workspaceExists(path: string): Promise<boolean> {
    if (r2.isR2Configured()) {
      return r2.exists(this.id, path);
    }
    const data = await this.post<{ exists: boolean }>("files/exists-workspace", { path });
    return data.exists;
  }

  async readWorkspaceDir(path: string): Promise<SandboxFile[]> {
    const cache = getUserDirCache(this.id);
    const hit = cache.get(path);
    if (hit && Date.now() - hit.ts < WS_CACHE_TTL) return hit.entries;

    let entries: SandboxFile[];
    if (r2.isR2Configured()) {
      entries = await r2.listDir(this.id, path);
    } else {
      const data = await this.post<{ entries: SandboxFile[] }>("files/readdir-workspace", {
        path,
      });
      entries = data.entries;
    }
    cache.set(path, { entries, ts: Date.now() });
    return entries;
  }

  async writeWorkspaceFile(path: string, content: string): Promise<void> {
    if (r2.isR2Configured()) {
      await r2.writeFile(this.id, path, content);
    } else {
      await this.post("files/write-workspace", { path, content });
    }
    // Write-through: update file cache
    getUserFileCache(this.id).set(path, { content, ts: Date.now() });
    // Invalidate parent directory cache so next readDir fetches fresh listing
    const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
    getUserDirCache(this.id).delete(dir);
  }
}
