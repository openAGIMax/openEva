import { z } from "zod";
import type { SandboxProvider } from "@/lib/sandbox/types";

export type AgentTool<TParams = unknown, TResult = unknown> = {
  name: string;
  description: string;
  parameters: z.ZodType<TParams>;
  execute: (
    params: TParams,
    context: ToolContext,
  ) => Promise<ToolResult<TResult>>;
  metadata?: {
    source: "builtin" | "mcp" | "custom";
    group?: string;
    dangerous?: boolean;
  };
};

export type ToolContext = {
  userId: string;
  agentId: string;
  sessionId: string;
  /** Sandbox provider for file operations and command execution */
  sandbox: SandboxProvider;
  /** Workspace file access (persistent R2 storage for memory/skills/files) */
  workspace?: {
    readFile(path: string): Promise<string>;
    writeFile(path: string, content: string): Promise<void>;
    exists(path: string): Promise<boolean>;
    readDir(path: string): Promise<{ path: string; isDirectory: boolean }[]>;
  };
  /** @deprecated Use sandbox instead. Kept for backward compatibility. */
  filesRoot?: string;
  signal?: AbortSignal;
};

export type ToolResult<T = unknown> = {
  content: ToolContent[];
  details?: T;
  isError?: boolean;
};

export type ToolContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "json"; data: unknown };
