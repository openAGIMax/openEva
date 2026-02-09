import { z } from "zod";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { AgentTool } from "../types";

export const agentsListTool: AgentTool<Record<string, never>> = {
  name: "agents_list",
  description:
    "List all available agents for the current user. Use this to discover agent IDs before spawning a sub-agent with sessions_spawn.",

  parameters: z.object({}),

  execute: async (_params, context) => {
    const userAgents = await db
      .select({
        id: agents.id,
        name: agents.name,
        description: agents.description,
        model: agents.model,
        isDefault: agents.isDefault,
      })
      .from(agents)
      .where(eq(agents.userId, context.userId));

    if (userAgents.length === 0) {
      return {
        content: [{ type: "text" as const, text: "No agents found." }],
      };
    }

    const lines = userAgents.map((a) => {
      const parts = [`**${a.name}** (${a.id})`];
      if (a.isDefault) parts.push("[default]");
      if (a.description) parts.push(`— ${a.description}`);
      parts.push(`model: ${a.model}`);
      return parts.join(" ");
    });

    return {
      content: [
        {
          type: "text" as const,
          text: `Available agents (${userAgents.length}):\n\n${lines.join("\n")}`,
        },
      ],
    };
  },

  metadata: { source: "builtin", group: "agent" },
};
