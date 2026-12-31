import React, { lazy, Suspense } from 'react';
import { Figure } from '@/components/shared/Figure';
import { Skeleton } from '@/components/ui/skeleton';
import { moneyWhole, wholeDiff } from '@/lib/money';
import type { SpendingTrendPoint } from '@/lib/spendingTrend';

const SpendingTrendChart = lazy(() => import('../charts/SpendingTrendChart'));

interface SpendingCardProps {
  loading: boolean;
  isCurrent: boolean;
  monthLabel: string;
  prevMonthLabel: string;
  income: number;
  expenses: number;
  comparison: string | null;
  trendPoints: SpendingTrendPoint[] | null;
  reflection: string;
}

export const SpendingCard: React.FC<SpendingCardProps> = ({
  loading,
  isCurrent,
  monthLabel,
  prevMonthLabel,
  income,
  expenses,
  comparison,
  trendPoints,
  reflection,
}) => {
  const saved = wholeDiff(income, expenses);

  return (
    <section aria-label="Spending" className="sheet order-1 p-4 md:p-6">
      <h2 className="section-label">Spending</h2>
      {loading ? (
        <div className="mt-3 space-y-4">
          <Skeleton className="h-10 w-52" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-[200px] w-full md:h-[240px]" />
          <div className="grid grid-cols-2 gap-4 border-t border-rule pt-4">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="text-hero font-semibold tracking-tight tabular-nums text-ink">
              {moneyWhole(expenses)}
            </span>
            <span className="text-base text-muted-foreground">
              {isCurrent ? 'spent this month' : `spent in ${monthLabel}`}
            </span>
          </div>

          {comparison && (
            <p className="mt-1 text-sm text-muted-foreground">{comparison}</p>
          )}

          {trendPoints && (
            <div className="mt-4">
              <Suspense fallback={<Skeleton className="h-[200px] w-full md:h-[240px]" />}>
                <SpendingTrendChart
                  data={trendPoints}
                  currentLabel={isCurrent ? 'This month' : monthLabel}
                  previousLabel={isCurrent ? 'Last month' : prevMonthLabel}
                />
              </Suspense>
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-4 border-t border-rule pt-4">
            <Figure label="Income" value={moneyWhole(income)} />
            <Figure
              label={saved >= 0 ? (isCurrent ? 'Saved so far' : 'Saved') : (isCurrent ? 'Net so far' : 'Net')}
              value={saved >= 0 ? moneyWhole(saved) : `−${moneyWhole(-saved)}`}
              tone={saved > 0 ? 'positive' : undefined}
            />
          </div>

          <p className="mt-4 border-t border-rule pt-4 text-base leading-relaxed text-ink">
            {reflection}
          </p>
        </>
      )}
    </section>
  );
};
