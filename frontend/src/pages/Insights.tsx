import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import SidebarLayout from '../components/layout/SidebarLayout';
import CustomSankeyFlow from '../components/charts/sankey';
import { analyticsAPI, transactionAPI } from '../services/api';
import { RangePicker } from '@/components/shared/RangePicker';
import reportsArt from '@/assets/illustrations/reports.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Figure } from '@/components/shared/Figure';
import { IconBadge } from '@/components/shared/IconBadge';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { usePhoneLayout } from '@/components/transactions/usePhoneLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { categoryIcon } from '@/lib/category';
import { transactionsLink } from '@/lib/transactionsLink';
import { cn } from '@/lib/utils';
import { isoDay, money, moneyWhole, wholeDiff } from '@/lib/money';

interface Summary {
  income: number;
  expenses: number;
}

interface CategoryRow {
  category: string;
  amount: number;
  transactionCount?: number;
}

interface TrendRow {
  month: string;
  income: number;
  expenses: number;
}

interface Insight {
  category: string;
  change: number;
  /** `null` when last month had no spending in the category, so there is no baseline. */
  percentChange: number | null;
}

interface Merchant {
  name: string;
  totalSpent: number;
  transactionCount: number;
  categories?: string[];
}

/* ---------- period ---------- */

type PeriodId = '1m' | '3m' | '6m' | '1y';

const DEFAULT_PERIOD: PeriodId = '3m';

const PERIODS: { id: PeriodId; label: string; months: number }[] = [
  { id: '1m', label: '1M', months: 1 },
  { id: '3m', label: '3M', months: 3 },
  { id: '6m', label: '6M', months: 6 },
  { id: '1y', label: '1Y', months: 12 },
];

const parsePeriod = (value: string | null): PeriodId =>
  PERIODS.find((item) => item.id === value)?.id ?? DEFAULT_PERIOD;

/** The first day of the month `monthsBack` months ago. Periods are calendar months. */
const monthStart = (monthsBack: number) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
};

const rangeFor = (months: number) => ({
  dateFrom: isoDay(monthStart(months - 1)),
  dateTo: isoDay(new Date()),
});

const monthLabel = (date: Date) => date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
const shortMonth = (date: Date) => date.toLocaleDateString('en-US', { month: 'short' });

const rangeLabel = (months: number) => {
  if (months === 1) return `${monthStart(0).toLocaleDateString('en-US', { month: 'long' })} so far`;
  return `${monthLabel(monthStart(months - 1))} – ${monthLabel(new Date())}`;
};

/** Every calendar month in the period, oldest first, in the label the trends API returns. */
const monthsInRange = (months: number) =>
  Array.from({ length: months }, (_, index) => {
    const date = monthStart(months - 1 - index);
    return { label: monthLabel(date), short: shortMonth(date) };
  });

/* ---------- figures ---------- */

/** A finite number or zero: a missing or broken aggregate must never print a non-number. */
const safe = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** The share of spending, with a floor that still tells the truth for tiny rows. */
const shareLabel = (value: number | null) => {
  if (value === null || !Number.isFinite(value) || value <= 0) return '—';
  if (value < 1) return '<1%';
  return `${Math.round(value)}%`;
};

