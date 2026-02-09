import { db } from "@/db";
import {
  cronJobs,
  cronRuns,
  sessions,
  messages,
  agents,
  users,
} from "@/db/schema";
import { eq, and, lte, sql } from "drizzle-orm";
import { computeNextRun } from "./schedule";
import { createSandboxProvider } from "@/lib/sandbox";
import { ToolPipeline } from "@/lib/tools/pipeline";
import { bridgeToolsToAiSdk } from "@/lib/tools/bridge";
import { McpClientManager } from "@/lib/mcp/client";
import { MemoryManager } from "@/lib/memory/manager";
import { loadAgentSkillsAsync } from "@/lib/skills/loader";
import {
  buildSystemPrompt,
  loadProjectContextFiles,
} from "@/lib/agent/system-prompt";
import { streamText, type CoreMessage } from "ai";
import { kimi, resolveModel } from "@/lib/provider";

let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;

const TICK_INTERVAL = 30_000; // Check every 30s

/**
 * Start the cron scheduler. Called once at app boot.
 */
export function startCronScheduler() {
  if (running) return;
  running = true;
  console.log("[cron] Scheduler started");
  armTimer();
}

export function stopCronScheduler() {
  running = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  console.log("[cron] Scheduler stopped");
}

function armTimer() {
  if (!running) return;
  timer = setTimeout(async () => {
    await tick();
    armTimer();
  }, TICK_INTERVAL);
}

async function tick() {
  const now = new Date();

  // Find all enabled jobs with nextRunAt <= now
  const dueJobs = await db
    .select()
    .from(cronJobs)
    .where(
      and(eq(cronJobs.enabled, true), lte(cronJobs.nextRunAt, now)),
    );

  for (const job of dueJobs) {
    try {
      await executeJob(job);
    } catch (err) {
      console.error(`[cron] Job ${job.id} (${job.name}) failed:`, err);
    }
  }
}

/**
 * Execute a single cron job: create a session, send the message, record result.
 */
