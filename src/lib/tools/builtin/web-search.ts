import { z } from "zod";
import type { AgentTool } from "../types";

export const webSearchTool: AgentTool<{ query: string; maxResults?: number }> = {
  name: "web_search",
  description:
    "Search the web for current information. Use this when the user asks about recent events, facts you're unsure about, or anything that needs up-to-date information.",
  parameters: z.object({
    query: z.string().describe("The search query"),
    maxResults: z
      .number()
      .optional()
      .default(5)
      .describe("Max number of results"),
  }),
  execute: async (params) => {
    const apiKey = process.env.SERPER_API_KEY;
    if (!apiKey) {
      return {
        content: [
          {
            type: "text",
            text: "Web search is not configured. Set SERPER_API_KEY in environment.",
          },
        ],
        isError: true,
      };
    }

    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": apiKey,
      },
      body: JSON.stringify({
        q: params.query,
        num: params.maxResults,
      }),
    });

    if (!res.ok) {
      return {
        content: [
          { type: "text", text: `Search failed: ${res.statusText}` },
        ],
        isError: true,
      };
    }

    const data = await res.json();
    const results = (data.organic ?? []).map(
      (r: { title: string; link: string; snippet: string }) => ({
        title: r.title,
        url: r.link,
        snippet: r.snippet,
      }),
    );

    return {
      content: [
        {
          type: "text",
          text: results
            .map(
              (
                r: { title: string; url: string; snippet: string },
                i: number,
              ) => `${i + 1}. **${r.title}**\n   ${r.url}\n   ${r.snippet}`,
            )
            .join("\n\n"),
        },
      ],
      details: results,
    };
  },
  metadata: { source: "builtin", group: "web" },
};
