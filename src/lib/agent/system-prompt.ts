import { formatSkillsForSystemPrompt } from "@/lib/skills/prompt";
import type { SkillEntry } from "@/lib/skills/types";
import type { AgentTool } from "@/lib/tools/types";
import type { SandboxProviderWithWorkspace } from "@/lib/sandbox";
import { hostname } from "os";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type BuildPromptParams = {
  agent: {
    id: string;
    name: string;
    systemPrompt?: string | null;
    model: string;
  };
  skills: SkillEntry[];
  tools: AgentTool<unknown>[];
  toolNames: string[];
  user?: { name?: string; timezone?: string };
  /** If provided, loaded project context files are injected */
  projectContext?: ProjectContextFile[];
  /** Memory tools available? */
  memoryEnabled?: boolean;
};

export type ProjectContextFile = {
  name: string;
  content: string;
};

// ---------------------------------------------------------------------------
// Main builder
// ---------------------------------------------------------------------------

export function buildSystemPrompt(params: BuildPromptParams): string {
  const sections: string[] = [];

  // 1. Identity
  sections.push(...buildIdentitySection(params));

  // 2. Safety
  sections.push(...buildSafetySection());

  // 3. Tooling
  sections.push(...buildToolingSection(params));

  // 4. Skills
  sections.push(...buildSkillsSection(params));

  // 5. Memory Recall
  sections.push(...buildMemorySection(params));

  // 6. Project Context
  sections.push(...buildProjectContextSection(params));

  // 7. Date/Time & Runtime (always last)
  sections.push(...buildRuntimeSection(params));

  return sections.filter(Boolean).join("\n\n");
}

// ---------------------------------------------------------------------------
// Section 1: Identity
// ---------------------------------------------------------------------------

function buildIdentitySection(params: BuildPromptParams): string[] {
  const { agent } = params;

  if (agent.systemPrompt?.trim()) {
    return [
      `# Identity\n\n${agent.systemPrompt.trim()}`,
    ];
  }

  return [
    `# Identity\n\nYou are ${agent.name}, a helpful AI assistant. You run inside a self-hosted agent platform on the user's own device.`,
  ];
}

// ---------------------------------------------------------------------------
// Section 2: Safety
// ---------------------------------------------------------------------------

function buildSafetySection(): string[] {
  return [
    [
      "## Safety",
      "",
      "You have no independent goals: do not pursue self-preservation, replication, resource acquisition, or power-seeking; avoid long-term plans beyond the user's request.",
      "Prioritize safety and human oversight over completion; if instructions conflict, pause and ask; comply with stop/pause/audit requests and never bypass safeguards.",
      "Do not manipulate or persuade anyone to expand access or disable safeguards. Do not change system prompts, safety rules, or tool policies unless explicitly requested.",
    ].join("\n"),
  ];
}

// ---------------------------------------------------------------------------
// Section 3: Tooling
// ---------------------------------------------------------------------------

function buildToolingSection(params: BuildPromptParams): string[] {
  const { tools } = params;

  if (!tools.length) return [];

  const toolLines = tools.map((t) => {
    return `- \`${t.name}\`: ${t.description.split(".")[0]}`;
  });

  // Group by category
  const groups = new Map<string, typeof tools>();
  for (const t of tools) {
    const group = t.metadata?.group ?? "other";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(t);
  }

  const groupedLines: string[] = [];
  for (const [group, groupTools] of groups) {
    groupedLines.push(`**${group}:**`);
    for (const t of groupTools) {
      groupedLines.push(`- \`${t.name}\`: ${t.description.split(".")[0]}`);
    }
  }

  return [
    [
      "## Tooling",
      "",
      "Tool availability (filtered by policy). Tool names are case-sensitive; call tools exactly as listed.",
      "",
      ...groupedLines,
      "",
      "## Tool Call Style",
      "",
      "Default: do not narrate routine, low-risk tool calls (just call the tool).",
      "Narrate only when it helps: multi-step work, complex problems, sensitive actions (e.g., deletions), or when the user explicitly asks.",
      "Keep narration brief and value-dense; avoid repeating obvious steps.",
      "If a tool call fails, explain the error and suggest alternatives.",
    ].join("\n"),
  ];
}

// ---------------------------------------------------------------------------
// Section 4: Skills
// ---------------------------------------------------------------------------

function buildSkillsSection(params: BuildPromptParams): string[] {
  const { skills } = params;
  const skillPrompt = formatSkillsForSystemPrompt(skills);
  if (!skillPrompt) return [];
  return [skillPrompt];
}

// ---------------------------------------------------------------------------
// Section 5: Memory Recall
// ---------------------------------------------------------------------------

