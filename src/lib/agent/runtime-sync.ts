import { generateText } from "ai";
import { kimi, resolveModel } from "@/lib/provider";
import { db } from "@/db";
import { agents, messages, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ToolPipeline } from "@/lib/tools/pipeline";
import { bridgeToolsToAiSdk } from "@/lib/tools/bridge";
import { buildSystemPrompt } from "@/lib/agent/system-prompt";
import { loadAgentSkills } from "@/lib/skills/loader";
import { createSandboxProvider } from "@/lib/sandbox";

/**
 * Run Agent synchronously (non-streaming).
 * Used for subagent invocations.
 */
export async function runAgentSync(params: {
  sessionId: string;
  agentId: string;
  userId: string;
  userMessage: string;
  signal?: AbortSignal;
}): Promise<string> {
  const [agent] = await db
    .select()
    .from(agents)
    .where(eq(agents.id, params.agentId));
  if (!agent) throw new Error(`Agent ${params.agentId} not found`);

  const toolPipeline = new ToolPipeline({
    userId: params.userId,
    agentId: params.agentId,
  });
  const builtinTools = toolPipeline.resolveBuiltinTools();
  const filteredTools = toolPipeline.applyPolicy(
    builtinTools,
    agent.toolPolicy ?? {},
  );

  const [user] = await db.select().from(users).where(eq(users.id, params.userId));
  const sandbox = createSandboxProvider(params.userId, user?.workspacePath);
  await sandbox.init();

  const toolContext = {
    userId: params.userId,
    agentId: params.agentId,
    sessionId: params.sessionId,
    sandbox,
    signal: params.signal,
  };
  const toolMap = bridgeToolsToAiSdk(filteredTools, toolContext);

  const skills = loadAgentSkills(agent.skillIds ?? []);

  const systemPrompt = buildSystemPrompt({
    agent,
    skills,
    tools: filteredTools,
    toolNames: filteredTools.map((t) => t.name),
  });

  await db.insert(messages)
    .values({
      sessionId: params.sessionId,
      role: "user",
      content: params.userMessage,
    });

  const modelName = resolveModel(agent.model);

  // Server-side timeout for subagent runs
  const timeoutMs = parseInt(process.env.AGENT_TIMEOUT_MS ?? "120000", 10);
  const timeoutController = new AbortController();
  const timeoutTimer = setTimeout(
    () => timeoutController.abort(new Error("Subagent timeout")),
    timeoutMs,
  );
  if (params.signal) {
    params.signal.addEventListener("abort", () => timeoutController.abort());
  }

  let result;
  try {
    result = await generateText({
      model: kimi(modelName),
      system: systemPrompt,
      messages: [{ role: "user", content: params.userMessage }],
      tools: toolMap,
      maxSteps: agent.maxSteps ?? 25,
      abortSignal: timeoutController.signal,
    });
  } finally {
    clearTimeout(timeoutTimer);
  }

  await db.insert(messages)
    .values({
      sessionId: params.sessionId,
      role: "assistant",
      content: result.text,
      model: modelName,
    });

  return result.text;
}
