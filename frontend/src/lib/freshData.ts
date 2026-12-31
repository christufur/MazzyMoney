import { useEffect, useSyncExternalStore } from 'react';
import { transactionAPI } from '@/services/api';

/** Older than this when the app opens or comes back to the front, and the banks are asked again. */
const STALE_MS = 30 * 60_000;
const POLL_MS = 3000;
/** Five minutes. A sync that takes longer still finishes on the server. */
const MAX_POLLS = 100;

const SYNC_CHANGED = 'mazzy:sync-changed';
const SYNCED = 'mazzy:synced';

let running: Promise<void> | null = null;
let lastTry = 0;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function untilDone() {
  for (let poll = 0; poll < MAX_POLLS; poll++) {
    await pause(POLL_MS);
    const now = await transactionAPI.getSyncStatus().catch(() => null);
    if (now && now.status !== 'SYNCING') break;
  }
  window.dispatchEvent(new Event(SYNCED));
}

/** Starts a sync, or follows the one that already runs. Rejects only when it could not start. */
export function syncNow(): Promise<void> {
  if (running) return running;
  lastTry = Date.now();
  running = transactionAPI
    .syncTransactions(false)
    .catch((error: any) => {
      // 409: another device or the 4-hour sweep already runs one.
      if (error.response?.status !== 409) throw error;
    })
    .then(untilDone)
    .finally(() => {
      running = null;
      window.dispatchEvent(new Event(SYNC_CHANGED));
    });
  window.dispatchEvent(new Event(SYNC_CHANGED));
  return running;
}

/** Quiet: on a failure the stored numbers stay, with their age beside them. */
export async function syncIfStale(): Promise<void> {
  // One try per window, so a bank that keeps failing is not asked at each glance.
  if (running || Date.now() - lastTry < STALE_MS) return;
  const now = await transactionAPI.getSyncStatus().catch(() => null);
  const stale = now?.items?.some(
    (item: { status: string; lastSyncAt: string | null }) =>
      item.status !== 'LOGIN_REQUIRED' &&
      (!item.lastSyncAt || Date.now() - new Date(item.lastSyncAt).getTime() > STALE_MS)
  );
  if (now?.status === 'SYNCING' || stale) await syncNow().catch(() => undefined);
}

/** Runs while someone is signed in: once at the start, then each time the app comes to the front. */
export function useFreshData(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    const check = () => {
      if (document.visibilityState === 'visible') void syncIfStale();
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [signedIn]);
}

const subscribe = (listener: () => void) => {
  window.addEventListener(SYNC_CHANGED, listener);
  return () => window.removeEventListener(SYNC_CHANGED, listener);
};
export const useSyncing = () => useSyncExternalStore(subscribe, () => running !== null);

/** New rows and balances are stored: load them without a loading state. */
export const onSynced = (listener: () => void) => {
  window.addEventListener(SYNCED, listener);
  return () => window.removeEventListener(SYNCED, listener);
};