async function executeJob(
  job: typeof cronJobs.$inferSelect,
) {
  const startMs = Date.now();
  console.log(`[cron] Executing job ${job.id} (${job.name})`);

  let status: "success" | "error" = "success";
  let error: string | undefined;
  let summary: string | undefined;
  let sessionId: string | undefined;

  try {
    // Resolve agent — use job's agent or user's default
    let agentId: string | null = job.agentId;
    if (!agentId) {
      const [defaultAgent] = await db
        .select()
        .from(agents)
        .where(
          and(eq(agents.userId, job.userId), eq(agents.isDefault, true)),
        );
      agentId = defaultAgent?.id ?? null;
    }
    if (!agentId) throw new Error("No agent available");

    const [agent] = await db.select().from(agents).where(eq(agents.id, agentId));
    if (!agent) throw new Error(`Agent ${agentId} not found`);

    // Create sandbox provider
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, job.userId));
    const sandbox = createSandboxProvider(job.userId, user?.workspacePath);
    await sandbox.init();

    // Create isolated session
    const [chatSession] = await db
      .insert(sessions)
      .values({
        userId: job.userId,
        agentId,
        title: `[Cron] ${job.name}`,
      })
      .returning();
    sessionId = chatSession.id;

    // Save user message
    await db.insert(messages)
      .values({
        sessionId,
        role: "user",
        content: job.message,
      });

    const coreMessages: CoreMessage[] = [
      { role: "user", content: job.message },
    ];

    // Build tools
    const toolPipeline = new ToolPipeline({
      userId: job.userId,
      agentId,
    });
    const builtinTools = toolPipeline.resolveBuiltinTools();
    const mcpTools = await McpClientManager.resolveTools(
      agent.mcpServerIds ?? [],
    );

    const agentMemoryConfig = agent.memoryConfig as {
      enabled: boolean;
    } | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let memoryTools: any[] = [];
    if (agentMemoryConfig?.enabled !== false) {
      const mm = new MemoryManager({
        userId: job.userId,
        agentId,
        sandbox,
        workspacePath: "workspacePath" in sandbox ? (sandbox as { workspacePath: string }).workspacePath : undefined,
      });
      memoryTools = mm.asTools();
    }

    const filteredTools = toolPipeline.applyPolicy(
      [...builtinTools, ...mcpTools, ...memoryTools],
      agent.toolPolicy ?? {},
    );
    const toolContext = {
      userId: job.userId,
      agentId,
      sessionId,
      sandbox,
      filesRoot: "sandboxRoot" in sandbox ? (sandbox as { sandboxRoot: string }).sandboxRoot : undefined,
    };
    const toolMap = bridgeToolsToAiSdk(filteredTools, toolContext);

    // Build system prompt
    const modelName = resolveModel(agent.model);
    const agentSkills = await loadAgentSkillsAsync(
      agent.skillIds ?? [],
      sandbox,
    );
    const projectContext = await loadProjectContextFiles(sandbox);
    const systemPrompt = buildSystemPrompt({
      agent,
      skills: agentSkills,
      tools: filteredTools,
      toolNames: filteredTools.map((t) => t.name),
      user: { name: user?.name ?? undefined },
      memoryEnabled: agentMemoryConfig?.enabled !== false,
      projectContext,
    });

    // Run agent with server-side timeout
    const timeoutMs = parseInt(process.env.AGENT_TIMEOUT_MS ?? "120000", 10);
    const timeoutController = new AbortController();
    const cronTimeout = setTimeout(
      () => timeoutController.abort(new Error("Cron job timeout")),
      timeoutMs,
    );

    let fullText = "";
    let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    try {
      const result = streamText({
        model: kimi(modelName),
        system: systemPrompt,
        messages: coreMessages,
        tools: toolMap,
        maxSteps: agent.maxSteps ?? 25,
        temperature: (agent.temperature ?? 7) / 10,
        maxTokens: agent.maxTokens ?? 4096,
        abortSignal: timeoutController.signal,
      });

      for await (const delta of result.textStream) {
        fullText += delta;
      }

      const finalResult = await result;
      usage = await finalResult.usage;
    } finally {
      clearTimeout(cronTimeout);
    }

    await db.insert(messages)
      .values({
        sessionId,
        role: "assistant",
        content: fullText,
        model: modelName,
        inputTokens: usage.promptTokens,
        outputTokens: usage.completionTokens,
      });

    summary =
      fullText.length > 200 ? fullText.slice(0, 200) + "..." : fullText;
  } catch (err) {
    status = "error";
    error = err instanceof Error ? err.message : String(err);
    console.error(`[cron] Job ${job.id} error:`, error);
  }

  const durationMs = Date.now() - startMs;

  // Record run
  await db.insert(cronRuns)
    .values({
      jobId: job.id,
      status,
      error,
      summary,
      sessionId,
      durationMs,
    });

  // Update job state
  const schedule = job.schedule as import("@/db/schema").CronSchedule;
  const nextRun = computeNextRun(schedule, new Date());

  await db.update(cronJobs)
    .set({
      lastRunAt: new Date(),
      nextRunAt: nextRun ?? null,
      runCount: sql`run_count + 1`,
      lastStatus: status,
      lastError: error ?? null,
      updatedAt: new Date(),
      // Disable if one-shot and no next run
      ...(schedule.kind === "at" || job.deleteAfterRun
        ? { enabled: false }
        : {}),
    })
    .where(eq(cronJobs.id, job.id));

  // Delete if configured
  if (job.deleteAfterRun && status === "success") {
    await db.delete(cronJobs).where(eq(cronJobs.id, job.id));
  }

  console.log(
    `[cron] Job ${job.id} (${job.name}) completed: ${status} (${durationMs}ms)`,
  );
}

/**
 * Run a job immediately (bypass schedule).
 */
export async function runJobNow(jobId: string) {
  const [job] = await db.select().from(cronJobs).where(eq(cronJobs.id, jobId));
  if (!job) throw new Error("Job not found");
  await executeJob(job);
}
