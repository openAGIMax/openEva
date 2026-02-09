import { streamText, generateText, type CoreMessage } from "ai";
import { kimi, resolveModel } from "@/lib/provider";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { agents, sessions, messages, users } from "@/db/schema";
import { eq, asc, and, sql } from "drizzle-orm";
import { ToolPipeline } from "@/lib/tools/pipeline";
import { bridgeToolsToAiSdk } from "@/lib/tools/bridge";
import { McpClientManager } from "@/lib/mcp/client";
import { MemoryManager } from "@/lib/memory/manager";
import { isSyncNeeded, markSyncDone, invalidateSync } from "@/lib/memory/sync-cache";
import { hybridSearch } from "@/lib/memory/search";
import { loadAgentSkillsAsync, loadAllSkillsAsync } from "@/lib/skills/loader";
import { buildSystemPrompt, loadProjectContextFiles } from "@/lib/agent/system-prompt";
import { getCachedResources, setCachedResources } from "@/lib/agent/resource-cache";
import {
  compactHistory,
  estimateTokenCount,
  isContextOverflowError,
} from "@/lib/agent/compaction";
import { createSandboxProvider } from "@/lib/sandbox";

const MAX_OVERFLOW_RETRIES = 2;
const SERVER_TIMEOUT_MS = parseInt(
  process.env.AGENT_TIMEOUT_MS ?? "120000",
  10,
);

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    console.warn("[chat] Unauthorized request");
    return new Response("Unauthorized", { status: 401 });
  }

  const userId = session.user.id;
  const { sessionId, agentId: requestedAgentId, message, activeSkill } = await req.json();
  console.log("[chat] POST", { sessionId, agentId: requestedAgentId, userId, messageLen: message?.length });

  // Create sandbox provider (lazy-init: connects only when first used)
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  const sandbox = createSandboxProvider(userId, user?.workspacePath);

  // Resolve agent: use requested or fall back to user's default
  let agentId = requestedAgentId;
  if (!agentId) {
    const [defaultAgent] = await db
      .select()
      .from(agents)
      .where(and(eq(agents.userId, userId), eq(agents.isDefault, true)));
    agentId = defaultAgent?.id;
  }

  // 1. Agent config
  const [agent] = await db.select().from(agents).where(eq(agents.id, agentId));
  if (!agent) {
    console.warn("[chat] Agent not found:", agentId);
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  console.log("[chat] Agent loaded:", { name: agent.name, model: agent.model });

  // 2. Load history
  const history = await db
    .select()
    .from(messages)
    .where(eq(messages.sessionId, sessionId))
    .orderBy(asc(messages.createdAt));

  const coreMessages: CoreMessage[] = history.map((m) => ({
    role: m.role as "user" | "assistant" | "system",
    content: m.content,
  }));

  // 3. Save user message
  await db.insert(messages)
    .values({ sessionId, role: "user", content: message });

  coreMessages.push({ role: "user", content: message });

  // 4. Basic tool pipeline (no sandbox needed)
  const toolPipeline = new ToolPipeline({ userId, agentId });
  const builtinTools = toolPipeline.resolveBuiltinTools();
  const mcpServerIds = agent.mcpServerIds ?? [];
  const agentMemoryConfig = agent.memoryConfig as {
    enabled: boolean;
    searchWeights?: { vector: number; keyword: number };
  } | null;
  const modelName = resolveModel(agent.model);

  const encoder = new TextEncoder();
  const timeoutController = new AbortController();
  const timeoutTimer = setTimeout(
    () => timeoutController.abort(new Error("Server timeout")),
    SERVER_TIMEOUT_MS,
  );
  req.signal.addEventListener("abort", () => timeoutController.abort());

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(
            `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
          ),
        );
      };

      try {
        // --- Sandbox-dependent preparation (with SSE progress) ---
        send("status", { message: "Thinking..." });

        const prepStart = Date.now();

        // Memory tools (cached sync — only re-syncs when dirty or expired)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let memoryTools: any[] = [];
        if (agentMemoryConfig?.enabled !== false) {
          const memoryManager = new MemoryManager({
            userId, agentId, sandbox,
            workspacePath: "workspacePath" in sandbox ? (sandbox as { workspacePath: string }).workspacePath : undefined,
          });
          if (isSyncNeeded(userId)) {
            try {
              await memoryManager.syncWorkspaceFiles(
                "workspacePath" in sandbox ? (sandbox as { workspacePath: string }).workspacePath : "",
              );
              markSyncDone(userId);
            } catch (err) {
              console.warn("[chat] Memory sync failed:", err);
            }
            console.log("[chat][timing] memorySyncDone:", Date.now() - prepStart, "ms");
          } else {
            console.log("[chat][timing] memorySync skipped (cached):", Date.now() - prepStart, "ms");
          }
          memoryTools = memoryManager.asTools();
        }

        // Auto-recall: at conversation start, inject memory into prompt.
        // Strategy: read MEMORY.md directly (fast, works with any language)
        //           + hybridSearch for additional context.
        let recalledMemories = "";
        if (agentMemoryConfig?.enabled !== false && history.length === 0 && message) {
          try {
            // 1. Direct load: inject MEMORY.md + all memory/*.md files
            const memoryChunks: string[] = [];
            try {
              const memoryMd = await sandbox.readWorkspaceFile("MEMORY.md");
              if (memoryMd?.trim()) {
                memoryChunks.push(memoryMd.trim());
              }
            } catch {
              // MEMORY.md doesn't exist
            }
            try {
              const entries = await sandbox.readWorkspaceDir("memory");
              const mdFiles = entries
                .filter((e: { path: string; isDirectory: boolean }) => !e.isDirectory && e.path.endsWith(".md"))
                .map((e: { path: string }) => e.path.startsWith("memory/") ? e.path : `memory/${e.path.split("/").pop()}`)
                .sort()
                .reverse()   // newest first
                .slice(0, 5); // cap at 5 most recent files
              for (const filePath of mdFiles) {
                try {
                  const content = await sandbox.readWorkspaceFile(filePath);
                  if (content?.trim()) {
                    memoryChunks.push(`### ${filePath}\n${content.trim()}`);
                  }
                } catch {
                  // skip unreadable file
                }
              }
            } catch {
              // memory/ directory doesn't exist
            }

            // 2. Hybrid search for additional relevant memories
            const recallQuery = [session.user?.name, message].filter(Boolean).join(" ");
            const recalled = await hybridSearch(recallQuery, {
              userId,
              agentId,
              maxResults: 5,
            });
            if (recalled.length > 0) {
              memoryChunks.push(
                recalled
                  .map((r, i) => `[${i + 1}] ${r.documentTitle}: ${r.text}`)
                  .join("\n\n"),
              );
            }

            recalledMemories = memoryChunks.join("\n\n---\n\n");
            if (recalledMemories) {
              console.log("[chat] Auto-recalled memories:", recalledMemories.length, "chars (direct + search)");
            }
          } catch (err) {
            console.warn("[chat] Memory auto-recall failed:", err);
          }
        }

        // --- Load skills, project context, MCP tools (with cache) ---
        const cached = getCachedResources(agentId);
        let agentSkills: Awaited<ReturnType<typeof loadAgentSkillsAsync>>;
        let allAvailableSkills: Awaited<ReturnType<typeof loadAllSkillsAsync>>;
        let projectContext: Awaited<ReturnType<typeof loadProjectContextFiles>>;
        let mcpTools: typeof builtinTools;

        if (cached) {
          console.log("[chat][timing] skills+context+mcp: cached (0 ms)");
          agentSkills = cached.agentSkills;
          allAvailableSkills = cached.allSkills;
          projectContext = cached.projectContext;
          mcpTools = cached.mcpTools;
        } else {
          send("status", { message: "Loading skills..." });
          const t1 = Date.now();
          [agentSkills, allAvailableSkills, projectContext, mcpTools] = await Promise.all([
            loadAgentSkillsAsync(agent.skillIds ?? [], sandbox),
            loadAllSkillsAsync(sandbox),
            loadProjectContextFiles(sandbox),
            McpClientManager.resolveTools(mcpServerIds),
          ]);
          console.log("[chat][timing] skills+context+mcp parallel:", Date.now() - t1, "ms");

          setCachedResources(agentId, {
            agentSkills,
            allSkills: allAvailableSkills,
            projectContext,
            mcpTools,
          });
        }

        const filteredTools = toolPipeline.applyPolicy(
          [...builtinTools, ...mcpTools, ...memoryTools],
          agent.toolPolicy ?? {},
        );
        const hasWorkspace = "readWorkspaceFile" in sandbox;
        console.log("[chat] workspace available:", hasWorkspace);
        const toolContext = {
          userId, agentId, sessionId, sandbox,
          workspace: hasWorkspace ? {
            readFile: (p: string) => (sandbox as { readWorkspaceFile(p: string): Promise<string> }).readWorkspaceFile(p),
            writeFile: (p: string, c: string) => (sandbox as { writeWorkspaceFile(p: string, c: string): Promise<void> }).writeWorkspaceFile(p, c),
            exists: (p: string) => (sandbox as { workspaceExists(p: string): Promise<boolean> }).workspaceExists(p),
            readDir: (p: string) => (sandbox as { readWorkspaceDir(p: string): Promise<{ path: string; isDirectory: boolean }[]> }).readWorkspaceDir(p),
          } : undefined,
          filesRoot: "sandboxRoot" in sandbox ? (sandbox as { sandboxRoot: string }).sandboxRoot : undefined,
        };
        const toolMap = bridgeToolsToAiSdk(filteredTools, toolContext);

        const availableSkillNames = allAvailableSkills.map((s) => s.name);

        if (activeSkill && !agentSkills.some((s) => s.name === activeSkill)) {
          const activated = allAvailableSkills.find((s) => s.name === activeSkill);
          if (activated) agentSkills.push(activated);
        }

        let systemPrompt = buildSystemPrompt({
          agent, skills: agentSkills, tools: filteredTools,
          toolNames: filteredTools.map((t) => t.name),
          user: { name: session.user.name ?? undefined },
          memoryEnabled: agentMemoryConfig?.enabled !== false,
          projectContext,
        });

        if (recalledMemories) {
          systemPrompt += `\n\n## Recalled Memories\n\nThe following memories were automatically retrieved from the knowledge base. Use them naturally in your response — greet the user personally, continue prior context, and respect stored preferences:\n\n${recalledMemories}`;
        }

        if (activeSkill) {
          systemPrompt += `\n\n## Active Skill\n\nThe user has explicitly activated the skill "${activeSkill}". Prioritize following that skill's guidelines in your response.`;
        }
        if (availableSkillNames.length > 0) {
          systemPrompt += `\n\n## Skill Suggestions\n\nAvailable skills: ${availableSkillNames.join(", ")}.\nIf any of these skills would help the user's likely next task, append at the very end of your reply (this marker is automatically stripped and hidden from the user):\n<skill_suggestions>skill-name-1,skill-name-2</skill_suggestions>`;
        }

        if (history.length === 0) {
          systemPrompt += `\n\n## Session Title\n\nThis is the first message in a new conversation. Generate a short, descriptive title (under 20 characters, use the same language as the user) summarizing what this conversation is about. Append it at the very end of your reply (this marker is automatically stripped and hidden from the user):\n<session_title>简短的会话标题</session_title>`;
        }

        // Compaction (with pre-compaction memory flush à la OpenClaw)
        const contextLimit = agent.maxTokens ? agent.maxTokens * 50 : 200_000;
        const tokenEstimate = estimateTokenCount(systemPrompt, coreMessages);
        let finalMessages = coreMessages;
        if (tokenEstimate > contextLimit * 0.85) {
          // Agent-driven memory flush: give the agent a turn to save memories via write_file
          const [chatSession] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
          const currentCompaction = chatSession?.compactionCount ?? 0;
          const lastFlush = chatSession?.memoryFlushCount ?? 0;
          if (lastFlush < currentCompaction + 1) {
            send("status", { message: "Saving memories..." });
            const today = new Date().toISOString().slice(0, 10);
            try {
              await generateText({
                model: kimi(modelName),
                system: [
                  "Pre-compaction memory flush turn.",
                  "The session is near auto-compaction; capture durable memories to disk.",
                  "Call `memory_write` for each important fact, decision, preference, or task from the conversation.",
                  "Use concise markdown. Each entry must be understandable standalone.",
                  "If nothing worth saving, just reply with OK.",
                ].join(" "),
                messages: [
                  ...coreMessages.slice(-30),
                  { role: "user" as const, content: "Pre-compaction memory flush. Review the conversation and store durable memories (decisions, tasks, preferences, facts, people, context) using memory_write. If nothing to store, reply OK." },
                ],
                tools: toolMap,
                maxSteps: 5,
                maxTokens: 1024,
                temperature: 0.1,
              });
              invalidateSync(userId);
              console.log("[chat] Agent-driven memory flush completed");
            } catch (err) {
              console.warn("[chat] Memory flush failed:", err);
            }
            await db.update(sessions)
              .set({ memoryFlushCount: currentCompaction + 1 })
              .where(eq(sessions.id, sessionId));
          }

          send("status", { message: "Compacting history..." });
          finalMessages = await compactHistory(coreMessages, { contextLimit });
          await db.update(sessions).set({ compactionCount: sql`compaction_count + 1` })
            .where(eq(sessions.id, sessionId));
        }

        console.log("[chat][timing] preparation total:", Date.now() - prepStart, "ms");
        send("status", { message: "Thinking..." });
        // --- End preparation ---

        let currentMessages = finalMessages;
        let fullText = "";
        let totalPromptTokens = 0;
        let totalCompletionTokens = 0;
        let totalTokensUsed = 0;
        let succeeded = false;

        // Retry loop: context overflow → compact → retry
        for (
          let attempt = 0;
          attempt <= MAX_OVERFLOW_RETRIES;
          attempt++
        ) {
          if (attempt > 0) {
            console.log(`[chat] Overflow retry #${attempt}, compacting...`);
            send("retry", {
              attempt,
              reason: "context_overflow",
            });
            currentMessages = await compactHistory(currentMessages, {
              contextLimit: Math.floor(contextLimit * 0.5),
              keepRecent: Math.max(2, 6 - attempt * 2),
            });
            await db.update(sessions)
              .set({
                compactionCount: sql`compaction_count + 1`,
              })
              .where(eq(sessions.id, sessionId));
            fullText = "";
          }

          let stepNumber = 0;

          try {
            send("step-start", {
              step: stepNumber + 1,
              type: "inference",
            });

            const apiBaseUrl = process.env.KIMI_BASE_URL ?? "https://api.kimi.com/coding/v1";
            const toolNames = Object.keys(toolMap);
            console.log(
              "[chat] Starting streamText →",
              apiBaseUrl,
              "model:",
              modelName,
              "messages:",
              currentMessages.length,
              "systemPromptLen:",
              systemPrompt.length,
              "tools:",
              toolNames.length,
              toolNames,
              attempt > 0 ? `(retry #${attempt})` : "",
            );

            const streamStartTime = Date.now();
            const result = streamText({
              model: kimi(modelName),
              system: systemPrompt,
              messages: currentMessages,
              tools: toolMap,
              maxSteps: agent.maxSteps ?? 25,
              temperature: (agent.temperature ?? 7) / 10,
              maxTokens: agent.maxTokens ?? 4096,
              abortSignal: timeoutController.signal,
              onStepFinish: async (step) => {
                const toolCalls = (step.toolCalls ?? []) as Array<{
                  toolCallId: string;
                  toolName: string;
                  args: unknown;
                }>;
                const toolResults = (step.toolResults ?? []) as Array<{
                  toolCallId: string;
                  toolName: string;
                  result: unknown;
                  isError?: boolean;
                }>;

                for (const tc of toolCalls) {
                  send("tool-call-start", {
                    id: tc.toolCallId,
                    name: tc.toolName,
                    args: tc.args,
                  });
                }
                for (const tr of toolResults) {
                  send("tool-call-result", {
                    id: tr.toolCallId,
                    name: tr.toolName,
                    result: tr.result,
                    isError: tr.isError ?? false,
                  });
                }

                // Emit step-end for completed step
                send("step-end", {
                  step: stepNumber + 1,
                  toolCalls: toolCalls.length,
                  hasText: !!(step.text?.length),
                });

                stepNumber++;

                // Emit step-start for next step
                send("step-start", {
                  step: stepNumber + 1,
                  type: "inference",
                });
              },
            });

            let firstChunk = true;
            for await (const delta of result.textStream) {
              if (firstChunk) {
                console.log("[chat][timing] first chunk:", Date.now() - streamStartTime, "ms");
                firstChunk = false;
              }
              fullText += delta;
              send("text-delta", { delta });
            }
            console.log("[chat][timing] stream done:", Date.now() - streamStartTime, "ms");

            // Emit step-end for final step
            send("step-end", {
              step: stepNumber + 1,
              toolCalls: 0,
              hasText: fullText.length > 0,
            });

            // Fetch usage — non-blocking: don't let it hang the response
            try {
              const usage = await Promise.race([
                result.usage,
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error("Usage fetch timeout")), 5_000),
                ),
              ]);
              totalPromptTokens = usage.promptTokens;
              totalCompletionTokens = usage.completionTokens;
              totalTokensUsed = usage.totalTokens;
            } catch (e) {
              console.warn("[chat] Could not fetch usage (skipped):", (e as Error).message);
            }

            console.log("[chat] Result details:", {
              text: fullText.slice(0, 100),
              steps: stepNumber + 1,
              promptTokens: totalPromptTokens,
              completionTokens: totalCompletionTokens,
            });

            // Detect empty response from model
            if (!fullText.trim()) {
              console.warn("[chat] Model returned empty response from", apiBaseUrl);
              send("error", {
                message: `Model "${modelName}" returned an empty response. Please check the API key and model availability.`,
              });
            }

            succeeded = true;
            break; // Success — exit retry loop
          } catch (err) {
            if (
              attempt < MAX_OVERFLOW_RETRIES &&
              isContextOverflowError(err)
            ) {
              console.warn(
                `[chat] Context overflow on attempt ${attempt + 1}, will retry`,
              );
              continue;
            }
            throw err;
          }
        }

        if (!succeeded) {
          throw new Error(
            "Failed after overflow retries — context still too large",
          );
        }

        // Parse and strip skill suggestions before saving
        const sugMatch = fullText.match(/<skill_suggestions>([\s\S]*?)<\/skill_suggestions>/);
        if (sugMatch) {
          const suggestedSkills = sugMatch[1].split(",").map((s) => s.trim()).filter(Boolean);
          fullText = fullText.replace(/<skill_suggestions>[\s\S]*?<\/skill_suggestions>/, "").trim();
          send("skill-recommendations", { skills: suggestedSkills });
        }

        // Parse and strip session title before saving
        let generatedTitle: string | null = null;
        const titleMatch = fullText.match(/<session_title>([\s\S]*?)<\/session_title>/);
        if (titleMatch) {
          generatedTitle = titleMatch[1].trim().slice(0, 50);
          fullText = fullText.replace(/<session_title>[\s\S]*?<\/session_title>/, "").trim();
        }

        // Save assistant message (with suggestions stripped)
        await db.insert(messages)
          .values({
            sessionId,
            role: "assistant",
            content: fullText,
            model: modelName,
            inputTokens: totalPromptTokens,
            outputTokens: totalCompletionTokens,
          });

        // Update session token stats
        await db.update(sessions)
          .set({
            inputTokens: sql`input_tokens + ${totalPromptTokens}`,
            outputTokens: sql`output_tokens + ${totalCompletionTokens}`,
            totalTokens: sql`total_tokens + ${totalTokensUsed}`,
            updatedAt: new Date(),
          })
          .where(eq(sessions.id, sessionId));

        // Auto-generate session title
        if (history.length === 0) {
          const title = generatedTitle || (message.length > 50 ? message.slice(0, 50) + "..." : message);
          await db.update(sessions)
            .set({ title })
            .where(eq(sessions.id, sessionId));
          send("title-updated", { sessionId, title });
        }

        // Memory extraction removed — agent writes memories proactively via write_file

        console.log("[chat] Stream finished", {
          inputTokens: totalPromptTokens,
          outputTokens: totalCompletionTokens,
          textLen: fullText.length,
        });
        send("finish", {
          inputTokens: totalPromptTokens,
          outputTokens: totalCompletionTokens,
        });
      } catch (err) {
        console.error(
          "[chat] Stream error:",
          err instanceof Error ? err.message : err,
        );
        // Produce a friendly message for sandbox connectivity errors
        let errorMsg = err instanceof Error ? err.message : "Unknown error";
        if (errorMsg.includes("fetch failed") || errorMsg.includes("Sandbox API error")) {
          const proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
          errorMsg = proxyUrl
            ? `Sandbox connection failed (via proxy ${proxyUrl}). Please check your network.`
            : "Sandbox connection failed. Please check your network and try again.";
        }
        send("error", { message: errorMsg });
      } finally {
        clearTimeout(timeoutTimer);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
