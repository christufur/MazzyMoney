import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MoreHorizontal, RefreshCw, Repeat } from 'lucide-react';
import { Link } from 'react-router-dom';
import SidebarLayout from '../components/layout/SidebarLayout';
import { recurringAPI } from '../services/api';
import type { RecurringResponse, RecurringSeries, RecurringStatus } from '../services/api';
import billsArt from '@/assets/illustrations/bills.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Hint } from '@/components/shared/Hint';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { usePhoneLayout } from '@/components/transactions/usePhoneLayout';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { money, moneyWhole } from '@/lib/money';

/** The labels the detector's intervals map to on the page. */
const FREQUENCY_LABELS: Record<number, string> = {
  7: 'Weekly',
  14: 'Every 2 weeks',
  30: 'Monthly',
  91: 'Quarterly',
  365: 'Yearly',
};

const frequencyLabel = (intervalDays: number) =>
  FREQUENCY_LABELS[intervalDays] ?? `Every ${intervalDays} days`;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Dates are UTC midnight in the API, so read them in UTC to avoid a day's drift. */
const shortDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
};

/** Today's UTC midnight, the line an expected charge crosses once its day has passed. */
const startOfToday = () => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
};

/** The charge was due and never arrived: the row states that instead of a date. */
const overdueLabel = (row: RecurringSeries) => `Expected ${shortDate(row.nextDate)}, not seen yet`;

