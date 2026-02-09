import { z } from "zod";
import type { AgentTool } from "../types";

export const webFetchTool: AgentTool<{ url: string; maxLength?: number }> = {
  name: "web_fetch",
  description:
    "Fetch the content of a web page and return it as readable text. Use this to read articles, documentation, or any web page content.",
  parameters: z.object({
    url: z.string().url().describe("The URL to fetch"),
    maxLength: z
      .number()
      .optional()
      .default(8000)
      .describe("Max characters to return"),
  }),
  execute: async (params) => {
    try {
      const res = await fetch(params.url, {
        headers: { "User-Agent": "AgentBot/1.0" },
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        return {
          content: [
            {
              type: "text",
              text: `Fetch failed: ${res.status} ${res.statusText}`,
            },
          ],
          isError: true,
        };
      }

      const html = await res.text();

      // Simple HTML to text extraction
      const text = html
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, params.maxLength);

      return {
        content: [{ type: "text", text }],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `Fetch error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
  metadata: { source: "builtin", group: "web" },
};
