import React from 'react';
import { Link } from 'react-router-dom';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { categoryIcon } from '@/lib/category';
import { money } from '@/lib/money';
import { cn } from '@/lib/utils';

export interface ReviewRow {
  id: string;
  date: string;
  name: string;
  merchantName?: string | null;
  merchantDisplay?: string | null;
  amount: number;
  primaryCategory?: string | null;
}

interface ReviewCardProps {
  loading: boolean;
  rows: ReviewRow[];
  total: number;
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The phone keeps the queue to one line, so the month stays in the first view. */
export const ReviewLine: React.FC<{ total: number }> = ({ total }) =>
  total === 0 ? null : (
    <Link
      to="/transactions?review=1"
      className="sheet flex min-h-14 items-center justify-between gap-3 px-4 py-2 transition-colors hover:border-input"
    >
      <span className="text-base font-medium text-ink">
        {total} transaction{total === 1 ? '' : 's'} to review
      </span>
      <span className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
        Review
      </span>
    </Link>
  );

export const ReviewCard: React.FC<ReviewCardProps> = ({ loading, rows, total }) => (
  <section aria-label="To review" className="sheet order-2 p-4 md:p-6">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <h2 className="section-label">To review</h2>
        {!loading && total > 0 && (
          <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-primary-tint px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">
            {total}
          </span>
        )}
      </div>
    </div>
    {loading ? (
      <div className="mt-3 space-y-3">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-2 h-10 w-full" />
      </div>
    ) : total === 0 ? (
      <div className="mt-3 space-y-1">
        <p className="text-base font-medium text-ink">You're all caught up.</p>
        <p className="text-sm text-muted-foreground">New transactions appear here after each sync.</p>
      </div>
    ) : (
      <>
        <ul className="mt-2">
          {rows.map((t) => (
            <li key={t.id} className="row-line last:border-b-0">
              <Link
                to="/transactions?review=1"
                className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 transition-colors hover:bg-canvas focus-visible:bg-canvas"
              >
                <LogoBadge
                  kind="merchant"
                  name={t.merchantName ?? t.merchantDisplay ?? t.name}
                  {...categoryIcon(t.primaryCategory)}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-medium text-ink">
                    {t.merchantDisplay ?? t.merchantName ?? t.name}
                  </div>
                  <div className="text-xs text-muted-foreground">{shortDate(t.date)}</div>
                </div>
                <span
                  className={cn(
                    'shrink-0 whitespace-nowrap text-right text-base font-medium tabular-nums',
                    t.amount < 0 ? 'text-positive-ink' : 'text-ink'
                  )}
                >
                  {t.amount < 0 ? `+${money(-t.amount)}` : money(t.amount)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Button asChild className="mt-4 w-full">
          <Link to="/transactions?review=1">
            Review {total} transaction{total === 1 ? '' : 's'}
          </Link>
        </Button>
      </>
    )}
  </section>
);
