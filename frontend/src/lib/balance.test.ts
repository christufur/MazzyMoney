import { describe, expect, it } from 'vitest';
import { spendableBalance, timeAgo, updatedLine } from './balance';

const base = { type: 'depository', balance: 900, availableBalance: 850, lastSyncAt: null, needsLogin: false };

describe('spendableBalance', () => {
  it('shows what can be spent from a bank account', () => {
    expect(spendableBalance(base)).toEqual({ amount: 850, label: 'available', detail: null });
  });

  it('says "current" when the bank gives no available balance', () => {
    expect(spendableBalance({ ...base, availableBalance: null })).toMatchObject({ amount: 900, label: 'current' });
  });

  it('shows what a card owes and keeps its credit apart', () => {
    expect(spendableBalance({ ...base, type: 'credit', balance: 120, availableBalance: 4880 })).toEqual({
      amount: 120,
      label: 'owed',
      detail: '$4,880.00 available credit',
    });
    expect(spendableBalance({ ...base, type: 'credit', balance: -20 })).toMatchObject({ amount: 20, label: 'in credit' });
  });
});

it('reads a time as people say it', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  expect(timeAgo('2026-12-31T11:59:40Z', now)).toBe('just now');
  expect(timeAgo('2026-12-31T11:01:00Z', now)).toBe('59 min ago');
  expect(timeAgo('2026-12-31T09:30:00Z', now)).toBe('2 h ago');
  expect(timeAgo('2026-12-28T12:00:00Z', now)).toBe('Dec 28');
});

it('dates the balances by the oldest bank that still works', () => {
  const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  expect(
    updatedLine([
      { ...base, lastSyncAt: at(1) },
      { ...base, lastSyncAt: at(3) },
      { ...base, lastSyncAt: at(20), needsLogin: true },
    ])
  ).toBe('Updated 3 h ago');
  expect(updatedLine([{ ...base, needsLogin: true, lastSyncAt: at(9) }])).toBeNull();
});
