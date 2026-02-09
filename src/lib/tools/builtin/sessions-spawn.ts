import { z } from "zod";
import { db } from "@/db";
import { agents, sessions } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { runAgentSync } from "@/lib/agent/runtime-sync";
import type { AgentTool } from "../types";

export const sessionsSpawnTool: AgentTool<{
  task: string;
  agentId?: string;
  label?: string;
}> = {
  name: "sessions_spawn",
  description: `Spawn an isolated sub-agent session to handle a task in the background. The sub-agent runs independently and returns its result when complete.

Use this when:
- You need to delegate a specialized task to another agent
- A task is complex and benefits from a fresh, focused context
- You want parallel work (e.g. research + writing)

The sub-agent gets its own session, tools, and system prompt. Results are returned when the sub-agent finishes.`,

  parameters: z.object({
    task: z
      .string()
      .describe("The task description / instructions to send to the sub-agent"),
    agentId: z
      .string()
      .optional()
      .describe(
        "ID of the agent to run. If omitted, uses the current agent. Use agents_list to discover available agents.",
      ),
    label: z
      .string()
      .optional()
      .describe(
        "Optional label for the spawned session (shown in session list)",
      ),
  }),

  execute: async (params, context) => {
    const { task, label } = params;
    const targetAgentId = params.agentId || context.agentId;

    // Verify agent exists and belongs to user
    const [agent] = await db
      .select()
      .from(agents)
      .where(
        and(eq(agents.id, targetAgentId), eq(agents.userId, context.userId)),
      );

    if (!agent) {
      // List available agents for the user
      const available = await db
        .select({ id: agents.id, name: agents.name })
        .from(agents)
        .where(eq(agents.userId, context.userId));

      const agentList = available.length
        ? available.map((a) => `- ${a.name} (${a.id})`).join("\n")
        : "No agents available.";

      return {
        content: [
          {
            type: "text" as const,
            text: `Agent "${targetAgentId}" not found. Available agents:\n${agentList}`,
          },
        ],
        isError: true,
      };
    }

    // Create isolated sub-session
    const sessionTitle =
      label || `[Spawn] ${task.length > 50 ? task.slice(0, 50) + "..." : task}`;

    const [subSession] = await db
      .insert(sessions)
      .values({
        userId: context.userId,
        agentId: targetAgentId,
        title: sessionTitle,
        parentSessionId: context.sessionId,
      })
      .returning();

    try {
      const result = await runAgentSync({
        sessionId: subSession.id,
        agentId: targetAgentId,
        userId: context.userId,
        userMessage: task,
        signal: context.signal,
      });

      const truncated =
        result.length > 3000 ? result.slice(0, 3000) + "\n\n...(truncated)" : result;

      return {
        content: [
          {
            type: "text" as const,
            text: [
              `Sub-agent "${agent.name}" completed task.`,
              `Session: ${subSession.id}`,
              `---`,
              truncated,
            ].join("\n"),
          },
        ],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Sub-agent "${agent.name}" failed: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },

  metadata: { source: "builtin", group: "agent" },
};
