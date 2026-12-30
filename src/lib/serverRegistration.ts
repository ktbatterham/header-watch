// Decides when a watch without a server target should be (re-)registered.
//
// A failed registration is stored as `serverTargetId: null`. That used to be final:
// only `undefined` was backfilled, so one network blip while adding a site left it
// without daily server checks or push alerts for good. The backend upserts per
// owner, URL, kind and app, so trying again is safe.

const RETRY_AFTER_MS = 5 * 60 * 1000;
const lastAttemptAt = new Map<string, number>(); // local watch id -> ms, this session

/**
 * Claims a registration attempt for this watch. False when it is already registered,
 * or was attempted recently (including by another screen, still in flight).
 */
export function claimRegistrationAttempt(
  watch: { id: string; serverTargetId?: string | null },
  now: number = Date.now(),
): boolean {
  if (watch.serverTargetId) return false;
  const last = lastAttemptAt.get(watch.id);
  if (last !== undefined && now - last < RETRY_AFTER_MS) return false;
  lastAttemptAt.set(watch.id, now);
  return true;
}
