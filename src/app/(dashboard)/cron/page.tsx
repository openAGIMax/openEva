"use client";

import { useEffect, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Plus,
  Play,
  Trash2,
  ChevronDown,
  ChevronRight,
  CheckCircle,
  XCircle,
  Clock,
  Pause,
} from "lucide-react";
import { cn } from "@/lib/utils";

type CronSchedule =
  | { kind: "at"; at: string }
  | { kind: "every"; everyMs: number }
  | { kind: "cron"; expr: string; tz?: string };

type CronJob = {
  id: string;
  name: string;
  description?: string | null;
  agentId?: string | null;
  enabled: boolean;
  schedule: CronSchedule;
  message: string;
  deleteAfterRun: boolean;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  runCount: number;
  lastStatus?: "success" | "error" | null;
  lastError?: string | null;
  createdAt: string;
};

type CronRun = {
  id: string;
  status: "success" | "error";
  error?: string | null;
  summary?: string | null;
  sessionId?: string | null;
  durationMs?: number | null;
  createdAt: string;
};

type Agent = { id: string; name: string };

function formatSchedule(s: CronSchedule): string {
  switch (s.kind) {
    case "at":
      return `Once: ${new Date(s.at).toLocaleString()}`;
    case "every": {
      const ms = s.everyMs;
      if (ms < 60_000) return `Every ${Math.round(ms / 1000)}s`;
      if (ms < 3_600_000) return `Every ${Math.round(ms / 60_000)}m`;
      if (ms < 86_400_000) return `Every ${(ms / 3_600_000).toFixed(1)}h`;
      return `Every ${(ms / 86_400_000).toFixed(1)}d`;
    }
    case "cron":
      return `Cron: ${s.expr}${s.tz ? ` (${s.tz})` : ""}`;
  }
}

function formatTimeAgo(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return d.toLocaleDateString();
}

