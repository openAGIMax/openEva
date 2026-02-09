import { Cron } from "croner";
import type { CronSchedule } from "@/db/schema";

/**
 * Compute the next run time for a schedule.
 * Returns Date or undefined if no future run is possible.
 */
export function computeNextRun(
  schedule: CronSchedule,
  now: Date = new Date(),
): Date | undefined {
  switch (schedule.kind) {
    case "at": {
      const at = new Date(schedule.at);
      return at.getTime() > now.getTime() ? at : undefined;
    }
    case "every": {
      const next = new Date(now.getTime() + schedule.everyMs);
      return next;
    }
    case "cron": {
      try {
        const job = new Cron(schedule.expr, {
          timezone: schedule.tz,
        });
        const next = job.nextRun(now);
        return next ?? undefined;
      } catch {
        return undefined;
      }
    }
  }
}

/**
 * Format a schedule for display.
 */
export function formatSchedule(schedule: CronSchedule): string {
  switch (schedule.kind) {
    case "at":
      return `Once at ${new Date(schedule.at).toLocaleString()}`;
    case "every": {
      const ms = schedule.everyMs;
      if (ms < 60_000) return `Every ${Math.round(ms / 1000)}s`;
      if (ms < 3600_000) return `Every ${Math.round(ms / 60_000)}m`;
      if (ms < 86400_000) return `Every ${(ms / 3600_000).toFixed(1)}h`;
      return `Every ${(ms / 86400_000).toFixed(1)}d`;
    }
    case "cron":
      return `Cron: ${schedule.expr}${schedule.tz ? ` (${schedule.tz})` : ""}`;
  }
}

/**
 * Parse a duration string like "10m", "1h", "1d" into milliseconds.
 */
export function parseDurationMs(input: string): number | null {
  const m = input.trim().match(/^(\d+(?:\.\d+)?)\s*(s|m|h|d|ms)$/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  const unit = m[2].toLowerCase();
  switch (unit) {
    case "ms":
      return val;
    case "s":
      return val * 1000;
    case "m":
      return val * 60_000;
    case "h":
      return val * 3600_000;
    case "d":
      return val * 86400_000;
    default:
      return null;
  }
}
