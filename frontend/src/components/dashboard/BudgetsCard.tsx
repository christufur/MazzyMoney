import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { IconBadge } from '@/components/shared/IconBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { categoryIcon } from '@/lib/category';
import { moneyWhole, rangeFor, wholeDiff } from '@/lib/money';
import { transactionsLink } from '@/lib/transactionsLink';
import { cn } from '@/lib/utils';
import type { Budget } from '@/services/api';

interface BudgetsCardProps {
  loading: boolean;
  budgets: Budget[];
  month: string;
  isPhone: boolean;
}

const pctOf = (b: Budget) => (b.available > 0 ? b.spent / b.available : b.spent > 0 ? Infinity : 0);

const BudgetRow: React.FC<{ b: Budget; to: string }> = ({ b, to }) => {
  const over = b.spent > b.available;
  const pct = b.available > 0 ? Math.min(100, (b.spent / b.available) * 100) : b.spent > 0 ? 100 : 0;

  return (
    <li className="row-line last:border-b-0">
      <Link
        to={to}
        className="-mx-2 block rounded-md px-2 py-3 transition-colors hover:bg-canvas focus-visible:bg-canvas"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <IconBadge {...categoryIcon(b.category)} size="sm" />
            <span className="truncate text-base font-medium text-ink">{b.category}</span>
          </div>
          <span
            className={cn(
              'shrink-0 whitespace-nowrap text-sm tabular-nums',
              over ? 'font-medium text-negative' : 'text-muted-foreground'
            )}
          >
            {moneyWhole(Math.abs(wholeDiff(b.available, b.spent)))} {over ? 'over' : 'left'}
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className={cn('h-full rounded-full', over ? 'bg-negative' : 'bg-positive')}
            style={{ width: `${pct}%` }}
          />
        </div>
      </Link>
    </li>
  );
};

export const BudgetsCard: React.FC<BudgetsCardProps> = ({ loading, budgets, month, isPhone }) => {
  const sortedBudgets = useMemo(() => [...budgets].sort((a, b) => pctOf(b) - pctOf(a)), [budgets]);
  const visibleBudgets = isPhone ? sortedBudgets.slice(0, 5) : sortedBudgets;
  const totalBudgetSpent = useMemo(() => budgets.reduce((s, b) => s + b.spent, 0), [budgets]);
  const totalBudgetAvailable = useMemo(() => budgets.reduce((s, b) => s + b.available, 0), [budgets]);
  const totalBudgetOver = totalBudgetSpent > totalBudgetAvailable;
  const totalBudgetPct =
    totalBudgetAvailable > 0
      ? Math.min(100, (totalBudgetSpent / totalBudgetAvailable) * 100)
      : totalBudgetSpent > 0
        ? 100
        : 0;
  const { dateFrom: from, dateTo: to } = rangeFor(month);

  return (
    <section aria-label="Budgets" className="sheet order-3 p-4 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="section-label">Budgets</h2>
        <Link
          to="/budgets"
          className="-mr-2 inline-flex min-h-10 items-center px-2 text-sm font-medium text-primary underline-offset-4 hover:underline md:min-h-8"
        >
          See all
        </Link>
      </div>
      {loading ? (
        <div className="mt-3 space-y-3">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-2.5 w-full rounded-full" />
          <div className="space-y-3 pt-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      ) : budgets.length === 0 ? (
        <p className="mt-3 text-base text-muted-foreground">
          No budgets yet.{' '}
          <Link to="/budgets" className="font-medium text-primary underline-offset-4 hover:underline">
            Set up budgets
          </Link>{' '}
          to track your monthly spending here.
        </p>
      ) : (
        <>
          <div className="mt-3">
            <p className="text-sm tabular-nums text-muted-foreground">
              <span className="font-semibold text-ink">{moneyWhole(totalBudgetSpent)}</span> of{' '}
              {moneyWhole(totalBudgetAvailable)} spent
            </p>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className={cn(
                  'h-full rounded-full',
                  totalBudgetOver ? 'bg-negative' : 'bg-positive'
                )}
                style={{ width: `${totalBudgetPct}%` }}
              />
            </div>
          </div>
          <ul className="mt-3">
            {visibleBudgets.map((b) => (
              <BudgetRow
                key={b.id}
                b={b}
                to={transactionsLink({ category: b.category, from, to })}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
