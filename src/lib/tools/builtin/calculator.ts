import { z } from "zod";
import type { AgentTool } from "../types";

export const calculatorTool: AgentTool<{
  expression: string;
}> = {
  name: "calculator",
  description:
    "Evaluate a math expression and return the result. Supports +, -, *, /, %, ** (power), and parentheses.",
  parameters: z.object({
    expression: z
      .string()
      .describe('The math expression to evaluate, e.g. "2 + 3 * 4"'),
  }),
  execute: async (params) => {
    try {
      // Only allow safe math characters
      const expr = params.expression.trim();
      if (!/^[\d\s+\-*/().%e,^]+$/i.test(expr)) {
        return {
          content: [
            { type: "text", text: `Invalid expression: "${expr}"` },
          ],
          isError: true,
        };
      }

      // Replace ^ with ** for exponentiation
      const sanitized = expr.replace(/\^/g, "**");
      // eslint-disable-next-line no-eval
      const result = new Function(`"use strict"; return (${sanitized})`)();

      if (typeof result !== "number" || !isFinite(result)) {
        return {
          content: [
            { type: "text", text: `Result is not a finite number: ${result}` },
          ],
          isError: true,
        };
      }

      return {
        content: [{ type: "text", text: String(result) }],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `Calculation error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
  metadata: { source: "builtin", group: "utility" },
};
