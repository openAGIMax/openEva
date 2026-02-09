import { z } from "zod";
import type { AgentTool } from "../types";

export const grepTool: AgentTool<{
  pattern: string;
  path?: string;
  glob?: string;
  context_lines?: number;
  max_results?: number;
}> = {
  name: "grep",
  description:
    "Search file contents in the user workspace using a regex pattern. Returns matching lines with file paths and line numbers.",
  parameters: z.object({
    pattern: z.string().describe("Regex pattern to search for"),
    path: z
      .string()
      .optional()
      .default(".")
      .describe("Relative directory or file within the workspace"),
    glob: z
      .string()
      .optional()
      .describe('File name filter, e.g. "*.ts" or "*.{ts,tsx}"'),
    context_lines: z
      .number()
      .int()
      .min(0)
      .max(10)
      .optional()
      .default(0)
      .describe("Lines of context around each match"),
    max_results: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .default(50)
      .describe("Maximum number of matches to return"),
  }),
  execute: async (params, context) => {
    try {
      const ctx = params.context_lines ?? 0;
      const maxResults = params.max_results ?? 50;
      const searchPath = params.path ?? ".";

      // Build grep command for sandbox execution
      const args = ["grep", "-rn", "--include-dir=."];
      if (ctx > 0) args.push(`-C${ctx}`);

      // Add file pattern filter
      if (params.glob) {
        args.push(`--include="${params.glob}"`);
      }

      // Exclude hidden files and node_modules
      args.push('--exclude-dir=".*"', '--exclude-dir="node_modules"');

      // Use -P for Perl regex, fall back to -E for extended
      args.push("-E", `"${params.pattern.replace(/"/g, '\\"')}"`, `"${searchPath}"`);

      // Limit output
      args.push(`| head -${maxResults * (1 + ctx * 2 + 2)}`);

      const result = await context.sandbox.exec(args.join(" "), {
        cwd: ".",
        timeout: 15000,
      });

      const output = result.stdout.trim();

      if (!output) {
        return {
          content: [
            { type: "text", text: `No matches found for /${params.pattern}/` },
          ],
        };
      }

      // Parse grep output and format nicely
      const lines = output.split("\n");
      let matchCount = 0;

      // Count actual match lines (not context lines in -C mode)
      for (const line of lines) {
        if (line.match(/^[^:]+:\d+:/)) matchCount++;
      }

      const header = `Found ${matchCount} match(es):\n`;
      const truncated = lines.length > maxResults * 3
        ? lines.slice(0, maxResults * 3).join("\n") + "\n...(truncated)"
        : lines.join("\n");

      return {
        content: [{ type: "text", text: header + "\n" + truncated }],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `Grep error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
  metadata: { source: "builtin", group: "filesystem" },
};
