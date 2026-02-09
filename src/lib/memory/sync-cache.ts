/**
 * Process-level cache for memory workspace sync.
 *
 * Avoids re-running syncWorkspaceFiles on every chat request
 * when nothing has changed. Invalidated by memory uploads/deletes.
 */

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes hard TTL

type SyncEntry = {
  lastSyncAt: number;
  dirty: boolean;
};

const syncState = new Map<string, SyncEntry>();

/**
 * Check whether a full workspace sync is needed for this user.
 * Returns false if sync was done recently and no invalidation occurred.
 */
export function isSyncNeeded(userId: string): boolean {
  const entry = syncState.get(userId);
  if (!entry) return true;
  if (entry.dirty) return true;
  if (Date.now() - entry.lastSyncAt > CACHE_TTL_MS) return true;
  return false;
}

/**
 * Mark sync as completed for this user.
 */
export function markSyncDone(userId: string): void {
  syncState.set(userId, { lastSyncAt: Date.now(), dirty: false });
}

/**
 * Invalidate the sync cache so the next chat request triggers a full sync.
 * Called after memory upload, delete, or workspace file changes.
 */
export function invalidateSync(userId: string): void {
  const entry = syncState.get(userId);
  if (entry) {
    entry.dirty = true;
  }
  // If no entry exists, next isSyncNeeded() returns true anyway.
}
