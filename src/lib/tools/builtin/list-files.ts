import { z } from "zod";
import type { AgentTool } from "../types";

/** Paths that live in persistent workspace (R2) rather than ephemeral sandbox */
const WORKSPACE_PREFIXES = ["memory", "files", "skills", "knowledge"];

function isWorkspacePath(path: string): boolean {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/, "");
  return WORKSPACE_PREFIXES.some(
    (p) => normalized === p || normalized.startsWith(p + "/"),
  );
}

export const listFilesTool: AgentTool<{
  path?: string;
  pattern?: string;
  recursive?: boolean;
  max_depth?: number;
}> = {
  name: "list_files",
  description:
    "List files and directories in the user workspace. Supports glob pattern filtering and recursive listing.",
  parameters: z.object({
    path: z
      .string()
      .optional()
      .default(".")
      .describe("Relative directory path within the workspace"),
    pattern: z
      .string()
      .optional()
      .describe('Glob pattern filter, e.g. "*.ts", "**/*.test.ts"'),
    recursive: z.boolean().optional().default(false).describe("Recurse into subdirectories"),
    max_depth: z
      .number()
      .int()
      .min(1)
      .max(10)
      .optional()
      .default(5)
      .describe("Maximum directory depth for recursive listing"),
  }),
  execute: async (params, context) => {
    try {
      const dirPath = params.path ?? ".";

      let entries: { path: string; isDirectory: boolean }[];
      if (context.workspace && isWorkspacePath(dirPath)) {
        entries = await context.workspace.readDir(dirPath);
      } else {
        entries = await context.sandbox.readDir(dirPath, {
          recursive: params.recursive,
          maxDepth: params.max_depth,
          pattern: params.pattern,
        });
      }

      const results = entries.map((e) =>
        e.isDirectory ? e.path + (e.path.endsWith("/") ? "" : "/") : e.path,
      );

      return {
        content: [
          {
            type: "text",
            text: `Directory: ${dirPath}\n${results.length} entries:\n\n${results.join("\n")}`,
          },
        ],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `Error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
  metadata: { source: "builtin", group: "filesystem" },
};
