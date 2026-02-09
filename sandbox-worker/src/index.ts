/**
 * Cloudflare Sandbox Worker — REST API gateway for per-user sandboxed environments.
 *
 * Routes:
 *   POST /sandbox/:userId/init           — Initialize workspace
 *   POST /sandbox/:userId/destroy        — Cleanup (no-op, containers auto-sleep)
 *   POST /sandbox/:userId/exec           — Execute command
 *   POST /sandbox/:userId/files/read     — Read file
 *   POST /sandbox/:userId/files/write    — Write file
 *   POST /sandbox/:userId/files/delete   — Delete file
 *   POST /sandbox/:userId/files/exists   — Check file existence
 *   POST /sandbox/:userId/files/mkdir    — Create directory
 *   POST /sandbox/:userId/files/readdir  — List directory contents
 *   POST /sandbox/:userId/files/read-workspace  — Read from workspace root
 *   POST /sandbox/:userId/files/readdir-workspace — List workspace directory
 *   POST /sandbox/:userId/files/exists-workspace  — Check workspace file
 *   POST /sandbox/:userId/files/write-workspace   — Write to workspace root
 *   POST /sandbox/:userId/git/clone      — Clone repository
 *
 * Auth: Bearer token via API_KEY secret.
 */

import { Sandbox, getSandbox, type ISandbox } from "@cloudflare/sandbox";

export { Sandbox };

interface Env {
  Sandbox: DurableObjectNamespace;
  API_KEY: string;
  R2_BUCKET_NAME?: string;
  R2_ENDPOINT?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
}

// ---------------------------------------------------------------------------
// Auth middleware
// ---------------------------------------------------------------------------

