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

export const readFileTool: AgentTool<{
  path: string;
  offset?: number;
  limit?: number;
}> = {
  name: "read_file",
  description:
    "Read the contents of a file in the user workspace. Supports optional line offset and limit for large files.",
  parameters: z.object({
    path: z.string().describe("Relative file path within the workspace"),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe("Line number to start reading from (0-based)"),
    limit: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("Max number of lines to return"),
  }),
  execute: async (params, context) => {
    try {
      let raw: string;
      if (context.workspace && isWorkspacePath(params.path)) {
        raw = await context.workspace.readFile(params.path);
      } else {
        raw = await context.sandbox.readFile(params.path);
      }

      let lines = raw.split("\n");
      const totalLines = lines.length;

      if (params.offset) {
        lines = lines.slice(params.offset);
      }
      if (params.limit) {
        lines = lines.slice(0, params.limit);
      }

      const startLine = (params.offset ?? 0) + 1;
      const numbered = lines.map(
        (line, i) => `${String(startLine + i).padStart(5)} | ${line}`,
      );

      return {
        content: [
          {
            type: "text",
            text: `File: ${params.path} (${totalLines} lines)\n\n${numbered.join("\n")}`,
          },
        ],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `Error reading file: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
  metadata: { source: "builtin", group: "filesystem" },
};
