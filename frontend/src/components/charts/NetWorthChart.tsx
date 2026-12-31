import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { historyChange, realHistory } from '@/lib/networth';
import { networthAPI } from '../../services/api';
import type {
  NetWorthAccount,
  NetWorthRange,
  NetWorthResponse,
} from '../../services/api';
import connectBankImage from '@/assets/illustrations/connect-bank.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { usePhoneLayout } from '@/components/transactions/usePhoneLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { RangePicker } from '@/components/shared/RangePicker';
import { accountIcon } from '@/lib/category';
import { cn } from '@/lib/utils';
import { oldBalanceLine } from '@/lib/balance';
import { onSynced } from '@/lib/freshData';
import { money } from '@/lib/money';
import { transactionsLink } from '@/lib/transactionsLink';

/**
 * Net worth over time. The server already counts credit cards and loans
 * negative, so every number here is used as-is.
 */
const RANGE_OPTIONS: Array<{ id: NetWorthRange; label: string }> = [
  { id: '1m', label: '1M' },
  { id: '3m', label: '3M' },
  { id: '6m', label: '6M' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
];

const DEFAULT_RANGE: NetWorthRange = '6m';

const MINUS = '\u2212';

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  depository: 'Bank account',
  credit: 'Credit card',
  loan: 'Loan',
  investment: 'Investment',
  retirement: 'Retirement',
  property: 'Property',
  vehicle: 'Vehicle',
  cash: 'Cash',
  other: 'Other',
};

const ACCOUNT_TYPE_PLURALS: Record<string, string> = {
  depository: 'Bank accounts',
  credit: 'Credit cards',
  loan: 'Loans',
  investment: 'Investments',
  property: 'Properties',
  vehicle: 'Vehicles',
};

const accountTypeLabel = (type: string) => {
  const key = type.trim().toLowerCase();
  if (ACCOUNT_TYPE_LABELS[key]) return ACCOUNT_TYPE_LABELS[key];
  const spaced = key.replace(/_/g, ' ');
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : 'Other';
};

const accountGroupLabel = (type: string, count: number) => {
  const key = type.trim().toLowerCase();
  if (count > 1 && ACCOUNT_TYPE_PLURALS[key]) return ACCOUNT_TYPE_PLURALS[key];
  return accountTypeLabel(type);
};

/** A change over the range: "+$1,500.50" / "−$250.25". */
const signedChange = (amount: number) => `${amount < 0 ? MINUS : '+'}${money(Math.abs(amount))}`;

/** A balance: "$25,000.00" / "−$22,000.00". */
const signedBalance = (amount: number) => `${amount < 0 ? MINUS : ''}${money(Math.abs(amount))}`;

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

const formatPercent = (percent: number) => `${percent < 0 ? MINUS : '+'}${Math.abs(percent).toFixed(1)}%`;

