import { money } from '@/lib/money';

export interface BalanceSource {
  type: string;
  /** Stored (positive) balance: what the bank holds, or what a card owes. */
  balance: number;
  availableBalance: number | null;
  lastSyncAt: string | null;
  needsLogin: boolean;
}

/**
 * The number a bank app shows first, and what it is called.
 * A card's available credit stays a second line: it is not money you have.
 */
export function spendableBalance(account: BalanceSource): { amount: number; label: string; detail: string | null } {
  if (account.type === 'credit') {
    return {
      amount: Math.abs(account.balance),
      label: account.balance < 0 ? 'in credit' : 'owed',
      detail: account.availableBalance === null ? null : `${money(account.availableBalance)} available credit`,
    };
  }
  if (account.type === 'loan') return { amount: account.balance, label: 'owed', detail: null };
  if (account.availableBalance === null) return { amount: account.balance, label: 'current', detail: null };
  return { amount: account.availableBalance, label: 'available', detail: null };
}

/** "just now", "12 min ago", "2 h ago", then the date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** When these balances came from the bank: the oldest one, so the line is true for all of them. */
export function updatedLine(accounts: BalanceSource[]): string | null {
  const times = accounts.filter((a) => !a.needsLogin && a.lastSyncAt).map((a) => a.lastSyncAt as string);
  return times.length ? `Updated ${timeAgo(times.sort()[0])}` : null;
}

/** A balance the bank no longer refreshes must not look like today's. */
export const oldBalanceLine = (account: BalanceSource): string =>
  account.lastSyncAt ? `Old balance, from ${timeAgo(account.lastSyncAt)}` : 'Not updated yet';