function authorize(request: Request, env: Env): Response | null {
  const auth = request.headers.get("Authorization");
  if (!auth || auth !== `Bearer ${env.API_KEY}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sandbox helpers
// ---------------------------------------------------------------------------

const WORKSPACE_ROOT = "/workspace";
const FILES_ROOT = "/workspace/files";

const CONTEXT_FILES = [
  "SOUL.md",
  "MEMORY.md",
  "IDENTITY.md",
  "USER.md",
  "TOOLS.md",
  "AGENTS.md",
];

const WORKSPACE_DIRS = ["memory", "skills", "knowledge", "files"];

async function getUserSandbox(env: Env, userId: string): Promise<ISandbox> {
  return getSandbox(env.Sandbox, `user-${userId}`, {
    sleepAfter: "10m",
  });
}

function resolvePath(base: string, userPath: string): string {
  // Prevent path traversal
  const normalized = userPath.replace(/\.\./g, "").replace(/\/+/g, "/");
  if (normalized.startsWith("/")) {
    return `${base}${normalized}`;
  }
  return `${base}/${normalized}`;
}

/** Check if a path exists using exec */
async function pathExists(sandbox: ISandbox, absPath: string): Promise<boolean> {
  const result = await sandbox.exec(`test -e "${absPath}" && echo "yes" || echo "no"`);
  return result.stdout.trim() === "yes";
}

/** Mount user-scoped R2 bucket at WORKSPACE_ROOT via SDK mountBucket */
async function mountUserBucket(
  sandbox: ISandbox,
  userId: string,
  env: Env,
): Promise<{ mounted: boolean; error?: string }> {
  if (
    !env.R2_BUCKET_NAME ||
    !env.R2_ENDPOINT ||
    !env.R2_ACCESS_KEY_ID ||
    !env.R2_SECRET_ACCESS_KEY
  ) {
    return { mounted: false };
  }

  try {
    // Check if already mounted (e.g. repeated init without container restart)
    const check = await sandbox.exec(
      `mount | grep "${WORKSPACE_ROOT}" | grep s3fs`,
    );
    if (check.exitCode === 0 && check.stdout.trim()) {
      return { mounted: true };
    }

    await sandbox.mountBucket(env.R2_BUCKET_NAME, WORKSPACE_ROOT, {
      endpoint: env.R2_ENDPOINT,
      provider: "r2",
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
      prefix: `/user-${userId}`,
    });
    return { mounted: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Already mounted is fine
    if (msg.includes("already in use")) return { mounted: true };
    console.error(`[sandbox] R2 mount failed for ${userId}: ${msg}`);
    return { mounted: false, error: msg };
  }
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

async function handleRequest(request: Request, env: Env): Promise<Response> {
  // Auth check
  const authErr = authorize(request, env);
  if (authErr) return authErr;

  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean);

  // /sandbox/:userId/...
  if (parts[0] !== "sandbox" || !parts[1]) {
    return Response.json({ error: "Invalid path" }, { status: 400 });
  }

  const userId = decodeURIComponent(parts[1]);
  const action = parts.slice(2).join("/");

  try {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;

    // Helper: lazily obtain a container only for actions that need one.
    // Workspace-level routes (files/*-workspace) are dead code in the common
    // path (the Next.js app talks to R2 directly), but we keep them as
    // fallback — they still start a container when called.
    let _sandbox: ISandbox | null = null;
    const requireSandbox = async (): Promise<ISandbox> => {
      if (!_sandbox) {
        console.log(`[sandbox] Getting sandbox for user: ${userId}, action: ${action}`);
        _sandbox = await getUserSandbox(env, userId);
        console.log(`[sandbox] Sandbox obtained, processing action: ${action}`);
      }
      return _sandbox;
    };

    switch (action) {
      // -------------------------------------------------------------------
      // Lifecycle
      // -------------------------------------------------------------------
      case "init": {
        const sandbox = await requireSandbox();
        // Mount R2 bucket first (graceful degradation if unconfigured)
        const mountResult = await mountUserBucket(sandbox, userId, env);

        // Ensure workspace directories exist
        for (const dir of WORKSPACE_DIRS) {
          await sandbox.mkdir(`${WORKSPACE_ROOT}/${dir}`, { recursive: true });
        }
        // Write default context files if not present
        const contextFiles = (body.contextFiles ?? {}) as Record<string, string>;
        for (const file of CONTEXT_FILES) {
          const exists = await pathExists(sandbox, `${WORKSPACE_ROOT}/${file}`);
          if (!exists) {
            const content = contextFiles[file] ?? `# ${file.replace(".md", "")}\n`;
            await sandbox.writeFile(`${WORKSPACE_ROOT}/${file}`, content);
          }
        }

        return Response.json({
          ok: true,
          persistent: mountResult.mounted,
          ...(mountResult.error && { mountError: mountResult.error }),
        });
      }

      case "destroy": {
        // Containers auto-sleep after inactivity; no explicit destroy needed
        return Response.json({ ok: true });
      }

      // -------------------------------------------------------------------
      // Command execution
      // -------------------------------------------------------------------
      case "exec": {
        const sandbox = await requireSandbox();
        const command = body.command as string;
        if (!command) {
          return Response.json({ error: "Missing command" }, { status: 400 });
        }

        const cwd = body.cwd
          ? resolvePath(FILES_ROOT, body.cwd as string)
          : FILES_ROOT;
        const timeout = (body.timeout as number) ?? 30000;

        const result = await sandbox.exec(command, { cwd, timeout });

        return Response.json({
          stdout: result.stdout ?? "",
          stderr: result.stderr ?? "",
          exitCode: result.exitCode ?? 0,
        });
      }

      // -------------------------------------------------------------------
      // File operations — files root (sandbox, requires container)
      // -------------------------------------------------------------------
      case "files/read": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        if (!path) return Response.json({ error: "Missing path" }, { status: 400 });

        const absPath = resolvePath(FILES_ROOT, path);
        const file = await sandbox.readFile(absPath);
        return Response.json({ content: file.content });
      }

      case "files/write": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        const content = body.content as string;
        if (!path || content === undefined) {
          return Response.json({ error: "Missing path or content" }, { status: 400 });
        }

        const absPath = resolvePath(FILES_ROOT, path);
        if (body.createDirs !== false) {
          const dir = absPath.substring(0, absPath.lastIndexOf("/"));
          await sandbox.mkdir(dir, { recursive: true });
        }
        await sandbox.writeFile(absPath, content);
        return Response.json({ ok: true });
      }

      case "files/delete": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        if (!path) return Response.json({ error: "Missing path" }, { status: 400 });

        const absPath = resolvePath(FILES_ROOT, path);
        await sandbox.deleteFile(absPath);
        return Response.json({ ok: true });
      }

      case "files/exists": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        if (!path) return Response.json({ error: "Missing path" }, { status: 400 });

        const absPath = resolvePath(FILES_ROOT, path);
        const exists = await pathExists(sandbox, absPath);
        return Response.json({ exists });
      }

      case "files/mkdir": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        if (!path) return Response.json({ error: "Missing path" }, { status: 400 });

        const absPath = resolvePath(FILES_ROOT, path);
        await sandbox.mkdir(absPath, { recursive: true });
        return Response.json({ ok: true });
      }

      case "files/readdir": {
        const sandbox = await requireSandbox();
        const path = (body.path as string) ?? ".";
        const recursive = body.recursive as boolean ?? false;
        const absPath = resolvePath(FILES_ROOT, path);

        const result = await sandbox.listFiles(absPath, {
          recursive,
          includeHidden: false,
        });

        const entries = result.files.map((f) => ({
          path: f.relativePath,
          isDirectory: f.type === "directory",
          size: f.type === "file" ? f.size : undefined,
        }));

        return Response.json({ entries });
      }

      // -------------------------------------------------------------------
      // Workspace-level file operations (fallback — container required)
      // These are dead code in the common path when R2 is configured in
      // the Next.js app, but kept for backward compatibility.
      // -------------------------------------------------------------------
      case "files/read-workspace": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        if (!path) return Response.json({ error: "Missing path" }, { status: 400 });

        const absPath = resolvePath(WORKSPACE_ROOT, path);
        const file = await sandbox.readFile(absPath);
        return Response.json({ content: file.content });
      }

      case "files/readdir-workspace": {
        const sandbox = await requireSandbox();
        const path = (body.path as string) ?? ".";
        const absPath = resolvePath(WORKSPACE_ROOT, path);

        const result = await sandbox.listFiles(absPath, {
          recursive: false,
          includeHidden: false,
        });

        const entries = result.files.map((f) => ({
          path: f.relativePath,
          isDirectory: f.type === "directory",
        }));

        return Response.json({ entries });
      }

      case "files/exists-workspace": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        if (!path) return Response.json({ error: "Missing path" }, { status: 400 });

        const absPath = resolvePath(WORKSPACE_ROOT, path);
        const exists = await pathExists(sandbox, absPath);
        return Response.json({ exists });
      }

      case "files/write-workspace": {
        const sandbox = await requireSandbox();
        const path = body.path as string;
        const content = body.content as string;
        if (!path || content === undefined) {
          return Response.json({ error: "Missing path or content" }, { status: 400 });
        }

        const absPath = resolvePath(WORKSPACE_ROOT, path);
        const dir = absPath.substring(0, absPath.lastIndexOf("/"));
        await sandbox.mkdir(dir, { recursive: true });
        await sandbox.writeFile(absPath, content);
        return Response.json({ ok: true });
      }

      // -------------------------------------------------------------------
      // Git
      // -------------------------------------------------------------------
      case "git/clone": {
        const sandbox = await requireSandbox();
        const repo = body.repo as string;
        const targetDir = body.targetDir as string;
        if (!repo || !targetDir) {
          return Response.json({ error: "Missing repo or targetDir" }, { status: 400 });
        }

        const absTarget = resolvePath(FILES_ROOT, targetDir);
        const result = await sandbox.gitCheckout(repo, {
          branch: (body.branch as string) ?? undefined,
          targetDir: absTarget,
        });

        if (!result.success) {
          return Response.json(
            { error: `git clone failed: ${result.stderr}` },
            { status: 500 },
          );
        }
        return Response.json({ ok: true });
      }

      default:
        return Response.json({ error: `Unknown action: ${action}` }, { status: 404 });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : undefined;
    // Extract SandboxError details if available
    const details = typeof (err as any)?.toJSON === 'function' ? (err as any).toJSON() : undefined;
    const code = (err as any)?.code;
    const context = (err as any)?.context;
    console.error(`[sandbox] Error for ${userId}/${action}:`, message, stack, JSON.stringify(details));
    return Response.json({ error: message, stack, code, context, details }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// Worker export
// ---------------------------------------------------------------------------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // CORS for development
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
        },
      });
    }

    const url = new URL(request.url);

    // Simple health/test endpoint (bypasses auth for quick testing)
    if (url.pathname === "/test") {
      try {
        const sandbox = getSandbox(env.Sandbox, "health-check");
        const result = await sandbox.exec("echo hello-from-sandbox");
        return Response.json({ ok: true, stdout: result.stdout });
      } catch (err) {
        const details = typeof (err as any)?.toJSON === 'function' ? (err as any).toJSON() : undefined;
        return Response.json({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack : undefined,
          name: err instanceof Error ? err.constructor.name : undefined,
          code: (err as any)?.code,
          context: (err as any)?.context,
          details,
        }, { status: 500 });
      }
    }

    const response = await handleRequest(request, env);

    // Add CORS headers
    response.headers.set("Access-Control-Allow-Origin", "*");

    return response;
  },
};
