import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const getSyncStatus = vi.fn();
const syncTransactions = vi.fn();
vi.mock('@/services/api', () => ({ transactionAPI: { getSyncStatus, syncTransactions } }));

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const status = (state: string, minutes: number, item = 'ACTIVE') => ({
  status: state,
  items: [{ status: item, lastSyncAt: minutesAgo(minutes) }],
});

let fresh: typeof import('./freshData');
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.clearAllMocks();
  fresh = await import('./freshData');
});
afterEach(() => vi.useRealTimers());

it('asks the banks when the data is old, then tells the pages, and does not ask again', async () => {
  const pages = vi.fn();
  const stop = fresh.onSynced(pages);
  syncTransactions.mockResolvedValue({});
  getSyncStatus.mockResolvedValueOnce(status('SYNCED', 45)).mockResolvedValueOnce(status('SYNCING', 45)).mockResolvedValue(status('SYNCED', 0));

  const done = fresh.syncIfStale();
  await vi.advanceTimersByTimeAsync(3000);
  expect(pages).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(3000);
  await done;
  expect(pages).toHaveBeenCalledTimes(1);

  getSyncStatus.mockResolvedValue(status('ERROR', 45, 'ERROR'));
  await fresh.syncIfStale();
  expect(syncTransactions).toHaveBeenCalledTimes(1);
  stop();
});

it('leaves recent data alone, and a bank that waits for a login', async () => {
  getSyncStatus.mockResolvedValue(status('SYNCED', 10));
  await fresh.syncIfStale();
  getSyncStatus.mockResolvedValue(status('TOKEN_EXPIRED', 5000, 'LOGIN_REQUIRED'));
  await fresh.syncIfStale();
  expect(syncTransactions).not.toHaveBeenCalled();
});

it('follows a sync that already runs, but reports a real failure', async () => {
  getSyncStatus.mockResolvedValue(status('SYNCED', 0));
  syncTransactions.mockRejectedValueOnce({ response: { status: 409 } });
  const followed = fresh.syncNow();
  await vi.advanceTimersByTimeAsync(3000);
  await expect(followed).resolves.toBeUndefined();

  syncTransactions.mockRejectedValueOnce({ response: { status: 500 } });
  await expect(fresh.syncNow()).rejects.toMatchObject({ response: { status: 500 } });
});
