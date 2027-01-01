import { useState, useEffect, useCallback } from 'react';
import {
  loadWatches,
  addWatch,
  updateWatch,
  patchWatch,
  removeWatch,
  setWatchServerId,
} from '../storage/watches';
import { claimSnapshot, removeSnapshotsForWatch } from '../storage/snapshots';
import { removeEventsForWatch } from '../storage/events';
import {
  createMonitoringTarget,
  deleteMonitoringTarget,
  fetchMonitoringStatus,
  type ServerTargetStatus,
} from '../api/client';
import { claimRegistrationAttempt } from '../lib/serverRegistration';
import type { WatchTarget } from '../types';

const APP_ID = 'com.ktbatterham.headerwatch';

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function hostFromUrl(url: string): string {
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
  } catch {
    return url;
  }
}

// Register any watch that has no server target yet, including ones whose earlier
// attempt failed. Returns true if any stored watch changed.
async function registerMissing(data: WatchTarget[]): Promise<boolean> {
  let changed = false;
  for (const w of data) {
    if (!claimRegistrationAttempt(w)) continue;
    const serverTargetId = await createMonitoringTarget(w.url, 'daily', APP_ID);
    if (!serverTargetId && w.serverTargetId === null) continue; // still failing
    if (serverTargetId && !(await loadWatches()).some((x) => x.id === w.id)) {
      await deleteMonitoringTarget(serverTargetId); // removed while registering
      continue;
    }
    await setWatchServerId(w.id, serverTargetId ?? null);
    changed = true;
  }
  return changed;
}

export function useWatches() {
  const [watches, setWatches] = useState<WatchTarget[]>([]);
  const [loading, setLoading] = useState(true);
  // Server-authored per-watch status keyed by LOCAL watch id (mapped via
  // serverTargetId). Empty/absent = fall back to local fields.
  const [serverStatus, setServerStatus] = useState<Map<string, ServerTargetStatus>>(new Map());

  const loadServerStatus = useCallback(async (data: WatchTarget[]) => {
    const byServerId = await fetchMonitoringStatus();
    if (!byServerId) return;
    const byLocalId = new Map<string, ServerTargetStatus>();
    for (const w of data) {
      if (w.serverTargetId && byServerId.has(w.serverTargetId)) {
        byLocalId.set(w.id, byServerId.get(w.serverTargetId)!);
      }
    }
    setServerStatus(byLocalId);
  }, []);

  const refresh = useCallback(async () => {
    const data = await loadWatches();
    setWatches(data);
    setLoading(false);
    loadServerStatus(data);
    // Not awaited: with no connection this must not hold up the list or saving a watch.
    registerMissing(data)
      .then(async (changed) => {
        if (!changed) return;
        const updated = await loadWatches();
        setWatches(updated);
        loadServerStatus(updated);
      })
      .catch(() => {});
  }, [loadServerStatus]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const add = useCallback(
    async (url: string, baselineSnapshotId: string): Promise<WatchTarget> => {
      const normalized = url.startsWith('http') ? url : `https://${url}`;
      const watch: WatchTarget = {
        id: makeId(),
        url: normalized,
        host: hostFromUrl(normalized),
        addedAt: new Date().toISOString(),
        lastCheckedAt: null,
        lastGrade: null,
        lastScore: null,
        baselineSnapshotId,
        hasAlert: false,
        checkIntervalHours: 24,
      };
      claimRegistrationAttempt(watch); // registered below; keep refresh() off it
      await addWatch(watch);
      // Re-parent the baseline snapshot (captured under '__pending__' before the
      // watch id existed) so it appears in this watch's history and can't be
      // trimmed out of the placeholder bucket.
      await claimSnapshot(baselineSnapshotId, watch.id);
      // Register server-side monitoring so the backend scans daily + pushes drift
      // even when the app is closed. Best-effort — the local checker still runs.
      const serverTargetId = await createMonitoringTarget(normalized, 'daily', APP_ID);
      const stored: WatchTarget = { ...watch, serverTargetId: serverTargetId ?? null };
      await setWatchServerId(watch.id, stored.serverTargetId ?? null);
      await refresh();
      return stored;
    },
    [refresh],
  );

  const update = useCallback(
    async (watch: WatchTarget) => {
      await updateWatch(watch);
      await refresh();
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: string) => {
      const existing = (await loadWatches()).find((w) => w.id === id);
      if (existing?.serverTargetId) await deleteMonitoringTarget(existing.serverTargetId);
      await removeWatch(id);
      await removeSnapshotsForWatch(id);
      await removeEventsForWatch(id);
      await refresh();
    },
    [refresh],
  );

  const clearAlert = useCallback(
    async (id: string) => {
      // Read from storage, not hook state — this hook instance's `watches` may
      // not have loaded yet when a detail screen calls this right after mount.
      const w = (await loadWatches()).find((x) => x.id === id);
      if (w && w.hasAlert) {
        await patchWatch(id, { hasAlert: false });
        await refresh();
      }
    },
    [refresh],
  );

  return { watches, loading, serverStatus, refresh, add, update, remove, clearAlert };
}