/** Relative timing for an upcoming bill ("today", "tomorrow", "in 5 days"). */
const relativeTiming = (row: RecurringSeries, today: number) => {
  const date = new Date(row.nextDate);
  if (Number.isNaN(date.getTime())) return '';
  const nextUtcDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const days = Math.round((nextUtcDay - today) / MS_PER_DAY);
  if (days <= 0) return 'today';
  return days === 1 ? 'tomorrow' : `in ${days} days`;
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A price change stays on the page for this long, then the row reads like any other. */
const PRICE_CHANGE_DAYS = 120;

interface PriceChangeNote {
  up: boolean;
  /** The old price, already formatted. */
  from: string;
  /** The day the new price started, already formatted. */
  since: string;
}

/** "Up from $11.99 since Oct 8" or Down, in positive. Null when there is nothing to say. */
const priceChangeNote = (row: RecurringSeries, today: number): PriceChangeNote | null => {
  const { previousAmount, amountChangedAt, averageAmount } = row;
  if (previousAmount == null || !amountChangedAt) return null;

  const changedOn = new Date(amountChangedAt);
  if (Number.isNaN(changedOn.getTime())) return null;
  // An old change is history, not news: the page shows the current price alone.
  if (today - changedOn.getTime() > PRICE_CHANGE_DAYS * MS_PER_DAY) return null;

  return {
    up: averageAmount > previousAmount,
    from: money(previousAmount),
    since: shortDate(amountChangedAt),
  };
};

// Fixed last column: the header's empty cell must be as wide as the rows' Ignore button.
const ROW_GRID =
  'md:grid-cols-[minmax(0,1fr)_4.75rem_6rem_5.5rem_3.5rem] lg:grid-cols-[minmax(0,1fr)_8rem_8rem_10rem_5rem]';

interface SeriesRowProps {
  row: RecurringSeries;
  ignored: boolean;
  overdue: boolean;
  busy: boolean;
  phone: boolean;
  onToggle: (row: RecurringSeries) => void;
  /** Today's UTC midnight, the line an old price change falls behind. */
  today: number;
}

const SeriesRow: React.FC<SeriesRowProps> = ({
  row,
  ignored,
  overdue,
  busy,
  phone,
  onToggle,
  today,
}) => {
  const dateText = shortDate(row.nextDate);
  const timing = relativeTiming(row, today);
  const cadence = frequencyLabel(row.intervalDays);
  const priceChange = priceChangeNote(row, today);
  const differsFromMonthly = Math.abs(row.monthlyEquivalent - row.averageAmount) >= 0.01;

  if (phone) {
    const meta = ignored
      ? `${dateText} · ${cadence.toLowerCase()}`
      : overdue
        ? `${cadence.toLowerCase()} · ${overdueLabel(row)}`
        : `${dateText} · ${cadence.toLowerCase()}${timing ? ` · ${timing}` : ''}`;

    return (
      <li
        data-testid={`recurring-row-${row.id}`}
        className={cn(
          'row-line flex min-h-[60px] items-center gap-2.5 py-3 last:border-b-0',
          ignored && 'text-muted-foreground'
        )}
      >
        <LogoBadge kind="merchant" name={row.displayName} icon={Repeat} hue="slate" />
        <div className="min-w-0 flex-1">
          <span
            className={cn(
              'line-clamp-2 text-base font-medium',
              ignored ? 'text-muted-foreground' : 'text-ink'
            )}
          >
            {row.displayName}
          </span>
          {priceChange && (
            <span data-testid={`price-change-${row.id}`} className="mt-0.5 block text-xs text-muted-foreground">
              <span className={cn(!ignored && (priceChange.up ? 'text-ink' : 'text-positive-ink'))}>
                {priceChange.up ? 'Up' : 'Down'}
              </span>{' '}
              from <span className="tabular-nums">{priceChange.from}</span> since {priceChange.since}
            </span>
          )}
          <span className="mt-0.5 block text-xs text-muted-foreground">{meta}</span>
        </div>
        <div className="flex shrink-0 items-center">
          <div className="text-right">
            <span
              className={cn(
                'block whitespace-nowrap text-base font-medium tabular-nums',
                ignored ? 'text-muted-foreground' : 'text-ink'
              )}
            >
              {money(row.averageAmount)}
            </span>
            {differsFromMonthly && (
              <span className="block whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                ≈ {money(row.monthlyEquivalent)}/mo
              </span>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={`More actions for ${row.displayName}`}
                className="-mr-3 text-muted-foreground"
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onToggle(row)} disabled={busy}>
                {busy ? 'Saving…' : ignored ? 'Restore' : 'Ignore'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  }

  return (
    <li
      data-testid={`recurring-row-${row.id}`}
      className={cn(
        'row-line grid items-center gap-x-2.5 py-3 last:border-b-0 lg:gap-x-4',
        ROW_GRID,
        ignored && 'text-muted-foreground'
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <LogoBadge kind="merchant" name={row.displayName} icon={Repeat} hue="slate" />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block truncate text-base font-medium',
              ignored ? 'text-muted-foreground' : 'text-ink'
            )}
          >
            {row.displayName}
          </span>
          {priceChange && (
            <span data-testid={`price-change-${row.id}`} className="mt-0.5 block text-xs text-muted-foreground">
              <span className={cn(!ignored && (priceChange.up ? 'text-ink' : 'text-positive-ink'))}>
                {priceChange.up ? 'Up' : 'Down'}
              </span>{' '}
              from <span className="tabular-nums">{priceChange.from}</span> since {priceChange.since}
            </span>
          )}
        </span>
      </span>
      <span className="text-sm text-muted-foreground">{cadence}</span>
      <span
        className={cn(
          'whitespace-nowrap text-right text-sm font-medium tabular-nums',
          ignored ? 'text-muted-foreground' : 'text-ink'
        )}
      >
        {money(row.averageAmount)}
        {differsFromMonthly && (
          <span className="block text-xs font-normal text-muted-foreground">
            ≈ {money(row.monthlyEquivalent)}/mo
          </span>
        )}
      </span>
      <span className="text-right text-sm">
        {ignored ? (
          <span className="text-muted-foreground">{dateText}</span>
        ) : overdue ? (
          <span className="text-muted-foreground">{overdueLabel(row)}</span>
        ) : (
          <>
            <span className="block text-ink">{dateText}</span>
            {timing && <span className="block text-xs text-muted-foreground">{timing}</span>}
          </>
        )}
      </span>
      <span className="justify-self-end">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onToggle(row)}
          disabled={busy}
          className={cn('-mr-2 shrink-0 text-ink', !ignored && 'text-muted-foreground')}
        >
          {busy ? 'Saving…' : ignored ? 'Restore' : 'Ignore'}
        </Button>
      </span>
    </li>
  );
};

const RecurringPage: React.FC = () => {
  const phone = usePhoneLayout();
  const [data, setData] = useState<RecurringResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setData(await recurringAPI.getAll());
    } catch (err: any) {
      console.error('Error loading recurring charges:', err);
      setError(err.response?.data?.error || 'Could not load repeating charges. Try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      setError(null);
      setData(await recurringAPI.refresh());
    } catch (err: any) {
      console.error('Error refreshing recurring charges:', err);
      setError(err.response?.data?.error || 'Could not look for repeating charges again. Try again.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggle = async (row: RecurringSeries) => {
    const nextStatus: RecurringStatus = row.status === 'ACTIVE' ? 'IGNORED' : 'ACTIVE';

    try {
      setSavingId(row.id);
      setError(null);
      const response = await recurringAPI.setStatus(row.id, nextStatus);

      // Update in place so the totals and sorted list stay in step with the rows.
      setData((current) => {
        if (!current) return current;
        const series = current.series.map((item) =>
          item.id === response.series.id ? response.series : item
        );
        const active = series.filter((item) => item.status === 'ACTIVE');
        return {
          ...current,
          series,
          monthlyTotal: Math.round(
            active.reduce((sum, item) => sum + item.monthlyEquivalent, 0) * 100
          ),
        };
      });
    } catch (err: any) {
      console.error('Error updating recurring charge:', err);
      setError(err.response?.data?.error || 'Could not update this charge. Try again.');
    } finally {
      setSavingId(null);
    }
  };

  const today = useMemo(startOfToday, []);

  const { activeSeries, ignoredSeries, overdueIds, dueNext30 } = useMemo(() => {
    const rows = data?.series ?? [];
    // Sorted by next date ascending: overdue bills have past dates and stay at the top.
    const active = rows
      .filter((row) => row.status === 'ACTIVE')
      .slice()
      .sort((a, b) => new Date(a.nextDate).getTime() - new Date(b.nextDate).getTime());
    const cutoff = Date.now() + 30 * MS_PER_DAY;
    const overdue = new Set(
      active.filter((row) => new Date(row.nextDate).getTime() < today).map((row) => row.id)
    );
    const upcoming = active.filter((row) => new Date(row.nextDate).getTime() <= cutoff);

    return {
      activeSeries: active,
      ignoredSeries: rows.filter((row) => row.status === 'IGNORED'),
      overdueIds: overdue,
      dueNext30: upcoming.reduce((sum, row) => sum + row.averageAmount, 0),
    };
  }, [data?.series, today]);

  const monthlyTotal = (data?.monthlyTotal ?? 0) / 100;
  const notSeenCount = overdueIds.size;
  const hasSeries = (data?.series.length ?? 0) > 0;

  const refreshButton = (
    <Hint label="Refresh recurring bills">
      <Button
        variant="outline"
        size="sm"
        onClick={handleRefresh}
        disabled={refreshing}
        aria-label="Refresh recurring bills"
        className="size-11 p-0 md:h-9 md:w-auto md:px-3"
      >
        <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} aria-hidden />
        <span className="sr-only md:not-sr-only">Refresh</span>
      </Button>
    </Hint>
  );

  return (
    <SidebarLayout title="Recurring" actions={refreshButton}>
      {error && (
        <ErrorBanner className="mb-4 md:mb-6" message={error} onAction={load} />
      )}

      {!loading && data && !hasSeries ? (
        <EmptyState
          className="sheet"
          image={billsArt}
          title="No repeating bills yet"
          description="A bill or subscription shows up here after about three charges from the same place."
        >
          <Button asChild>
            <Link to="/transactions">See transactions</Link>
          </Button>
        </EmptyState>
      ) : (loading || data) && (
        <div className="space-y-4 md:space-y-6">
          <section aria-label="Recurring charges" className="sheet p-4 md:p-6">
            {loading && !data ? (
              <div className="grid grid-cols-2 gap-4">
                {[0, 1].map((key) => (
                  <div key={key} className="space-y-2">
                    <Skeleton className="h-8 w-28" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 md:max-w-xl">
                  <p>
                    <span className="block text-ink">
                      <span className="text-figure font-semibold tabular-nums">{moneyWhole(monthlyTotal)}</span>{' '}
                      <span className="whitespace-nowrap text-sm">a month</span>
                    </span>{' '}
                    <span className="block text-sm text-muted-foreground">
                      {count(activeSeries.length, 'active bill')}
                      {ignoredSeries.length > 0 && ` · ${ignoredSeries.length} ignored`}
                    </span>
                  </p>
                  <p>
                    <span className="block text-ink">
                      <span className="text-figure font-semibold tabular-nums">{moneyWhole(dueNext30)}</span>{' '}
                      <span className="text-sm">due</span>
                    </span>{' '}
                    <span className="block text-sm text-muted-foreground">in the next 30 days</span>
                  </p>
                </div>
                {notSeenCount > 0 && (
                  <p className="mt-3 border-t border-rule pt-3 text-sm text-muted-foreground">
                    {count(notSeenCount, 'charge')} {notSeenCount === 1 ? 'is' : 'are'} not seen yet this cycle.
                  </p>
                )}
              </>
            )}
          </section>

          <section aria-label="Recurring bills" className="sheet p-4 md:p-6">
            <h2 className="section-label">Recurring bills</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Found from your transactions. Ignore one to keep it out of the monthly total.
            </p>

            {loading ? (
              <div className="mt-4 space-y-3">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-full md:size-9" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3.5 w-28" />
                    </div>
                    <Skeleton className="h-4 w-16" />
                  </div>
                ))}
              </div>
            ) : activeSeries.length === 0 ? (
              <p className="mt-3 text-base text-muted-foreground">
                All detected charges are ignored. Restore one below to include it again.
              </p>
            ) : (
              <>
                {!phone && (
                  <div
                    aria-hidden
                    className={cn(
                      'col-label mt-4 hidden border-b border-rule pb-2 md:grid md:gap-x-2.5 lg:gap-x-4',
                      ROW_GRID
                    )}
                  >
                    <span>Bill</span>
                    <span>Repeats</span>
                    <span className="text-right">Amount</span>
                    <span className="text-right">Next</span>
                    <span />
                  </div>
                )}
                <ul className="mt-1 md:mt-0">
                  {activeSeries.map((row) => (
                    <SeriesRow
                      key={row.id}
                      row={row}
                      ignored={false}
                      overdue={overdueIds.has(row.id)}
                      busy={savingId === row.id}
                      phone={phone}
                      onToggle={handleToggle}
                      today={today}
                    />
                  ))}
                </ul>
              </>
            )}
          </section>

          {!loading && ignoredSeries.length > 0 && (
            <section
              aria-label={`Ignored (${ignoredSeries.length})`}
              className="sheet p-4 md:p-6"
            >
              <h2 className="section-label">Ignored ({ignoredSeries.length})</h2>
              <p className="mt-1 text-sm text-muted-foreground">Left out of the monthly total.</p>
              <ul className="mt-2">
                {ignoredSeries.map((row) => (
                  <SeriesRow
                    key={row.id}
                    row={row}
                    ignored
                    overdue={false}
                    busy={savingId === row.id}
                    phone={phone}
                    onToggle={handleToggle}
                    today={today}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </SidebarLayout>
  );
};

export default RecurringPage;
