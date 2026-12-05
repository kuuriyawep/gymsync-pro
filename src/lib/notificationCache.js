// The notification menu is mounted by the layout, which remounts on every page
// switch. Keeping the last successful inbox for a short window means navigating
// between sections never waits on (or repeats) that request.
//
// The cache is keyed to the signed-in account: clearClientSessionState() wipes
// it whenever the account changes, so one user can never see another's inbox.
const CACHE_MS = 60_000;

let items = null;
let cachedAt = 0;

export function readNotificationCache() {
  if (!items || !cachedAt || Date.now() - cachedAt > CACHE_MS) return null;
  return items;
}

export function writeNotificationCache(next) {
  items = next;
  cachedAt = Date.now();
}

export function resetNotificationCache() {
  items = null;
  cachedAt = 0;
}