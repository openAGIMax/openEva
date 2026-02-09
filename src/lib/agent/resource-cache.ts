/**
 * In-memory cache for agent resources (skills, project context, MCP tools)
 * that don't change between chat requests. Avoids re-reading filesystem
 * and re-connecting MCP servers on every API call.
 *
 * Cache is keyed by agentId and auto-expires after TTL.
 */

import type { SkillEntry } from "@/lib/skills/types";
import type { ProjectContextFile } from "./system-prompt";
import type { AgentTool } from "@/lib/tools/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTool = AgentTool<any>;

type CachedResources = {
  agentSkills: SkillEntry[];
  allSkills: SkillEntry[];
  projectContext: ProjectContextFile[];
  mcpTools: AnyTool[];
  cachedAt: number;
};

const CACHE_TTL_MS = 10 * 60_000; // 10 minutes

const cache = new Map<string, CachedResources>();

export function getCachedResources(agentId: string): CachedResources | null {
  const entry = cache.get(agentId);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    cache.delete(agentId);
    return null;
  }
  return entry;
}

export function setCachedResources(
  agentId: string,
  resources: Omit<CachedResources, "cachedAt">,
): void {
  cache.set(agentId, { ...resources, cachedAt: Date.now() });
}

export function invalidateCache(agentId?: string): void {
  if (agentId) {
    cache.delete(agentId);
  } else {
    cache.clear();
  }
}
