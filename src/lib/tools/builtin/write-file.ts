import { z } from "zod";
import type { AgentTool } from "../types";

/** Paths that live in persistent workspace (R2) rather than ephemeral sandbox */
const WORKSPACE_PREFIXES = ["memory/", "files/", "skills/", "knowledge/"];
const WORKSPACE_ROOT_FILES = [
  "MEMORY.md", "memory.md", "SOUL.md", "IDENTITY.md",
  "USER.md", "TOOLS.md", "AGENTS.md",
];

function isWorkspacePath(path: string): boolean {
  const normalized = path.replace(/\\/g, "/");
  if (WORKSPACE_PREFIXES.some((p) => normalized.startsWith(p))) return true;
  if (WORKSPACE_ROOT_FILES.includes(normalized)) return true;
  return false;
}

export const writeFileTool: AgentTool<{
  path: string;
  content: string;
  create_dirs?: boolean;
}> = {
  name: "write_file",
  description:
    "Write content to a file in the user workspace. Creates the file if it does not exist, overwrites if it does. Can optionally create parent directories.",
  parameters: z.object({
    path: z.string().describe("Relative file path within the workspace"),
    content: z.string().describe("Content to write to the file"),
    create_dirs: z
      .boolean()
      .optional()
      .default(true)
      .describe("Create parent directories if they don't exist"),
  }),
  execute: async (params, context) => {
    try {
      const useWorkspace = !!(context.workspace && isWorkspacePath(params.path));
      console.log("[write_file]", params.path, useWorkspace ? "→ workspace" : "→ sandbox", "hasWorkspace:", !!context.workspace);
      if (useWorkspace) {
        await context.workspace!.writeFile(params.path, params.content);
      } else {
        await context.sandbox.writeFile(params.path, params.content, {
          createDirs: params.create_dirs,
        });
      }

      const lines = params.content.split("\n").length;
      const bytes = Buffer.byteLength(params.content, "utf-8");

      return {
        content: [
          {
            type: "text",
            text: `Written to ${params.path} (${lines} lines, ${bytes} bytes)`,
          },
        ],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `Write error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
  metadata: { source: "builtin", group: "filesystem", dangerous: true },
};
