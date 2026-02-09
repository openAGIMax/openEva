import { pgTable, text, integer, boolean, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";

// ========== 通用字段工厂 ==========
const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => nanoid());

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).$defaultFn(() => new Date());

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).$defaultFn(() => new Date());

// ========== 类型 ==========
export type UserSettings = {
  defaultAgentId?: string;
  theme?: "light" | "dark" | "system";
  timezone?: string;
};

export type ToolPolicy = {
  allow?: string[];
  deny?: string[];
};

export type MemoryConfig = {
  enabled: boolean;
  searchWeights?: { vector: number; keyword: number };
};

export type SubagentConfig = {
  allowAgents?: string[];
};

export type SkillMetadata = {
  always?: boolean;
  emoji?: string;
  requires?: {
    tools?: string[];
    env?: string[];
  };
  tags?: string[];
};

// ========== 用户 ==========
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name"),
  avatar: text("avatar"),
  passwordHash: text("password_hash"),
  workspacePath: text("workspace_path"),
  settings: jsonb("settings").$type<UserSettings>(),
  createdAt: createdAt(),
});

// ========== Agent 定义 ==========
export const agents = pgTable("agents", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  description: text("description"),
  model: text("model").notNull().default("kimi-for-coding"),
  systemPrompt: text("system_prompt"),
  temperature: integer("temperature").default(7), // 0-10, 用时 /10
  maxTokens: integer("max_tokens").default(4096),
  maxSteps: integer("max_steps").default(25), // tool loop iterations
  isDefault: boolean("is_default").default(false),
  toolPolicy: jsonb("tool_policy").$type<ToolPolicy>(),
  skillIds: jsonb("skill_ids").$type<string[]>(),
  mcpServerIds: jsonb("mcp_server_ids").$type<string[]>(),
  memoryConfig: jsonb("memory_config").$type<MemoryConfig>(),
  subagentConfig: jsonb("subagent_config").$type<SubagentConfig>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ========== 会话 ==========
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id),
    title: text("title"),
    compactionCount: integer("compaction_count").default(0),
    memoryFlushCount: integer("memory_flush_count").default(0),
    inputTokens: integer("input_tokens").default(0),
    outputTokens: integer("output_tokens").default(0),
    totalTokens: integer("total_tokens").default(0),
    parentSessionId: text("parent_session_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("sessions_user_idx").on(t.userId),
    index("sessions_agent_idx").on(t.agentId),
  ],
);

// ========== 消息 ==========
export const messages = pgTable(
  "messages",
  {
    id: id(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    role: text("role")
      .$type<"user" | "assistant" | "system" | "tool">()
      .notNull(),
    content: text("content").notNull(),
    toolCalls: jsonb("tool_calls"),
    toolCallId: text("tool_call_id"),
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    stopReason: text("stop_reason"),
    thinkingText: text("thinking_text"),
    isCompacted: boolean("is_compacted").default(false),
    compactedBy: text("compacted_by"),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_session_idx").on(t.sessionId),
    index("messages_session_created_idx").on(t.sessionId, t.createdAt),
  ],
);

// ========== 工具注册 ==========
export const tools = pgTable("tools", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  source: text("source").$type<"builtin" | "mcp" | "custom">().notNull(),
  description: text("description").notNull(),
  parameters: jsonb("parameters").notNull(),
  enabled: boolean("enabled").default(true),
  metadata: jsonb("metadata"),
  createdAt: createdAt(),
});

// ========== MCP Server 配置 ==========
export const mcpServers = pgTable("mcp_servers", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  transport: text("transport")
    .$type<"stdio" | "sse" | "streamable-http">()
    .notNull(),
  command: text("command"),
  args: jsonb("args").$type<string[]>(),
  env: jsonb("env").$type<Record<string, string>>(),
  url: text("url"),
  headers: jsonb("headers").$type<Record<string, string>>(),
  status: text("status")
    .$type<"connected" | "disconnected" | "error">()
    .default("disconnected"),
  lastError: text("last_error"),
  enabled: boolean("enabled").default(true),
  createdAt: createdAt(),
});

// ========== Skill 定义 ==========
export const skills = pgTable("skills", {
  id: id(),
  userId: text("user_id").references(() => users.id), // null = 系统内置
  name: text("name").notNull(),
  description: text("description").notNull(),
  content: text("content").notNull(),
  metadata: jsonb("metadata").$type<SkillMetadata>(),
  source: text("source").$type<"builtin" | "user">().notNull(),
  enabled: boolean("enabled").default(true),
  createdAt: createdAt(),
});

// ========== 知识库文档 ==========
export const memoryDocuments = pgTable("memory_documents", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  agentId: text("agent_id").references(() => agents.id),
  title: text("title").notNull(),
  source: text("source")
    .$type<"upload" | "url" | "text" | "session" | "file-sync" | "auto-extract">()
    .notNull(),
  sourcePath: text("source_path"),
  contentHash: text("content_hash"),
  chunkCount: integer("chunk_count").default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ========== 定时任务 ==========
export type CronSchedule =
  | { kind: "at"; at: string } // ISO 8601 one-shot
  | { kind: "every"; everyMs: number } // fixed interval
  | { kind: "cron"; expr: string; tz?: string }; // 5-field cron

export const cronJobs = pgTable("cron_jobs", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  agentId: text("agent_id").references(() => agents.id),
  name: text("name").notNull(),
  description: text("description"),
  enabled: boolean("enabled").default(true),
  schedule: jsonb("schedule")
    .$type<CronSchedule>()
    .notNull(),
  message: text("message").notNull(), // message to send to agent
  deleteAfterRun: boolean("delete_after_run").default(false),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  runCount: integer("run_count").default(0),
  lastStatus: text("last_status").$type<"success" | "error">(),
  lastError: text("last_error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const cronRuns = pgTable(
  "cron_runs",
  {
    id: id(),
    jobId: text("job_id")
      .notNull()
      .references(() => cronJobs.id, { onDelete: "cascade" }),
    status: text("status").$type<"success" | "error">().notNull(),
    error: text("error"),
    summary: text("summary"),
    sessionId: text("session_id"),
    durationMs: integer("duration_ms"),
    createdAt: createdAt(),
  },
  (t) => [index("cron_runs_job_idx").on(t.jobId)],
);

// ========== 知识库块 ==========
export const memoryChunks = pgTable(
  "memory_chunks",
  {
    id: id(),
    documentId: text("document_id")
      .notNull()
      .references(() => memoryDocuments.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    text: text("text").notNull(),
    startLine: integer("start_line"),
    endLine: integer("end_line"),
    model: text("model"),
    contentHash: text("content_hash"),
    metadata: jsonb("metadata"),
    createdAt: createdAt(),
  },
  (t) => [index("memory_chunks_doc_idx").on(t.documentId)],
);
