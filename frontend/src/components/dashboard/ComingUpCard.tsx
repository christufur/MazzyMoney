import React from 'react';
import { Link } from 'react-router-dom';
import { Repeat } from 'lucide-react';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { money } from '@/lib/money';
import type { RecurringSeries } from '@/services/api';

interface ComingUpCardProps {
  loading: boolean;
  upcoming: RecurringSeries[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const formatUpcomingDate = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const nextUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const days = Math.round((nextUtc - todayUtc) / MS_PER_DAY);

  if (days < 0) return `${dateLabel} · overdue`;
  if (days === 0) return `${dateLabel} · today`;
  if (days === 1) return `${dateLabel} · tomorrow`;
  return `${dateLabel} · in ${days} days`;
};

export const ComingUpCard: React.FC<ComingUpCardProps> = ({ loading, upcoming }) => (
  <section aria-label="Coming up" className="sheet order-4 p-4 md:p-6">
    <div className="flex items-center justify-between gap-3">
      <h2 className="section-label">Coming up</h2>
      <Link
        to="/recurring"
        className="-mr-2 inline-flex min-h-10 items-center px-2 text-sm font-medium text-primary underline-offset-4 hover:underline md:min-h-8"
      >
        See all
      </Link>
    </div>
    {loading ? (
      <div className="mt-3 space-y-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    ) : upcoming.length === 0 ? (
      <p className="mt-3 text-base text-muted-foreground">
        No repeating bills due in the next 30 days.
      </p>
    ) : (
      <ul className="mt-2">
        {upcoming.map((s) => (
          <li key={s.id} className="row-line last:border-b-0">
            <Link
              to="/recurring"
              className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 transition-colors hover:bg-canvas focus-visible:bg-canvas"
            >
              <LogoBadge kind="merchant" name={s.displayName} icon={Repeat} hue="slate" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-medium text-ink">{s.displayName}</div>
                <div className="text-xs text-muted-foreground">{formatUpcomingDate(s.nextDate)}</div>
              </div>
              <span className="shrink-0 whitespace-nowrap text-right text-base font-medium tabular-nums text-ink">
                {money(s.averageAmount)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    )}
  </section>
);