/** Compact axis labels: $1.2k, $1.2M. */
const formatAxisMoney = (amount: number) => {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? MINUS : '';

  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}$${abs.toFixed(0)}`;
};

const parseDay = (date: string) => new Date(`${date}T00:00:00Z`);

/** Short month labels; UTC so a date never shifts a day west of Greenwich. */
const formatShortDate = (date: string) =>
  parseDay(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

const formatLongDate = (date: string) =>
  parseDay(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

interface AccountGroup {
  type: string;
  label: string;
  subtotal: number;
  accounts: NetWorthAccount[];
}

/** Group accounts by API type, largest group subtotal first. */
const groupAccountsByType = (accounts: NetWorthAccount[]): AccountGroup[] => {
  const buckets = new Map<string, NetWorthAccount[]>();
  for (const account of accounts) {
    const key = account.type.trim().toLowerCase() || 'other';
    const list = buckets.get(key);
    if (list) list.push(account);
    else buckets.set(key, [account]);
  }

  return Array.from(buckets.entries())
    .map(([type, list]) => {
      const sorted = [...list].sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
      const subtotal = sorted.reduce(
        (sum, account) => sum + (account.isLiability ? -Math.abs(account.balance) : account.balance),
        0
      );
      return {
        type,
        label: accountGroupLabel(type, sorted.length),
        subtotal,
        accounts: sorted,
      };
    })
    .sort((a, b) => Math.abs(b.subtotal) - Math.abs(a.subtotal));
};

const errorMessage = (err: any) => {
  const serverError = err?.response?.data?.error;
  if (typeof serverError === 'string' && serverError.trim()) {
    return serverError;
  }
  return 'Could not load your net worth. Try again.';
};

interface ChartTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ payload?: { netWorth?: number; assets?: number; liabilities?: number } }>;
}

/** A small paper stub: the day, then the three figures behind it. */
const ChartTooltip: React.FC<ChartTooltipProps> = ({ active, label, payload }) => {
  if (!active || !payload?.length) return null;

  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[12rem] rounded-md border border-rule bg-card px-3 py-2 shadow-sm">
      <p className="mb-1.5 text-xs text-muted-foreground">{formatLongDate(String(label))}</p>
      <dl className="space-y-0.5 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-ink">Net worth</dt>
          <dd className="font-semibold tabular-nums text-ink">{money(point.netWorth ?? 0)}</dd>
        </div>
        <div className="flex justify-between gap-4 text-xs">
          <dt className="text-muted-foreground">Assets</dt>
          <dd className="tabular-nums text-muted-foreground">{money(point.assets ?? 0)}</dd>
        </div>
        <div className="flex justify-between gap-4 text-xs">
          <dt className="text-muted-foreground">Liabilities</dt>
          <dd className="tabular-nums text-muted-foreground">
            {signedBalance(-Math.abs(point.liabilities ?? 0))}
          </dd>
        </div>
      </dl>
    </div>
  );
};

/** The row shows the current balance, so a group adds up to its total. What can be spent is the line under it. */
const BalanceRow: React.FC<{ account: NetWorthAccount }> = ({ account }) => {
  const amount = account.isLiability ? -Math.abs(account.balance) : account.balance;
  const spendable =
    account.availableBalance === null || account.needsLogin || account.availableBalance === account.balance
      ? null
      : `${money(account.availableBalance)} available${account.type === 'credit' ? ' credit' : ''}`;

  return (
    <li className="row-line last:border-b-0">
      <Link
        to={transactionsLink({ account: account.id })}
        className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 transition-colors hover:bg-canvas"
      >
        <LogoBadge kind="institution" name={account.institutionName} {...accountIcon(account.type)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium text-ink">{account.name}</span>
          {account.needsLogin ? (
            <span className="block text-xs text-negative">{oldBalanceLine(account)}</span>
          ) : (
            <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
              <span className="truncate">{account.isManual ? 'Added by hand' : account.institutionName}</span>
              {!account.isManual && account.mask && (
                <span className="shrink-0 tabular-nums">••{account.mask}</span>
              )}
            </span>
          )}
        </span>
        <span className="shrink-0 text-right tabular-nums whitespace-nowrap">
          <span className="block text-base font-medium text-ink">{signedBalance(amount)}</span>
          {spendable && <span className="block text-xs text-muted-foreground">{spendable}</span>}
        </span>
      </Link>
    </li>
  );
};

interface BalanceCardProps {
  label: string;
  accounts: NetWorthAccount[];
  total: number;
  empty: string;
}

const BalanceCard: React.FC<BalanceCardProps> = ({ label, accounts, total, empty }) => {
  const groups = useMemo(() => groupAccountsByType(accounts), [accounts]);

  return (
    <section aria-label={label} className="sheet min-w-0 p-4 md:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="section-label">{label}</h2>
        <span
          className="text-base font-semibold tabular-nums whitespace-nowrap text-ink"
          data-testid={`${label.toLowerCase()}-total`}
        >
          {signedBalance(total)}
        </span>
      </div>

      {groups.length === 0 ? (
        <p className="mt-3 text-base text-muted-foreground">{empty}</p>
      ) : groups.length === 1 ? (
        <ul className="mt-2">
          {groups[0].accounts.map((account) => (
            <BalanceRow key={account.id} account={account} />
          ))}
        </ul>
      ) : (
        <div className="mt-4 space-y-3.5">
          {groups.map((group) => (
            <div key={group.type} className="border-t border-rule pt-3.5 first:border-t-0 first:pt-0">
              <div className="flex items-baseline justify-between gap-3 pb-1 text-xs font-medium text-muted-foreground">
                <span>{group.label}</span>
                <span className="tabular-nums whitespace-nowrap">{signedBalance(group.subtotal)}</span>
              </div>
              <ul>
                {group.accounts.map((account) => (
                  <BalanceRow key={account.id} account={account} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

const NetWorthChart: React.FC = () => {
  const isPhone = usePhoneLayout();
  const [range, setRange] = useState<NetWorthRange>(DEFAULT_RANGE);
  const [data, setData] = useState<NetWorthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumping this re-runs the fetch for the same range (the Try again button).
  const [reloadKey, setReloadKey] = useState(0);
  // After a background sync the numbers change in place, without a loading state.
  const quiet = useRef(false);
  useEffect(
    () =>
      onSynced(() => {
        quiet.current = true;
        setReloadKey((key) => key + 1);
      }),
    []
  );

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      try {
        if (!quiet.current) setLoading(true);
        quiet.current = false;
        setError(null);
        const response = await networthAPI.get(range);
        // A late answer for an old range must not overwrite the new one.
        if (!cancelled) {
          setData(response);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(errorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [range, reloadKey]);

  const retry = () => setReloadKey((key) => key + 1);

  const points = useMemo(() => realHistory(data?.points ?? []), [data?.points]);
  const change = historyChange(points);
  const accounts = data?.accounts ?? [];
  const assets = accounts.filter((account) => !account.isLiability);
  const liabilities = accounts.filter((account) => account.isLiability);

  const netWorth = data?.current.netWorth ?? 0;
  const changeAmount = change?.amount ?? 0;
  const percent = change?.percent ?? null;
  const changePositive = changeAmount >= 0;

  if (data && !error && accounts.length === 0 && points.length === 0) {
    return (
      <EmptyState
        className="sheet"
        image={connectBankImage}
        title="No accounts yet"
        description="Connect a bank, or add a car, a house or a 401(k) by hand. Net worth is worked out from them."
      >
        <Button asChild>
          <Link to="/connections">Add an account</Link>
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <section aria-label="Net worth" className="sheet p-4 md:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">Net worth</p>
            {loading && !data ? (
              <Skeleton className="mt-1 h-10 w-48" />
            ) : (
              <p
                className="mt-0.5 text-hero font-semibold tracking-tight tabular-nums text-ink"
                data-testid="net-worth-value"
              >
                {data ? money(netWorth) : '-'}
              </p>
            )}
            {data && !change && points.length === 1 && (
              <p className="mt-1 text-sm text-muted-foreground">
                History starts {formatDay(points[0].date)}. The chart fills in as each day is recorded.
              </p>
            )}
            {data && change && (
              <p className="mt-1 text-sm">
                <span
                  className={cn(
                    'font-medium tabular-nums',
                    changePositive ? 'text-positive-ink' : 'text-ink'
                  )}
                  data-testid="net-worth-change"
                >
                  {signedChange(changeAmount)}
                </span>
                {percent !== null && (
                  <span className="ml-1.5 tabular-nums text-muted-foreground">
                    ({formatPercent(percent)})
                  </span>
                )}
                <span className="ml-1.5 text-muted-foreground">since {formatDay(points[0].date)}</span>
              </p>
            )}
          </div>

          <div className="order-3 md:order-2 md:justify-self-end">
            <RangePicker label="Net worth range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
          </div>

          <section
            aria-label="Net worth history"
            className="order-2 min-w-0 md:order-3 md:col-span-2"
          >
            {error && <ErrorBanner className="mb-4" message={error} onAction={retry} />}

            {loading && !data ? (
              <Skeleton className="h-56 w-full md:h-64" />
            ) : points.length === 0 ? (
              error ? null : (
                <div className="py-4">
                  <p className="text-base text-muted-foreground">
                    Net worth history starts after your first sync. Add manual accounts on the
                    Connections page.
                  </p>
                  <Button asChild variant="outline" size="sm" className="mt-4">
                    <Link to="/connections">Manage connections</Link>
                  </Button>
                </div>
              )
            ) : (
              <div className="h-56 w-full md:h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={points}
                    margin={{ top: 8, right: isPhone ? 6 : 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatShortDate}
                      tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={isPhone ? 48 : 32}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tickCount={isPhone ? 4 : 5}
                      tickFormatter={formatAxisMoney}
                      tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                      tickLine={false}
                      axisLine={false}
                      width={isPhone ? 52 : 60}
                    />
                    <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--border)' }} />
                    <Area
                      type="monotone"
                      dataKey="netWorth"
                      name="Net worth"
                      stroke="var(--positive)"
                      strokeWidth={2}
                      fill="var(--positive)"
                      fillOpacity={0.1}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {points.length > 0 && data?.estimatedBefore && points[0].date < data.estimatedBefore && (
            <p className="order-4 text-xs text-muted-foreground md:col-span-2">
              Before {formatDay(data.estimatedBefore)}, balances are worked back from your
              transactions.
            </p>
          )}
        </div>
      </section>

      {loading && !data && (
        <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
          <Skeleton className="h-52 w-full rounded-lg" />
          <Skeleton className="h-52 w-full rounded-lg" />
        </div>
      )}

      {accounts.length > 0 && (
        <div
          role="region"
          aria-label="Assets and liabilities"
          className="grid gap-4 md:gap-6 lg:grid-cols-2"
        >
          <BalanceCard
            label="Assets"
            accounts={assets}
            total={data?.current.assets ?? 0}
            empty="No asset accounts."
          />
          <BalanceCard
            label="Liabilities"
            accounts={liabilities}
            total={-Math.abs(data?.current.liabilities ?? 0)}
            empty="No liabilities."
          />
        </div>
      )}
    </div>
  );
};

export default NetWorthChart;
