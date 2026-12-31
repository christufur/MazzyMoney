import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { oldBalanceLine, spendableBalance, updatedLine } from '@/lib/balance';
import { accountIcon } from '@/lib/category';
import { money } from '@/lib/money';
import { transactionsLink } from '@/lib/transactionsLink';
import type { NetWorthAccount } from '@/services/api';

interface BalancesCardProps {
  loading: boolean;
  accounts: NetWorthAccount[];
  syncing: boolean;
}

/** More than this pushes the month off a phone screen. */
const FIRST_ROWS = 5;

/** Bank accounts, then cards: the ones a person looks at each day. */
export const dailyAccounts = (accounts: NetWorthAccount[]) => [
  ...accounts.filter((a) => !a.isManual && a.type === 'depository'),
  ...accounts.filter((a) => !a.isManual && a.type === 'credit'),
];

/** The bank-app glance: what can be spent and what is owed, one tap from the charges. */
export const BalancesCard: React.FC<BalancesCardProps> = ({ loading, accounts, syncing }) => {
  const [showAll, setShowAll] = useState(false);
  const daily = dailyAccounts(accounts);

  if (!loading && daily.length === 0) return null;

  return (
    <section aria-label="Balances" className="sheet p-4 md:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="section-label">Balances</h2>
        <span aria-live="polite" className="text-xs text-muted-foreground">
          {syncing ? 'Updating…' : updatedLine(daily)}
        </span>
      </div>
      {loading ? (
        <div className="mt-3 space-y-3">
          {/* About the height of three accounts, so the page below does not jump. */}
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <ul className="mt-1">
          {(showAll ? daily : daily.slice(0, FIRST_ROWS)).map((account) => {
            const { amount, label, detail } = spendableBalance(account);
            return (
              <li key={account.id} className="row-line last:border-b-0">
                <Link
                  to={transactionsLink({ account: account.id })}
                  state={{ from: '/overview' }}
                  className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 transition-colors hover:bg-canvas"
                >
                  <LogoBadge kind="institution" name={account.institutionName} {...accountIcon(account.type)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-medium text-ink">{account.name}</span>
                    {account.needsLogin ? (
                      <span className="block text-xs text-negative">{oldBalanceLine(account)}</span>
                    ) : (
                      <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
                        <span className="truncate">{detail ?? account.institutionName}</span>
                        {!detail && account.mask && <span className="shrink-0">••{account.mask}</span>}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-base font-semibold tabular-nums text-ink">{money(amount)}</span>
                    <span className="block text-xs text-muted-foreground">{label}</span>
                  </span>
                </Link>
                {account.needsLogin && (
                  <Link
                    to="/connections"
                    className="mb-2 ml-13 inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-4 hover:underline md:ml-12 md:min-h-8"
                  >
                    Reconnect {account.institutionName ?? 'this bank'}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!loading && daily.length > FIRST_ROWS && (
        <Button variant="ghost" size="sm" className="-ml-2 mt-1 text-primary" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${daily.length} accounts`}
        </Button>
      )}
    </section>
  );
};
