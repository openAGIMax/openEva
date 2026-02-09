import { z } from "zod";
import type { AgentTool } from "../types";

export const runCommandTool: AgentTool<{
  command: string;
  cwd?: string;
  timeout?: number;
}> = {
  name: "run_command",
  description:
    "Execute a shell command within the user workspace. Use for build tools, scripts, and other CLI operations.",
  parameters: z.object({
    command: z.string().describe("Shell command to execute"),
    cwd: z
      .string()
      .optional()
      .describe("Relative working directory within the workspace (defaults to workspace root)"),
    timeout: z
      .number()
      .int()
      .min(1000)
      .max(120000)
      .optional()
      .default(30000)
      .describe("Timeout in milliseconds (default 30s, max 120s)"),
  }),
  execute: async (params, context) => {
    try {
      const result = await context.sandbox.exec(params.command, {
        cwd: params.cwd,
        timeout: params.timeout ?? 30000,
      });

      const parts: string[] = [];

      if (result.stdout.trim()) {
        parts.push(`stdout:\n${result.stdout.trim()}`);
      }
      if (result.stderr.trim()) {
        parts.push(`stderr:\n${result.stderr.trim()}`);
      }

      parts.push(`exit code: ${result.exitCode}`);

      let output = parts.join("\n\n");
      if (output.length > 20000) {
        output =
          output.slice(0, 10000) +
          "\n\n... (truncated) ...\n\n" +
          output.slice(-5000);
      }

      return {
        content: [{ type: "text", text: output }],
        isError: result.exitCode !== 0,
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Command error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
  metadata: { source: "builtin", group: "system", dangerous: true },
};