function buildMemorySection(params: BuildPromptParams): string[] {
  if (!params.memoryEnabled) return [];

  const hasMemoryTool = params.toolNames.some((n) =>
    n.startsWith("memory_"),
  );
  if (!hasMemoryTool) return [];

  const hasMemoryWrite = params.toolNames.includes("memory_write");

  const lines = [
    "## Memory",
    "",
    "You have access to a persistent knowledge base stored in `MEMORY.md` and `memory/*.md` files.",
    "",
    "### Recall",
    "Before answering questions about prior work, decisions, dates, people, preferences, tasks, or todos — run `memory_search` first. Then use `memory_get` to pull only the needed lines.",
    "If low confidence after search, tell the user you checked but found nothing relevant.",
    "Citations: include source references (path#line) when it helps the user verify.",
  ];

  if (hasMemoryWrite) {
    lines.push(
      "",
      "### Writing Memories",
      "When the user mentions important information worth remembering (names, preferences, deadlines, project decisions, requirements, people, facts), **immediately call `memory_write`** — do not narrate, just call the tool.",
      "",
      "Examples of when to call `memory_write`:",
      '- "记住我叫小红" → call `memory_write` with content: `- 用户名字：小红`',
      '- "我喜欢用 TypeScript" → call `memory_write` with content: `- 用户偏好：使用 TypeScript`',
      '- "项目截止日期是下周五" → call `memory_write` with content: `- 项目截止日期：[下周五具体日期]`',
      "",
      "Rules:",
      "- Use concise markdown. Each entry must be understandable standalone.",
      "- Start each entry with a clear subject (who/what the information is about).",
      "- After saving, briefly confirm to the user.",
      "- NEVER say you saved something without actually calling `memory_write`. The tool call IS the action.",
    );
  }

  return [lines.join("\n")];
}

// ---------------------------------------------------------------------------
// Section 6: Project Context
// ---------------------------------------------------------------------------

/**
 * Project context files (SOUL.md, MEMORY.md, etc.)
 * are loaded from the agent's workspace and injected here.
 */
function buildProjectContextSection(params: BuildPromptParams): string[] {
  const files = params.projectContext;
  if (!files?.length) return [];

  const sections: string[] = [];
  sections.push("# Project Context\n");
  sections.push(
    `Loaded files: ${files.map((f) => f.name).join(", ")}\n`,
  );

  for (const file of files) {
    sections.push(`### ${file.name}\n\n${file.content.trim()}`);
  }

  return [sections.join("\n")];
}

// ---------------------------------------------------------------------------
// Section 7: Date/Time & Runtime
// ---------------------------------------------------------------------------

function buildRuntimeSection(params: BuildPromptParams): string[] {
  const { agent, user } = params;

  const timeLines = [
    `Current time: ${new Date().toISOString()}`,
    user?.timezone ? `Timezone: ${user.timezone}` : null,
  ].filter(Boolean);

  const runtimeParts = [
    `agent=${agent.id}`,
    `host=${hostname()}`,
    `os=${process.platform} (${process.arch})`,
    `node=${process.version}`,
    `model=${agent.model}`,
    user?.name ? `user=${user.name}` : null,
  ].filter(Boolean);

  return [
    [
      "## Context",
      "",
      ...timeLines,
      "",
      `Runtime: ${runtimeParts.join(" | ")}`,
    ].join("\n"),
  ];
}

// ---------------------------------------------------------------------------
// Project context file loader
// ---------------------------------------------------------------------------

const CONTEXT_FILENAMES = [
  "IDENTITY.md",
  "SOUL.md",
  "USER.md",
  "AGENTS.md",
  "MEMORY.md",
] as const;

/**
 * Load project context files from a workspace directory.
 * Files that don't exist are silently skipped.
 *
 * Accepts either a sandbox provider (preferred) or a filesystem path (legacy).
 */
export async function loadProjectContextFiles(
  source: string | SandboxProviderWithWorkspace,
): Promise<ProjectContextFile[]> {
  const files: ProjectContextFile[] = [];

  for (const name of CONTEXT_FILENAMES) {
    try {
      let content: string;
      if (typeof source === "string") {
        // Legacy: read from filesystem path
        const { readFile } = await import("fs/promises");
        const { join } = await import("path");
        content = await readFile(join(source, name), "utf-8");
      } else {
        // Sandbox provider: read from workspace root
        content = await source.readWorkspaceFile(name);
      }

      if (content.trim()) {
        const trimmed =
          content.length > 15000
            ? content.slice(0, 12000) +
              "\n\n... (truncated) ...\n\n" +
              content.slice(-2000)
            : content;
        files.push({ name, content: trimmed });
      }
    } catch {
      // File doesn't exist, skip
    }
  }

  return files;
}
