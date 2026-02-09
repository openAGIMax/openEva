import { tool, type CoreTool } from "ai";
import type { AgentTool, ToolContext } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTool = AgentTool<any>;

/**
 * Convert AgentTool[] to AI SDK tools format for streamText().
 */
export function bridgeToolsToAiSdk(
  tools: AnyTool[],
  context: ToolContext,
): Record<string, CoreTool> {
  const result: Record<string, CoreTool> = {};

  for (const t of tools) {
    result[t.name] = tool({
      description: t.description,
      parameters: t.parameters,
      execute: async (params) => {
        const res = await t.execute(params, context);

        const textContent =
          res.content.length === 1 && res.content[0].type === "text"
            ? res.content[0].text
            : JSON.stringify(res.content);

        // Propagate tool errors so AI SDK marks isError on the tool result.
        // The model will see the error and can react accordingly.
        if (res.isError) {
          throw new Error(textContent);
        }

        return textContent;
      },
    });
  }

  return result;
}
