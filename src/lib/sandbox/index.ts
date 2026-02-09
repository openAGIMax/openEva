/**
 * Sandbox provider factory.
 *
 * When SANDBOX_WORKER_URL + SANDBOX_API_KEY are set → Cloudflare Sandbox (production)
 * Otherwise → LocalSandboxProvider (development / self-hosted)
 */

export type { SandboxProvider, SandboxFile, ExecResult } from "./types";
export { LocalSandboxProvider } from "./local";
export { CloudflareSandboxProvider } from "./cloudflare";
export { invalidateWorkspaceCache } from "./cloudflare";

import { LocalSandboxProvider } from "./local";
import { CloudflareSandboxProvider } from "./cloudflare";

export type SandboxProviderWithWorkspace = (LocalSandboxProvider | CloudflareSandboxProvider) & {
  readWorkspaceFile(path: string): Promise<string>;
  writeWorkspaceFile(path: string, content: string): Promise<void>;
  workspaceExists(path: string): Promise<boolean>;
  readWorkspaceDir(path: string): Promise<{ path: string; isDirectory: boolean }[]>;
};

/**
 * Check if Cloudflare Sandbox is configured.
 */
export function isSandboxConfigured(): boolean {
  return !!(process.env.SANDBOX_WORKER_URL && process.env.SANDBOX_API_KEY);
}

/**
 * Create a SandboxProvider for a user.
 *
 * - If SANDBOX_WORKER_URL is set → CloudflareSandboxProvider (remote containers)
 * - Otherwise → LocalSandboxProvider (local filesystem)
 */
export function createSandboxProvider(
  userId: string,
  workspacePath?: string | null,
): SandboxProviderWithWorkspace {
  const workerUrl = process.env.SANDBOX_WORKER_URL;
  const apiKey = process.env.SANDBOX_API_KEY;

  if (workerUrl && apiKey) {
    return new CloudflareSandboxProvider(userId, workerUrl, apiKey);
  }

  return new LocalSandboxProvider(userId, workspacePath);
}
