import { z } from "zod";
import { db } from "@/db";
import { cronJobs, cronRuns } from "@/db/schema";
import type { CronSchedule } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { computeNextRun, formatSchedule } from "@/lib/cron/schedule";
import type { AgentTool } from "../types";

const scheduleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("at"),
    at: z.string().describe("ISO-8601 timestamp for one-shot execution"),
  }),
  z.object({
    kind: z.literal("every"),
    everyMs: z
      .number()
      .positive()
      .describe("Interval in milliseconds between runs"),
  }),
  z.object({
    kind: z.literal("cron"),
    expr: z
      .string()
      .describe('Standard 5-field cron expression, e.g. "0 9 * * *" for daily 9am'),
    tz: z
      .string()
      .optional()
      .describe('IANA timezone, e.g. "Asia/Shanghai". Defaults to server timezone'),
  }),
]);

const paramsSchema = z.object({
  action: z
    .enum(["list", "add", "remove", "update", "run", "runs"])
    .describe(
      "Action to perform. list: show all jobs; add: create new job; remove: delete a job; update: modify a job; run: trigger a job immediately; runs: show recent run history",
    ),

  // --- add ---
  name: z
    .string()
    .optional()
    .describe("Job name (required for add)"),
  description: z
    .string()
    .optional()
    .describe("Job description"),
  schedule: scheduleSchema
    .optional()
    .describe("Schedule configuration (required for add)"),
  message: z
    .string()
    .optional()
    .describe(
      "The message/prompt to send to the agent when the job runs (required for add)",
    ),
  agentId: z
    .string()
    .optional()
    .describe("Target agent ID. If omitted, uses the current agent"),
  deleteAfterRun: z
    .boolean()
    .optional()
    .describe("If true, delete the job after successful execution (for one-shot tasks)"),

  // --- remove / update / run / runs ---
  jobId: z
    .string()
    .optional()
    .describe("Job ID (required for remove, update, run, runs)"),

  // --- update ---
  patch: z
    .object({
      name: z.string().optional(),
      description: z.string().optional(),
      schedule: scheduleSchema.optional(),
      message: z.string().optional(),
      enabled: z.boolean().optional(),
      deleteAfterRun: z.boolean().optional(),
    })
    .optional()
    .describe("Fields to update (for update action)"),

  // --- list ---
  includeDisabled: z
    .boolean()
    .optional()
    .describe("Include disabled jobs in list (default: false)"),
});

type Params = z.infer<typeof paramsSchema>;