export default function CronPage() {
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [expandedJob, setExpandedJob] = useState<string | null>(null);
  const [runs, setRuns] = useState<CronRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);

  // Create form state
  const [form, setForm] = useState({
    name: "",
    description: "",
    agentId: "",
    message: "",
    scheduleKind: "cron" as "at" | "every" | "cron",
    cronExpr: "*/5 * * * *",
    everyValue: "10",
    everyUnit: "m",
    atValue: "",
    deleteAfterRun: false,
  });

  const refresh = useCallback(() => {
    fetch("/api/cron")
      .then((r) => r.json())
      .then(setJobs)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
    fetch("/api/agents")
      .then((r) => r.json())
      .then(setAgents);
  }, [refresh]);

  async function createJob() {
    let schedule: CronSchedule;
    switch (form.scheduleKind) {
      case "cron":
        schedule = { kind: "cron", expr: form.cronExpr };
        break;
      case "every": {
        const units: Record<string, number> = {
          s: 1000,
          m: 60_000,
          h: 3_600_000,
          d: 86_400_000,
        };
        schedule = {
          kind: "every",
          everyMs: parseFloat(form.everyValue) * (units[form.everyUnit] ?? 60_000),
        };
        break;
      }
      case "at":
        schedule = { kind: "at", at: new Date(form.atValue).toISOString() };
        break;
    }

    await fetch("/api/cron", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        description: form.description || undefined,
        agentId: form.agentId || undefined,
        schedule,
        message: form.message,
        deleteAfterRun: form.deleteAfterRun,
      }),
    });

    setForm({
      name: "",
      description: "",
      agentId: "",
      message: "",
      scheduleKind: "cron",
      cronExpr: "*/5 * * * *",
      everyValue: "10",
      everyUnit: "m",
      atValue: "",
      deleteAfterRun: false,
    });
    setShowCreate(false);
    refresh();
  }

  async function toggleJob(id: string, enabled: boolean) {
    await fetch(`/api/cron/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    refresh();
  }

  async function deleteJob(id: string) {
    await fetch(`/api/cron/${id}`, { method: "DELETE" });
    if (expandedJob === id) setExpandedJob(null);
    refresh();
  }

  async function runJob(id: string) {
    await fetch(`/api/cron/${id}/run`, { method: "POST" });
    refresh();
    if (expandedJob === id) loadRuns(id);
  }

  async function loadRuns(id: string) {
    setRunsLoading(true);
    const res = await fetch(`/api/cron/${id}/runs`);
    const data = await res.json();
    setRuns(data);
    setRunsLoading(false);
  }

  function toggleExpand(id: string) {
    if (expandedJob === id) {
      setExpandedJob(null);
    } else {
      setExpandedJob(id);
      loadRuns(id);
    }
  }

  return (
    <div className="h-full overflow-auto rounded-none md:rounded-2xl bg-background p-4 md:p-6 shadow-panel">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">Cron Jobs</h1>
        <Button onClick={() => setShowCreate(!showCreate)}>
          <Plus className="mr-1 h-4 w-4" />
          New Job
        </Button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div className="mb-6 space-y-4 rounded-lg border p-4">
          <h2 className="text-sm font-semibold">Create Job</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Name</label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Daily report"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Agent</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={form.agentId}
                onChange={(e) => setForm({ ...form, agentId: e.target.value })}
              >
                <option value="">Default agent</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              Description (optional)
            </label>
            <Input
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
              placeholder="Generate daily summary report"
            />
          </div>

          {/* Schedule */}
          <div>
            <label className="mb-1 block text-xs font-medium">Schedule</label>
            <div className="flex gap-2">
              <select
                className="rounded-md border bg-background px-3 py-2 text-sm"
                value={form.scheduleKind}
                onChange={(e) =>
                  setForm({
                    ...form,
                    scheduleKind: e.target.value as "cron" | "every" | "at",
                  })
                }
              >
                <option value="cron">Cron Expression</option>
                <option value="every">Fixed Interval</option>
                <option value="at">One-shot</option>
              </select>

              {form.scheduleKind === "cron" && (
                <Input
                  className="flex-1"
                  value={form.cronExpr}
                  onChange={(e) =>
                    setForm({ ...form, cronExpr: e.target.value })
                  }
                  placeholder="*/5 * * * *"
                />
              )}
              {form.scheduleKind === "every" && (
                <div className="flex flex-1 gap-1">
                  <Input
                    type="number"
                    value={form.everyValue}
                    onChange={(e) =>
                      setForm({ ...form, everyValue: e.target.value })
                    }
                    className="w-20"
                  />
                  <select
                    className="rounded-md border bg-background px-2 py-2 text-sm"
                    value={form.everyUnit}
                    onChange={(e) =>
                      setForm({ ...form, everyUnit: e.target.value })
                    }
                  >
                    <option value="s">seconds</option>
                    <option value="m">minutes</option>
                    <option value="h">hours</option>
                    <option value="d">days</option>
                  </select>
                </div>
              )}
              {form.scheduleKind === "at" && (
                <Input
                  type="datetime-local"
                  className="flex-1"
                  value={form.atValue}
                  onChange={(e) =>
                    setForm({ ...form, atValue: e.target.value })
                  }
                />
              )}
            </div>
          </div>

          {/* Message */}
          <div>
            <label className="mb-1 block text-xs font-medium">
              Message (sent to agent)
            </label>
            <textarea
              className="min-h-[80px] w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              placeholder="Please generate a daily summary of today's work..."
            />
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.deleteAfterRun}
                onChange={(e) =>
                  setForm({ ...form, deleteAfterRun: e.target.checked })
                }
                className="rounded"
              />
              Delete after successful run
            </label>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowCreate(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={createJob}
                disabled={!form.name.trim() || !form.message.trim()}
              >
                Create
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Job List */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground">
          Loading...
        </div>
      ) : jobs.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground">
          <Clock className="mx-auto mb-3 h-12 w-12 opacity-30" />
          <p>No cron jobs yet</p>
          <p className="mt-1 text-xs">
            Create a scheduled task to automate agent interactions
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {jobs.map((job) => {
            const isExpanded = expandedJob === job.id;
            return (
              <div key={job.id} className="rounded-lg border">
                {/* Job row */}
                <div className="flex items-center gap-3 px-4 py-3">
                  <button onClick={() => toggleExpand(job.id)}>
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>

                  {/* Status indicator */}
                  <div
                    className={cn(
                      "h-2 w-2 rounded-full",
                      !job.enabled
                        ? "bg-gray-400"
                        : job.lastStatus === "error"
                          ? "bg-red-500"
                          : job.lastStatus === "success"
                            ? "bg-green-500"
                            : "bg-blue-500",
                    )}
                    title={job.enabled ? (job.lastStatus ?? "pending") : "disabled"}
                  />

                  {/* Name + schedule */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">
                        {job.name}
                      </span>
                      {!job.enabled && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          paused
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatSchedule(job.schedule as CronSchedule)}
                      {job.nextRunAt &&
                        ` · Next: ${formatTimeAgo(job.nextRunAt)}`}
                      {job.runCount > 0 && ` · ${job.runCount} runs`}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => runJob(job.id)}
                      title="Run now"
                    >
                      <Play className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => toggleJob(job.id, !job.enabled)}
                      title={job.enabled ? "Pause" : "Resume"}
                    >
                      {job.enabled ? (
                        <Pause className="h-3 w-3" />
                      ) : (
                        <Play className="h-3 w-3 text-green-600" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => deleteJob(job.id)}
                      title="Delete"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>

                {/* Expanded: details + run history */}
                {isExpanded && (
                  <div className="border-t px-4 py-3">
                    {job.description && (
                      <p className="mb-2 text-sm text-muted-foreground">
                        {job.description}
                      </p>
                    )}
                    <div className="mb-3 rounded bg-muted/50 px-3 py-2 text-xs">
                      <span className="font-medium">Message:</span>{" "}
                      {job.message}
                    </div>
                    {job.lastError && (
                      <div className="mb-3 rounded border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                        Last error: {job.lastError}
                      </div>
                    )}

                    {/* Run history */}
                    <h3 className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
                      Recent Runs
                    </h3>
                    {runsLoading ? (
                      <p className="text-xs text-muted-foreground">
                        Loading...
                      </p>
                    ) : runs.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No runs yet
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {runs.map((run) => (
                          <div
                            key={run.id}
                            className="flex items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-muted/50"
                          >
                            {run.status === "success" ? (
                              <CheckCircle className="h-3 w-3 text-green-500" />
                            ) : (
                              <XCircle className="h-3 w-3 text-red-500" />
                            )}
                            <span className="flex-1 truncate">
                              {run.summary ?? run.error ?? "No output"}
                            </span>
                            <span className="text-muted-foreground">
                              {run.durationMs
                                ? `${(run.durationMs / 1000).toFixed(1)}s`
                                : ""}
                            </span>
                            <span className="text-muted-foreground">
                              {run.createdAt
                                ? formatTimeAgo(run.createdAt)
                                : ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
