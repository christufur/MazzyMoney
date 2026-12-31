import React from 'react';
import { LogoBadge } from '@/components/shared/LogoBadge';
import type { AccountOption } from '@/components/transactions/TransactionFilters';
import { oldBalanceLine, spendableBalance, updatedLine } from '@/lib/balance';
import { accountIcon } from '@/lib/category';
import { money } from '@/lib/money';
import { useSyncing } from '@/lib/freshData';

/** One account's balance above its charges. The page title carries its name. */
export const AccountHeader: React.FC<{ account: AccountOption; children?: React.ReactNode }> = ({ account, children }) => {
  const syncing = useSyncing();
  const { amount, label, detail } = spendableBalance(account);
  const bank = [account.institutionName, account.mask && `••${account.mask}`].filter(Boolean).join(' ');

  return (
    <section aria-label={`${account.name} balance`} className="sheet flex flex-wrap items-center gap-3 p-4 md:px-6">
      <LogoBadge kind="institution" name={account.institutionName} {...accountIcon(account.type)} />
      <div className="min-w-0 flex-1">
        <p className="text-figure font-semibold tabular-nums text-ink">
          {money(amount)} <span className="text-sm font-normal text-muted-foreground">{label}</span>
        </p>
        {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
        <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span>{bank || 'Added by hand'}</span>
          {account.needsLogin ? (
            <span className="text-negative">{oldBalanceLine(account)}</span>
          ) : (
            <span>{syncing ? 'Updating…' : updatedLine([account])}</span>
          )}
        </p>
      </div>
      {children && <div className="w-full border-t border-rule pt-3 lg:w-auto lg:border-0 lg:pt-0">{children}</div>}
    </section>
  );
};
