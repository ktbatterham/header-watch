// Foreground catch-up for overdue checks. iOS decides if and when the background
// task runs, so a site could otherwise stay unchecked for days, even while the user
// has the app open.
import { ApiError, NetworkError } from '../api/client';
import { loadWatches } from '../storage/watches';
import { checkWatch, isDue } from './checkWatch';

// Every check is a full scan and counts towards the backend's per-client limit, which
// the user also needs for adding sites and "Check now". So start at most MAX_SCANS in
// any WINDOW_MS, however often the list is opened. A site is tried once per window.
const MAX_SCANS = 3;
const WINDOW_MS = 5 * 60 * 1000;
const lastAttemptAt = new Map<string, number>(); // watch id -> ms, this session
let running = false;

const attemptedRecently = (at: number | undefined) =>
  at !== undefined && Date.now() - at < WINDOW_MS;

const lastChecked = (at: string | null) => (at ? new Date(at).getTime() : 0);

/**
 * Checks overdue watches one at a time, longest overdue first, calling `onChecked`
 * after each saved result. Sends no notification: the user is already looking at the
 * list, which shows the alert. Failures leave the last good result in place.
 */
export async function checkDueWatches(onChecked: () => void): Promise<void> {
  if (running) return;
  running = true;
  try {
    const due = (await loadWatches())
      .filter(isDue)
      .sort((a, b) => lastChecked(a.lastCheckedAt) - lastChecked(b.lastCheckedAt));
    for (const { id } of due) {
      if ([...lastAttemptAt.values()].filter(attemptedRecently).length >= MAX_SCANS) return;
      if (attemptedRecently(lastAttemptAt.get(id))) continue;
      // Re-read: it may have been removed, edited or checked since the pass began.
      const watch = (await loadWatches()).find((w) => w.id === id);
      if (!watch || !isDue(watch)) continue;
      lastAttemptAt.set(id, Date.now());
      try {
        await checkWatch(watch, { repeatKnownDrift: false });
        onChecked();
      } catch (error) {
        // Offline or rate limited: the remaining sites would fail the same way.
        if (error instanceof NetworkError) return;
        if (error instanceof ApiError && error.status === 429) return;
      }
    }
  } finally {
    running = false;
  }
}