export const manageCronTool: AgentTool<Params> = {
  name: "manage_cron",
  description: `Manage scheduled/cron jobs. You can create recurring tasks, one-shot timers, or cron-expression schedules. Jobs run automatically and send a message to the specified agent.

Schedule types:
- "at": one-shot at an ISO-8601 timestamp (e.g. "2025-06-01T09:00:00+08:00")
- "every": recurring at fixed intervals in milliseconds (e.g. 3600000 for every hour)
- "cron": standard 5-field cron expression with optional timezone (e.g. "0 9 * * *" for daily 9am, "*/30 * * * *" for every 30 minutes)

Common cron patterns:
- "0 9 * * *" = daily at 9:00 AM
- "0 9 * * 1-5" = weekdays at 9:00 AM
- "*/30 * * * *" = every 30 minutes
- "0 0 * * 0" = weekly on Sunday midnight
- "0 0 1 * *" = monthly on the 1st at midnight`,

  parameters: paramsSchema,

  execute: async (params, context) => {
    const { action } = params;

    try {
      switch (action) {
        case "list":
          return await handleList(params, context.userId);
        case "add":
          return await handleAdd(params, context.userId, context.agentId);
        case "remove":
          return await handleRemove(params, context.userId);
        case "update":
          return await handleUpdate(params, context.userId);
        case "run":
          return await handleRun(params, context.userId);
        case "runs":
          return await handleRuns(params, context.userId);
        default:
          return {
            content: [{ type: "text", text: `Unknown action: ${action}` }],
            isError: true,
          };
      }
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `Error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },

  metadata: { source: "builtin", group: "automation" },
};

// ---- Handlers ----

async function handleList(params: Params, userId: string) {
  const query = db
    .select()
    .from(cronJobs)
    .where(eq(cronJobs.userId, userId));

  const allJobs = await query;
  const jobs = allJobs.filter((j) => {
    if (!params.includeDisabled && !j.enabled) return false;
    return true;
  });

  if (jobs.length === 0) {
    return {
      content: [{ type: "text" as const, text: "No scheduled jobs found." }],
    };
  }

  const lines = jobs.map((j) => {
    const schedule = j.schedule as CronSchedule;
    const status = j.enabled ? "enabled" : "disabled";
    const lastRun = j.lastRunAt
      ? new Date(j.lastRunAt).toLocaleString()
      : "never";
    const nextRun = j.nextRunAt
      ? new Date(j.nextRunAt).toLocaleString()
      : "none";

    return [
      `**${j.name}** (id: ${j.id})`,
      `  Schedule: ${formatSchedule(schedule)}`,
      `  Status: ${status} | Runs: ${j.runCount ?? 0} | Last: ${lastRun} | Next: ${nextRun}`,
      j.lastStatus === "error" && j.lastError
        ? `  Last error: ${j.lastError}`
        : null,
      `  Message: "${j.message.length > 80 ? j.message.slice(0, 80) + "..." : j.message}"`,
    ]
      .filter(Boolean)
      .join("\n");
  });

  return {
    content: [
      {
        type: "text" as const,
        text: `Found ${jobs.length} job(s):\n\n${lines.join("\n\n")}`,
      },
    ],
  };
}

async function handleAdd(params: Params, userId: string, currentAgentId: string) {
  if (!params.name) {
    return {
      content: [{ type: "text" as const, text: 'Missing required field: "name"' }],
      isError: true,
    };
  }
  if (!params.schedule) {
    return {
      content: [
        { type: "text" as const, text: 'Missing required field: "schedule"' },
      ],
      isError: true,
    };
  }
  if (!params.message) {
    return {
      content: [
        { type: "text" as const, text: 'Missing required field: "message"' },
      ],
      isError: true,
    };
  }

  const schedule = params.schedule as CronSchedule;
  const nextRun = computeNextRun(schedule, new Date());

  const [job] = await db
    .insert(cronJobs)
    .values({
      userId,
      agentId: params.agentId ?? currentAgentId,
      name: params.name,
      description: params.description ?? null,
      schedule,
      message: params.message,
      deleteAfterRun: params.deleteAfterRun ?? false,
      nextRunAt: nextRun ?? null,
      enabled: true,
    })
    .returning();

  return {
    content: [
      {
        type: "text" as const,
        text: [
          `Cron job created successfully.`,
          `  ID: ${job.id}`,
          `  Name: ${job.name}`,
          `  Schedule: ${formatSchedule(schedule)}`,
          `  Next run: ${nextRun ? nextRun.toLocaleString() : "none"}`,
          `  Message: "${params.message}"`,
        ].join("\n"),
      },
    ],
  };
}

async function handleRemove(params: Params, userId: string) {
  const jobId = params.jobId;
  if (!jobId) {
    return {
      content: [{ type: "text" as const, text: 'Missing required field: "jobId"' }],
      isError: true,
    };
  }

  const [job] = await db
    .select()
    .from(cronJobs)
    .where(and(eq(cronJobs.id, jobId), eq(cronJobs.userId, userId)));

  if (!job) {
    return {
      content: [{ type: "text" as const, text: `Job "${jobId}" not found.` }],
      isError: true,
    };
  }

  await db.delete(cronRuns).where(eq(cronRuns.jobId, jobId));
  await db.delete(cronJobs).where(eq(cronJobs.id, jobId));

  return {
    content: [
      {
        type: "text" as const,
        text: `Job "${job.name}" (${jobId}) has been deleted.`,
      },
    ],
  };
}

async function handleUpdate(params: Params, userId: string) {
  const jobId = params.jobId;
  if (!jobId) {
    return {
      content: [{ type: "text" as const, text: 'Missing required field: "jobId"' }],
      isError: true,
    };
  }

  const [job] = await db
    .select()
    .from(cronJobs)
    .where(and(eq(cronJobs.id, jobId), eq(cronJobs.userId, userId)));

  if (!job) {
    return {
      content: [{ type: "text" as const, text: `Job "${jobId}" not found.` }],
      isError: true,
    };
  }

  const patch = params.patch;
  if (!patch) {
    return {
      content: [{ type: "text" as const, text: 'Missing required field: "patch"' }],
      isError: true,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updates: Record<string, any> = { updatedAt: new Date() };

  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.description !== undefined) updates.description = patch.description;
  if (patch.message !== undefined) updates.message = patch.message;
  if (patch.enabled !== undefined) updates.enabled = patch.enabled;
  if (patch.deleteAfterRun !== undefined)
    updates.deleteAfterRun = patch.deleteAfterRun;

  if (patch.schedule !== undefined) {
    const schedule = patch.schedule as CronSchedule;
    updates.schedule = schedule;
    updates.nextRunAt = computeNextRun(schedule, new Date()) ?? null;
  }

  await db.update(cronJobs).set(updates).where(eq(cronJobs.id, jobId));

  const [updated] = await db
    .select()
    .from(cronJobs)
    .where(eq(cronJobs.id, jobId));

  return {
    content: [
      {
        type: "text" as const,
        text: `Job "${updated!.name}" (${jobId}) updated successfully.`,
      },
    ],
  };
}

async function handleRun(params: Params, userId: string) {
  const jobId = params.jobId;
  if (!jobId) {
    return {
      content: [{ type: "text" as const, text: 'Missing required field: "jobId"' }],
      isError: true,
    };
  }

  const [job] = await db
    .select()
    .from(cronJobs)
    .where(and(eq(cronJobs.id, jobId), eq(cronJobs.userId, userId)));

  if (!job) {
    return {
      content: [{ type: "text" as const, text: `Job "${jobId}" not found.` }],
      isError: true,
    };
  }

  // Import dynamically to avoid circular dependency
  const { runJobNow } = await import("@/lib/cron/service");
  await runJobNow(jobId);

  return {
    content: [
      {
        type: "text" as const,
        text: `Job "${job.name}" (${jobId}) has been triggered. Check run history for results.`,
      },
    ],
  };
}

async function handleRuns(params: Params, userId: string) {
  const jobId = params.jobId;
  if (!jobId) {
    return {
      content: [{ type: "text" as const, text: 'Missing required field: "jobId"' }],
      isError: true,
    };
  }

  // Verify ownership
  const [job] = await db
    .select()
    .from(cronJobs)
    .where(and(eq(cronJobs.id, jobId), eq(cronJobs.userId, userId)));

  if (!job) {
    return {
      content: [{ type: "text" as const, text: `Job "${jobId}" not found.` }],
      isError: true,
    };
  }

  const runs = await db
    .select()
    .from(cronRuns)
    .where(eq(cronRuns.jobId, jobId))
    .orderBy(desc(cronRuns.createdAt))
    .limit(10);

  if (runs.length === 0) {
    return {
      content: [
        {
          type: "text" as const,
          text: `No runs found for job "${job.name}" (${jobId}).`,
        },
      ],
    };
  }

  const lines = runs.map((r) => {
    const time = r.createdAt ? new Date(r.createdAt).toLocaleString() : "unknown";
    const duration = r.durationMs ? `${r.durationMs}ms` : "?";
    const summary = r.summary
      ? r.summary.length > 100
        ? r.summary.slice(0, 100) + "..."
        : r.summary
      : "";
    return [
      `[${r.status}] ${time} (${duration})`,
      r.error ? `  Error: ${r.error}` : null,
      summary ? `  Summary: ${summary}` : null,
    ]
      .filter(Boolean)
      .join("\n");
  });

  return {
    content: [
      {
        type: "text" as const,
        text: `Recent runs for "${job.name}" (last ${runs.length}):\n\n${lines.join("\n\n")}`,
      },
    ],
  };
}
