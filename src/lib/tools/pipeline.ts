import type { AgentTool, ToolContext } from "./types";
import { getAllBuiltinTools } from "./builtin";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTool = AgentTool<any>;

const TOOL_GROUPS: Record<string, string[]> = {
  "group:web": ["web_search", "web_fetch"],
  "group:code": ["code_exec"],
  "group:memory": ["memory_search", "memory_get"],
};

export class ToolPipeline {
  constructor(private ctx: { userId: string; agentId: string }) {}

  resolveBuiltinTools(): AnyTool[] {
    return getAllBuiltinTools();
  }

  applyPolicy(
    tools: AnyTool[],
    policy: { allow?: string[]; deny?: string[] },
  ): AnyTool[] {
    let result = tools;

    if (policy.deny?.length) {
      const denySet = expandGroups(policy.deny);
      result = result.filter((t) => !denySet.has(t.name));
    }

    if (policy.allow?.length) {
      const allowSet = expandGroups(policy.allow);
      result = result.filter((t) => allowSet.has(t.name));
    }

    return result.map((tool) => this.wrapMiddleware(tool));
  }

  private wrapMiddleware(tool: AnyTool): AnyTool {
    const original = tool.execute;
    return {
      ...tool,
      execute: async (params: unknown, context: ToolContext) => {
        if (context.signal?.aborted) {
          throw new Error("Aborted");
        }

        try {
          return await original(params, context);
        } catch (err) {
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify({
                  status: "error",
                  tool: tool.name,
                  error: err instanceof Error ? err.message : String(err),
                }),
              },
            ],
            isError: true,
          };
        }
      },
    };
  }
}

function expandGroups(names: string[]): Set<string> {
  const set = new Set<string>();
  for (const name of names) {
    const group = TOOL_GROUPS[name];
    if (group) {
      for (const t of group) set.add(t);
    } else {
      set.add(name);
    }
  }
  return set;
}