/** `$1.5k` for axis ticks; exact money stays in tooltips and rows. */
const compact = (value: number) => {
  const amount = safe(value);
  if (Math.abs(amount) >= 1000) {
    const thousands = amount / 1000;
    return `$${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return `$${Math.round(amount)}`;
};

/** A rounded ceiling for the bar chart, so every month is measured on one scale. */
const scaleTop = (max: number) => {
  if (!Number.isFinite(max) || max <= 0) return 100;
  const step = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / step) * step;
};

const ReportCard: React.FC<{
  title: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}> = ({ title, hint, className, children }) => (
  <section aria-label={title} className={cn('sheet p-4 md:p-6', className)}>
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="section-label">{title}</h2>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
    {children}
  </section>
);

const CategorySpendingRow: React.FC<{
  name: string;
  amount: number;
  share: number | null;
  to?: string;
}> = ({ name, amount, share, to }) => {
  const content = (
    <>
      <span data-role="category-name" className="flex min-w-0 flex-1 items-center gap-2.5">
        <IconBadge {...categoryIcon(name)} size="sm" />
        <span className="truncate font-medium text-ink">{name}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap text-right font-medium tabular-nums text-ink">
        {money(amount)}
      </span>
      <span className="w-10 shrink-0 whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground">
        {shareLabel(share)}
      </span>
      {to ? (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      ) : (
        <span className="size-4 shrink-0" aria-hidden />
      )}
      <span
        data-bar="spending"
        className="mt-2 h-1.5 w-full basis-full rounded-full bg-muted"
        aria-hidden
      >
        <span
          data-bar-fill="spending"
          className="block h-1.5 rounded-full bg-ink"
          style={{ width: `${Math.min(100, share ?? 0)}%` }}
        />
      </span>
    </>
  );

  return (
    <li className="row-line last:border-b-0">
      {to ? (
        <Link
          to={to}
          className="-mx-2 flex flex-wrap items-center gap-x-3 rounded-md px-2 py-3 text-base transition-colors hover:bg-muted focus-visible:bg-muted"
        >
          {content}
        </Link>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 py-3 text-base">{content}</div>
      )}
    </li>
  );
};

/**
 * "Groceries is up $82 (24%) on last month."
 * With no spending in the same days last month there is no baseline, so the sentence says
 * the category is new instead of inventing "up 100%".
 */
const changeSentence = (insight: Insight) => {
  const change = safe(insight.change);
  const amount = moneyWhole(Math.abs(change));
  if (insight.percentChange === null || !Number.isFinite(insight.percentChange)) {
    return `${insight.category} is new this month (${amount}).`;
  }
  return `${insight.category} is ${change > 0 ? 'up' : 'down'} ${amount} (${Math.abs(
    Math.round(insight.percentChange)
  )}%) on last month.`;
};

const MerchantRow: React.FC<{ merchant: Merchant; from: string; to: string }> = ({
  merchant,
  from,
  to,
}) => {
  const count = safe(merchant.transactionCount);
  return (
    <li className="row-line last:border-b-0">
      <Link
        to={transactionsLink({ search: merchant.name, from, to })}
        className="-mx-2 flex min-h-[56px] items-center gap-3 rounded-md px-2 py-3 text-base transition-colors hover:bg-muted focus-visible:bg-muted"
      >
        <LogoBadge
          kind="merchant"
          name={merchant.name}
          {...categoryIcon(merchant.categories?.[0])}
        />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-medium text-ink">{merchant.name}</span>
          <span className="block text-xs text-muted-foreground">
            {count} {count === 1 ? 'payment' : 'payments'}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="whitespace-nowrap text-right font-medium tabular-nums text-ink">
            {money(safe(merchant.totalSpent))}
          </span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </span>
      </Link>
    </li>
  );
};

const InsightsPage: React.FC = () => {
  const phone = usePhoneLayout();
  const [searchParams, setSearchParams] = useSearchParams();
  const period = parsePeriod(searchParams.get('range'));
  const setPeriod = useCallback(
    (next: PeriodId) => {
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === DEFAULT_PERIOD) updated.delete('range');
          else updated.set('range', next);
          return updated;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );
  const [showAllMerchants, setShowAllMerchants] = useState(false);
  const months = PERIODS.find((item) => item.id === period)?.months ?? 3;
  const periodRange = useMemo(() => rangeFor(months), [months]);
  const thisMonthRange = useMemo(() => rangeFor(1), []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary>({ income: 0, expenses: 0 });
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [trends, setTrends] = useState<TrendRow[]>([]);
  const [insights, setInsights] = useState<Insight[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { dateFrom, dateTo } = periodRange;

    try {
      const [list, byCategory] = await Promise.all([
        transactionAPI.getTransactions({ dateFrom, dateTo, limit: 1 }),
        transactionAPI.getSpendingByCategory({ dateFrom, dateTo }),
      ]);

      setSummary({
        income: safe(list?.summary?.income),
        expenses: safe(list?.summary?.expenses),
      });
      setCategories(Array.isArray(byCategory) ? byCategory : []);

      // The panels below the figures are context: one failing panel leaves the rest of the page.
      const [trendRows, insightRows, merchantRows] = await Promise.all([
        transactionAPI.getMonthlyTrends(months).catch(() => []),
        analyticsAPI.getInsights().catch(() => ({ insights: [] })),
        analyticsAPI.getMerchants(10, { dateFrom, dateTo }).catch(() => ({ merchants: [] })),
      ]);

      setTrends(Array.isArray(trendRows) ? trendRows : []);
      setInsights(Array.isArray(insightRows?.insights) ? insightRows.insights : []);
      setMerchants(Array.isArray(merchantRows?.merchants) ? merchantRows.merchants : []);
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          'Could not load the report. Check that the server is running, then try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [months, periodRange]);

  useEffect(() => {
    setShowAllMerchants(false);
    load();
  }, [load]);

  const net = summary.income - summary.expenses;
  const saved = Math.max(0, net);
  const nothingRecorded = summary.income === 0 && summary.expenses === 0;
  const periodLabel = rangeLabel(months);

  const savingsLine = (() => {
    if (summary.income <= 0) return null;
    const rate = (net / summary.income) * 100;
    if (!Number.isFinite(rate)) return null;
    return rate >= 0
      ? `You kept ${Math.round(rate)}% of your income.`
      : `Spending was ${Math.round(Math.abs(rate))}% more than income.`;
  })();

  /**
   * Ranked spending breakdown: top eight categories, everything else in "Other",
   * plus whatever the totals counted but no category holds. Shares are of spending.
   */
  const categoryBreakdown = useMemo(() => {
    const ranked = categories
      .filter((row) => safe(row.amount) > 0)
      .map((row) => ({
        name: row.category || 'Other',
        amount: safe(row.amount),
        linkable: Boolean(row.category),
      }))
      .sort((a, b) => b.amount - a.amount);

    const rows = ranked.slice(0, 8).map((row) => ({ ...row }));
    const tail = ranked.slice(8).reduce((sum, row) => sum + row.amount, 0);
    const other = rows.find((row) => row.name === 'Other');
    if (other) {
      other.amount += tail;
      // Rolled-up categories share the Other row, so filtering by category=Other would be wrong.
      if (tail > 0) other.linkable = false;
    } else if (tail > 0) {
      rows.push({ name: 'Other', amount: tail, linkable: false });
    }

    const categorized = ranked.reduce((sum, row) => sum + row.amount, 0);
    const uncategorized = Math.round((summary.expenses - categorized) * 100) / 100;
    if (uncategorized > 0.01) {
      rows.push({ name: 'Not categorized', amount: uncategorized, linkable: false });
    }

    const total = summary.expenses > 0 ? summary.expenses : rows.reduce((sum, row) => sum + row.amount, 0);
    // A period with no spending has no shares: the row shows a dash rather than a division.
    return rows.map((row) => ({
      ...row,
      share: total > 0 ? (row.amount / total) * 100 : null,
    }));
  }, [categories, summary.expenses]);

  const chartData = useMemo(
    () =>
      monthsInRange(months).map((month) => {
        const row = trends.find((item) => item.month === month.label);
        return {
          month: month.short,
          income: Math.max(0, safe(row?.income)),
          spending: Math.max(0, safe(row?.expenses)),
        };
      }),
    [trends, months]
  );

  const chartTop = useMemo(
    () => scaleTop(chartData.reduce((max, row) => Math.max(max, row.income, row.spending), 0)),
    [chartData]
  );

  const changes = useMemo(
    () =>
      insights
        .filter((insight) => Number.isFinite(insight.change) && Math.abs(insight.change) >= 0.01)
        .slice()
        .sort((a, b) => Math.abs(b.change) - Math.abs(a.change)),
    [insights]
  );

  const flows = useMemo(
    () => categoryBreakdown.map((row) => ({ category: row.name, amount: row.amount })),
    [categoryBreakdown]
  );

  const topMerchants = useMemo(() => merchants.slice(0, 10), [merchants]);
  const phoneMerchants = showAllMerchants ? topMerchants : topMerchants.slice(0, 5);
  const leftMerchants = topMerchants.slice(0, 5);
  const rightMerchants = topMerchants.slice(5, 10);

  return (
    <SidebarLayout title="Reports">
      <div className="mb-4 flex flex-col gap-3 md:mb-6 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-muted-foreground">{periodLabel}</p>
        <RangePicker label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </div>

      {error && (
        <ErrorBanner className="mb-4 md:mb-6" message={error} onAction={load} />
      )}

      {!error && !loading && nothingRecorded && (
        <EmptyState
          className="sheet"
          image={reportsArt}
          title="Nothing to report yet"
          description="No transactions in this period. Pick a longer one, or connect a bank."
        >
          <Button asChild>
            <Link to="/connections">Connect a bank</Link>
          </Button>
        </EmptyState>
      )}

      {!error && (loading || !nothingRecorded) && (
        <div className="space-y-4 md:space-y-6">
          <section aria-label="Totals" className="sheet p-4 md:p-6">
            {loading ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3 md:gap-6">
                  <div className="space-y-2">
                    <Skeleton className="h-3.5 w-14" />
                    <Skeleton className="h-7 w-24" />
                  </div>
                  <div className="space-y-2">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-7 w-24" />
                  </div>
                  <div className="space-y-2">
                    <Skeleton className="h-3.5 w-10" />
                    <Skeleton className="h-7 w-20" />
                  </div>
                </div>
                <Skeleton className="h-4 w-56" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3 md:gap-6" data-testid="figures">
                  <Figure label="Income" value={moneyWhole(summary.income)} />
                  <Figure label="Spending" value={moneyWhole(summary.expenses)} />
                  <Figure
                    label="Net"
                    value={`${net < 0 ? '−' : ''}${moneyWhole(Math.abs(wholeDiff(summary.income, summary.expenses)))}`}
                    tone={net > 0 ? 'positive' : undefined}
                  />
                </div>
                {savingsLine && (
                  <p className="mt-3 border-t border-rule pt-3 text-sm text-muted-foreground md:mt-4 md:pt-4">
                    {savingsLine}
                  </p>
                )}
              </>
            )}
          </section>

          {/* Two real columns on desktop: categories beside the month chart + changes stack.
              Phone reorders the right stack so Changes sits directly after Categories. */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
            <ReportCard title="Spending by category" hint="Share of all spending">
              {loading ? (
                <div className="space-y-4">
                  {Array.from({ length: 10 }, (_, index) => (
                    <div key={index} className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Skeleton className="size-7 rounded-full" />
                          <Skeleton className="h-4 w-28" />
                        </div>
                        <Skeleton className="h-4 w-20" />
                      </div>
                      <Skeleton className="h-1.5 w-full rounded-full" />
                    </div>
                  ))}
                </div>
              ) : categoryBreakdown.length === 0 ? (
                <p className="text-base text-muted-foreground">
                  No spending recorded in this period.
                </p>
              ) : (
                <ul data-testid="category-ledger">
                  {categoryBreakdown.map((row) => (
                    <CategorySpendingRow
                      key={row.name}
                      name={row.name}
                      amount={row.amount}
                      share={row.share}
                      to={
                        row.linkable
                          ? transactionsLink({
                              category: row.name,
                              from: periodRange.dateFrom,
                              to: periodRange.dateTo,
                            })
                          : undefined
                      }
                    />
                  ))}
                </ul>
              )}
            </ReportCard>

            <div className="flex flex-col gap-4 lg:gap-6">
              <ReportCard title="Income and spending" hint="By month" className="order-2 lg:order-1">
                {loading ? (
                  <div className="flex h-64 items-end justify-around gap-3 pt-6">
                    <Skeleton className="h-3/4 w-10" />
                    <Skeleton className="h-1/2 w-10" />
                    <Skeleton className="h-5/6 w-10" />
                    <Skeleton className="h-2/3 w-10" />
                    <Skeleton className="h-4/5 w-10" />
                  </div>
                ) : chartData.every((row) => row.income === 0 && row.spending === 0) ? (
                  <p className="text-base text-muted-foreground">No months with activity in this period.</p>
                ) : (
                  <>
                    <div className="h-64 w-full" data-testid="month-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={4}>
                          <CartesianGrid stroke="var(--border)" vertical={false} />
                          <XAxis
                            dataKey="month"
                            tickLine={false}
                            axisLine={{ stroke: 'var(--border)' }}
                            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                          />
                          <YAxis
                            domain={[0, chartTop]}
                            allowDecimals={false}
                            tickLine={false}
                            axisLine={false}
                            width={48}
                            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                            tickFormatter={(value) => compact(Number(value))}
                          />
                          <Tooltip
                            cursor={{ fill: 'var(--muted)' }}
                            formatter={(value) => money(Number(value))}
                            labelStyle={{ color: 'var(--foreground)' }}
                            contentStyle={{
                              background: 'var(--card)',
                              border: '1px solid var(--border)',
                              borderRadius: 10,
                              fontSize: 12,
                            }}
                          />
                          <Bar
                            dataKey="income"
                            name="Income"
                            fill="var(--positive)"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={24}
                            isAnimationActive={false}
                          />
                          <Bar
                            dataKey="spending"
                            name="Spending"
                            fill="var(--foreground)"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={24}
                            isAnimationActive={false}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mt-4 flex items-center gap-5 text-sm text-muted-foreground">
                      <span className="flex items-center gap-2">
                        <span className="size-2.5 rounded-sm bg-positive" aria-hidden />
                        Income
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="size-2.5 rounded-sm bg-ink" aria-hidden />
                        Spending
                      </span>
                    </div>
                  </>
                )}
              </ReportCard>

              <ReportCard
                title="Changes this month"
                hint="Against the same days last month"
                className="order-1 lg:order-2"
              >
                {loading ? (
                  <div className="space-y-3">
                    {Array.from({ length: 3 }, (_, index) => (
                      <div key={index} className="flex items-center gap-3">
                        <Skeleton className="size-7 rounded-full" />
                        <Skeleton className="h-4 flex-1" />
                      </div>
                    ))}
                  </div>
                ) : changes.length === 0 ? (
                  <p className="text-base text-muted-foreground">No category moved much from last month.</p>
                ) : (
                  <ul>
                    {changes.map((insight) => {
                      const up = insight.change > 0;
                      const DirectionIcon = up ? ArrowUp : ArrowDown;
                      return (
                        <li key={insight.category} className="row-line last:border-b-0">
                          <Link
                            to={transactionsLink({
                              category: insight.category,
                              from: thisMonthRange.dateFrom,
                              to: thisMonthRange.dateTo,
                            })}
                            className="-mx-2 flex min-h-[52px] items-center gap-3 rounded-md px-2 py-3 text-base transition-colors hover:bg-muted focus-visible:bg-muted"
                          >
                            <IconBadge {...categoryIcon(insight.category)} size="sm" />
                            <span className="min-w-0 flex-1 text-ink">
                              {changeSentence(insight)}
                            </span>
                            <DirectionIcon
                              className={cn('size-4 shrink-0', up ? 'text-ink' : 'text-positive-ink')}
                              aria-hidden
                            />
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </ReportCard>
            </div>
          </div>

          <ReportCard title="Cash flow" hint="Where income goes in this period">
            {loading ? (
              <Skeleton className="h-56 w-full" />
            ) : (
              <>
                <CustomSankeyFlow
                  income={net < 0 ? summary.expenses : summary.income}
                  savings={saved}
                  flows={flows}
                  formatCurrency={money}
                  sourceLabel={net < 0 ? 'Spending' : 'Income'}
                />
                {net < 0 && (
                  <p className="mt-3 text-base text-ink">
                    Spending was {moneyWhole(wholeDiff(summary.expenses, summary.income))} more than income in this period.
                  </p>
                )}
              </>
            )}
          </ReportCard>

          <ReportCard title="Top merchants">
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-full md:size-9" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                    <Skeleton className="h-4 w-16" />
                  </div>
                ))}
              </div>
            ) : topMerchants.length === 0 ? (
              <p className="text-base text-muted-foreground">No merchant spending recorded yet.</p>
            ) : phone ? (
              <>
                <ul>
                  {phoneMerchants.map((merchant) => (
                    <MerchantRow
                      key={merchant.name}
                      merchant={merchant}
                      from={periodRange.dateFrom}
                      to={periodRange.dateTo}
                    />
                  ))}
                </ul>
                {topMerchants.length > 5 && (
                  <Button
                    variant="ghost"
                    className="mt-2 w-full text-primary"
                    onClick={() => setShowAllMerchants((expanded) => !expanded)}
                  >
                    {showAllMerchants ? 'Show fewer' : `Show all ${topMerchants.length}`}
                  </Button>
                )}
              </>
            ) : rightMerchants.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-8">
                <ul>
                  {leftMerchants.map((merchant) => (
                    <MerchantRow
                      key={merchant.name}
                      merchant={merchant}
                      from={periodRange.dateFrom}
                      to={periodRange.dateTo}
                    />
                  ))}
                </ul>
                <ul className="border-t border-rule md:border-t-0">
                  {rightMerchants.map((merchant) => (
                    <MerchantRow
                      key={merchant.name}
                      merchant={merchant}
                      from={periodRange.dateFrom}
                      to={periodRange.dateTo}
                    />
                  ))}
                </ul>
              </div>
            ) : (
              <ul>
                {leftMerchants.map((merchant) => (
                  <MerchantRow
                    key={merchant.name}
                    merchant={merchant}
                    from={periodRange.dateFrom}
                    to={periodRange.dateTo}
                  />
                ))}
              </ul>
            )}
          </ReportCard>
        </div>
      )}
    </SidebarLayout>
  );
};

export default InsightsPage;
