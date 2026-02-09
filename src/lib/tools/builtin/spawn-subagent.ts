import { z } from "zod";
import type { AgentTool } from "../types";
import { runAgentSync } from "@/lib/agent/runtime-sync";
import { db } from "@/db";
import { agents, sessions } from "@/db/schema";
import { inArray } from "drizzle-orm";

/**
 * Create spawn_subagent tool.
 * Allows the current agent to delegate tasks to other agents.
 */
export async function createSpawnSubagentTool(
  allowedAgentIds: string[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<AgentTool<any> | null> {
  if (!allowedAgentIds.length) return null;

  const availableAgents = await db
    .select()
    .from(agents)
    .where(inArray(agents.id, allowedAgentIds));

  if (!availableAgents.length) return null;

  return {
    name: "spawn_subagent",
    description: `Delegate a task to a specialized agent. Available agents: ${availableAgents.map((a) => `${a.name} (${a.id})`).join(", ")}`,
    parameters: z.object({
      agentId: z.string().describe("The ID of the agent to delegate to"),
      task: z
        .string()
        .describe("The task description to send to the sub-agent"),
    }),
    execute: async (
      params: { agentId: string; task: string },
      context,
    ) => {
      const [subSession] = await db
        .insert(sessions)
        .values({
          userId: context.userId,
          agentId: params.agentId,
          title: `[Sub] ${params.task.slice(0, 50)}`,
          parentSessionId: context.sessionId,
        })
        .returning();

      try {
        const result = await runAgentSync({
          sessionId: subSession.id,
          agentId: params.agentId,
          userId: context.userId,
          userMessage: params.task,
          signal: context.signal,
        });

        const agentName =
          availableAgents.find((a) => a.id === params.agentId)?.name ??
          "Unknown";
        return {
          content: [
            {
              type: "text" as const,
              text: `Sub-agent "${agentName}" completed:\n\n${result}`,
            },
          ],
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Sub-agent failed: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
          isError: true,
        };
      }
    },
    metadata: { source: "builtin", group: "agent" },
  };
}
