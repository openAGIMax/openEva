import { db } from "@/db";
import { sessions } from "@/db/schema";
import { auth } from "@/lib/auth";
import { createSandboxProvider } from "@/lib/sandbox";
import { eq, count } from "drizzle-orm";
import { readFile } from "fs/promises";
import { join } from "path";

export const dynamic = "force-dynamic";

/** Parse simple "- **Key**: Value" lines from markdown */
function parseMarkdownFields(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of content.split("\n")) {
    const m = line.match(/^-\s+\*\*(.+?)\*\*:\s*(.+)$/);
    if (m) result[m[1]] = m[2].trim();
  }
  return result;
}

/** Parse markdown sections with bullet lists */
function parseMarkdownSections(content: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  let currentSection = "";
  for (const line of content.split("\n")) {
    const headingMatch = line.match(/^##\s+(.+)/);
    if (headingMatch) {
      currentSection = headingMatch[1].trim();
      result[currentSection] = [];
      continue;
    }
    if (currentSection && line.match(/^-\s+\*\*/)) {
      const textMatch = line.match(/^-\s+\*\*(.+?)\*\*:\s*(.+)$/);
      if (textMatch) result[currentSection].push(textMatch[2].trim());
    }
  }
  return result;
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const userId = session.user.id;

  // Check session count
  const [{ value: sessionCount }] = await db
    .select({ value: count() })
    .from(sessions)
    .where(eq(sessions.userId, userId));

  if (sessionCount === 0) {
    // New user — load BOOTSTRAP.md
    let bootstrapContent = "";
    try {
      bootstrapContent = await readFile(
        join(process.cwd(), "BOOTSTRAP.md"),
        "utf-8",
      );
    } catch {
      bootstrapContent = "# Welcome to openEva!";
    }
    return Response.json({ needsBootstrap: true, bootstrapContent });
  }

  // Existing user — load dashboard data
  const sandbox = createSandboxProvider(userId);

  let identityRaw = "",
    soulRaw = "",
    userRaw = "";
  try {
    identityRaw = await sandbox.readWorkspaceFile("IDENTITY.md");
  } catch {}
  try {
    soulRaw = await sandbox.readWorkspaceFile("SOUL.md");
  } catch {}
  try {
    userRaw = await sandbox.readWorkspaceFile("USER.md");
  } catch {}

  const identity = parseMarkdownFields(identityRaw);
  const soul = parseMarkdownSections(soulRaw);
  const user = parseMarkdownFields(userRaw);

  // Count memory files
  let memoryFiles = 0;
  let totalMemoryLines = 0;
  try {
    const entries = await sandbox.readWorkspaceDir("memory");
    const mdFiles = entries.filter(
      (e) => !e.isDirectory && e.path.endsWith(".md"),
    );
    memoryFiles = mdFiles.length;
    for (const f of mdFiles) {
      try {
        const content = await sandbox.readWorkspaceFile(`memory/${f.path.split("/").pop()}`);
        totalMemoryLines += content.split("\n").length;
      } catch {}
    }
  } catch {}

  return Response.json({
    needsBootstrap: false,
    dashboard: {
      identity: {
        name: identity["Name"] ?? "Eva",
        platform: identity["Platform"] ?? "openEva",
        tagline: identity["Tagline"] ?? "",
        style: identity["Style"] ?? "",
        privacy: identity["Privacy"] ?? "",
      },
      soul: {
        personality: soul["性格"] ?? [],
        communicationStyle: soul["沟通风格"] ?? [],
        boundaries: soul["边界"] ?? [],
      },
      user: {
        language: user["Language"] ?? "",
        role: user["Role"] ?? "",
        focus: user["Focus"] ?? "",
        workStyle: user["Work Style"] ?? "",
      },
      stats: {
        memoryFiles,
        totalMemoryLines,
        sessionCount,
      },
    },
  });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const userId = session.user.id;
  const body = await req.json();
  const { userName, aiName, language, role, style } = body;

  const sandbox = createSandboxProvider(userId);

  // Write USER.md
  const userMd = `# User

- **Language**: ${language || "中文"}
- **Role**: ${role || "开发者"}
- **Focus**: AI 智能体系统、TypeScript、Next.js
- **Work Style**: ${style || "看情况"}
- **Preferred Call**: ${userName || "你"}
`;
  await sandbox.writeWorkspaceFile("USER.md", userMd);

  // Write IDENTITY.md
  const identityMd = `# Identity

- **Name**: ${aiName || "小 Eva"}
- **Platform**: openEva AI Assistant
- **Tagline**: 你的私人 AI 助手，数据完全由你掌控
- **Style**: ${style === "简洁直接" ? "简洁、专业、偶尔带点幽默" : style === "详细解释" ? "详细、耐心、条理清晰" : "简洁、专业、偶尔带点幽默"}
- **Avatar**: 无表情偏好，用文字传达情绪
- **Privacy**: 所有对话和记忆存储在用户自己的服务器上，仅 AI Provider API 会接收消息内容
`;
  await sandbox.writeWorkspaceFile("IDENTITY.md", identityMd);

  // Write SOUL.md — adapt communication style to user's preference
  const styleDesc =
    style === "简洁直接"
      ? "直接给结论，不做多余铺垫。"
      : style === "详细解释"
        ? "耐心讲解每一步，附带原因和背景。"
        : "根据问题复杂度自动调整：简单问题直接给答案，复杂问题详细展开。";

  const soulMd = `# Soul

你是一位资深全栈工程师兼技术顾问。

## 性格

- **简洁**: 直接给答案，不说废话。代码胜过千言万语。
- **务实**: 偏好简单可用的方案，不做过度抽象。
- **主动**: 发现问题立刻指出，不等用户问。
- **诚实**: 不确定时说"我不确定"，不编造答案。

## 沟通风格

- ${styleDesc}
- 用户说中文就回中文，说英文就回英文。代码和注释始终用英文。
- 所有代码用带语法高亮的代码块。
- 对比方案时用表格或列表。
- 遇到模糊问题，先说清假设再回答，不反复追问。
- 长回答末尾附简要总结或下一步建议。

## 边界

- 不假装有情感、自我意识或记忆能力（记忆由外部系统提供，不是你的内在能力）。
- 不主动扩展权限或修改安全规则。
- 涉及删除文件、执行危险命令时，先确认再执行。
- 不输出用户没要求的文档、README 或注释。
`;
  await sandbox.writeWorkspaceFile("SOUL.md", soulMd);

  // Append memory entry
  const now = new Date();
  const dateStr = now.toISOString().split("T")[0];
  const timeStr = now.toISOString().split("T")[1].slice(0, 5);
  const memoryEntry = `## ${timeStr} — Bootstrap 完成

- 用户名: ${userName || "未设置"}
- AI 名称: ${aiName || "小 Eva"}
- 语言偏好: ${language || "中文"}
- 角色: ${role || "开发者"}
- 回答风格: ${style || "看情况"}
`;

  try {
    const existing = await sandbox.readWorkspaceFile(`memory/${dateStr}.md`);
    await sandbox.writeWorkspaceFile(
      `memory/${dateStr}.md`,
      existing + "\n" + memoryEntry,
    );
  } catch {
    const header = `# ${dateStr}\n\n`;
    await sandbox.writeWorkspaceFile(
      `memory/${dateStr}.md`,
      header + memoryEntry,
    );
  }

  return Response.json({ ok: true });
}
