import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, RefreshCw } from 'lucide-react';
import SidebarLayout from '../components/layout/SidebarLayout';
import {
  accountAPI,
  analyticsAPI,
  budgetAPI,
  monthNoteAPI,
  networthAPI,
  recurringAPI,
  transactionAPI,
  type Budget,
  type NetWorthResponse,
  type RecurringSeries,
} from '../services/api';
import { BalancesCard, dailyAccounts } from '@/components/dashboard/BalancesCard';
import { BudgetsCard } from '@/components/dashboard/BudgetsCard';
import { ComingUpCard } from '@/components/dashboard/ComingUpCard';
import { NetWorthCard } from '@/components/dashboard/NetWorthCard';
import { ReviewCard, ReviewLine, type ReviewRow } from '@/components/dashboard/ReviewCard';
import { SpendingCard } from '@/components/dashboard/SpendingCard';
import connectBankImage from '@/assets/illustrations/connect-bank.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { MonthStepper } from '@/components/shared/MonthStepper';
import { usePhoneLayout } from '@/components/transactions/usePhoneLayout';
import { Button } from '@/components/ui/button';
import { onSynced, syncNow, useSyncing } from '@/lib/freshData';
import { addMonths, monthKey, monthName, parseMonth, rangeFor, wholeDiff } from '@/lib/money';
import { reflectOnMonth } from '@/lib/reflection';
import { buildSpendingTrend, spendingComparison, type DailySpend } from '@/lib/spendingTrend';
import { cn } from '@/lib/utils';

interface Summary { income: number; expenses: number }
interface SyncInfo {
  connected: boolean;
  status: string;
  items?: { status: string; institutionName: string | null }[];
}

const MONTH_PARAM = /^\d{4}-(0[1-9]|1[0-2])$/;

const daysInMonthOf = (key: string) => {
  const d = parseMonth(key);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};

const Overview: React.FC = () => {
  const thisMonth = monthKey(new Date());
  const [searchParams, setSearchParams] = useSearchParams();
  const rawMonth = searchParams.get('month');
  const month =
    rawMonth && MONTH_PARAM.test(rawMonth) && rawMonth <= thisMonth ? rawMonth : thisMonth;
  const isCurrent = month === thisMonth;
  const isPhone = usePhoneLayout();
  const syncing = useSyncing();

  const setMonth = useCallback(
    (nextMonth: string) => {
      const next = new URLSearchParams(searchParams);
      if (nextMonth === thisMonth) next.delete('month');
      else next.set('month', nextMonth);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams, thisMonth]
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary>({ income: 0, expenses: 0 });
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  const [dailySpend, setDailySpend] = useState<{ current: DailySpend[]; previous: DailySpend[] } | null>(null);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [review, setReview] = useState<{ rows: ReviewRow[]; total: number }>({ rows: [], total: 0 });
  const [upcoming, setUpcoming] = useState<RecurringSeries[]>([]);
  const [netWorth, setNetWorth] = useState<NetWorthResponse | null>(null);
  const [sync, setSync] = useState<SyncInfo | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  // The month a "Close …" link points at: last month in the first week, or a past month on view. Null once closed.
  const [toClose, setToClose] = useState<string | null>(null);
  const [closedAt, setClosedAt] = useState<string | null>(null);

  /** `quiet` keeps the numbers on the page while the new ones load. */
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    const today = new Date().getDate();
    const prevMonth = addMonths(month, -1);
    try {
      const [monthTx, budgetRes, accounts] = await Promise.all([
        transactionAPI.getTransactions({ ...rangeFor(month), limit: 1 }),
        budgetAPI.getBudgets(month),
        accountAPI.getAccounts(),
      ]);
      setSummary({ income: monthTx.summary?.income ?? 0, expenses: monthTx.summary?.expenses ?? 0 });
      setBudgets(budgetRes.budgets ?? []);
      setConnected(Boolean(accounts?.connected));

      // Secondary panels: a failure here leaves the panel empty instead of failing the page.
      const [prevTx, reviewTx, rec, nw, st, mine, prevNote, curDaily, prevDaily] = await Promise.allSettled([
        transactionAPI.getTransactions({ ...rangeFor(prevMonth, isCurrent ? today : undefined), limit: 1 }),
        transactionAPI.getTransactions({ reviewed: false, limit: 4 }),
        recurringAPI.getAll(),
        networthAPI.get('6m'),
        transactionAPI.getSyncStatus(),
        monthNoteAPI.get(month),
        isCurrent ? monthNoteAPI.get(prevMonth) : Promise.resolve(null),
        analyticsAPI.getDailySpending(rangeFor(month)),
        analyticsAPI.getDailySpending(rangeFor(prevMonth)),
      ]);
      setLastSaved(
        prevTx.status === 'fulfilled' && prevTx.value.summary
          ? wholeDiff(prevTx.value.summary.income ?? 0, prevTx.value.summary.expenses ?? 0)
          : null
      );
      setReview(
        reviewTx.status === 'fulfilled'
          ? { rows: (reviewTx.value.transactions ?? []).slice(0, 4), total: reviewTx.value.pagination?.totalCount ?? 0 }
          : { rows: [], total: 0 }
      );
      setUpcoming(rec.status === 'fulfilled' ? rec.value.upcoming.slice(0, 5) : []);
      setNetWorth(nw.status === 'fulfilled' ? nw.value : null);
      setSync(st.status === 'fulfilled' ? st.value : null);
      const own = mine.status === 'fulfilled' ? mine.value : null;
      setTarget(own?.savingsTarget ?? null);
      setClosedAt(own?.closedAt ?? null);
      if (isCurrent) {
        const prev = prevNote.status === 'fulfilled' ? prevNote.value : null;
        setToClose(today <= 7 && prev && !prev.closedAt ? prev.month : null);
      } else {
        setToClose(own && !own.closedAt ? month : null);
      }
      if (
        curDaily.status === 'fulfilled' &&
        prevDaily.status === 'fulfilled' &&
        Array.isArray(curDaily.value) &&
        Array.isArray(prevDaily.value)
      ) {
        setDailySpend({ current: curDaily.value, previous: prevDaily.value });
      } else {
        setDailySpend(null);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not load this month. Check that the server is running, then try again.');
    } finally {
      setLoading(false);
    }
  }, [month, isCurrent]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => onSynced(() => load(true)), [load]);

  const startSync = () =>
    syncNow().catch((err: any) =>
      setError(err.response?.data?.error || 'Could not start a sync. Try again in a minute.')
    );

  const today = new Date().getDate();
  const prevMonth = addMonths(month, -1);
  const monthLabel = monthName(month, false);
  const prevMonthLabel = monthName(prevMonth, false);
  const daysInMonth = daysInMonthOf(month);
  const daysInPrevMonth = daysInMonthOf(prevMonth);

  const trendPoints = useMemo(() => {
    if (!dailySpend || (dailySpend.current.length === 0 && dailySpend.previous.length === 0)) return null;
    return buildSpendingTrend({
      currentDays: dailySpend.current,
      previousDays: dailySpend.previous,
      daysInCurrent: daysInMonth,
      daysInPrevious: daysInPrevMonth,
      cutoffDay: isCurrent ? today : null,
    });
  }, [dailySpend, daysInMonth, daysInPrevMonth, isCurrent, today]);

  const comparison = useMemo(
    () =>
      trendPoints
        ? spendingComparison(
            trendPoints,
            Boolean(dailySpend && dailySpend.previous.length > 0),
            isCurrent,
            prevMonthLabel
          )
        : null,
    [trendPoints, dailySpend, isCurrent, prevMonthLabel]
  );

  const reflection = useMemo(
    () =>
      reflectOnMonth({
        isCurrentMonth: isCurrent,
        monthLabel,
        previousMonthLabel: prevMonthLabel,
        nextMonthLabel: monthName(addMonths(month, 1), false),
        income: summary.income,
        spent: summary.expenses,
        lastMonthSaved: lastSaved,
        overLines: budgets.map((b) => ({ category: b.category, over: wholeDiff(b.spent, b.available), rollover: b.rollover })),
        hasBudgets: budgets.length > 0,
        savingsTarget: target,
      }),
    [isCurrent, month, monthLabel, prevMonthLabel, summary, lastSaved, budgets, target]
  );

  const syncAction = sync?.connected ? (
    <Button
      variant="outline"
      size="sm"
      onClick={startSync}
      disabled={syncing}
      aria-label="Sync now"
      className="max-md:size-10 max-md:px-0"
    >
      <RefreshCw className={cn(syncing && 'animate-spin')} aria-hidden />
      <span className="hidden md:inline">Sync now</span>
    </Button>
  ) : undefined;

  const stepperHint = isCurrent ? (
    `Day ${today} of ${daysInMonth}`
  ) : closedAt ? (
    <Link to={`/close/${month}`} className="inline-flex min-h-8 items-center font-medium text-primary underline-offset-4 hover:underline">
      Closed, see the close
    </Link>
  ) : (
    'Not closed yet'
  );

  // No bank and no account made by hand: every card would say $0, so say what to do instead.
  if (!loading && !error && connected === false && netWorth?.accounts.length === 0) {
    return (
      <SidebarLayout title="Dashboard">
        <EmptyState
          className="sheet"
          image={connectBankImage}
          title="Connect your first bank"
          description="Your transactions come in by themselves. Budgets and bills are worked out from them."
        >
          <Button asChild>
            <Link to="/connections">Connect a bank</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/connections">Add an account by hand</Link>
          </Button>
        </EmptyState>
      </SidebarLayout>
    );
  }

  // The balance row of that bank already carries the Reconnect link.
  const reconnectInBalances = dailyAccounts(netWorth?.accounts ?? []).some((a) => a.needsLogin);
  const lostBank = sync?.items?.find((item) => item.status === 'LOGIN_REQUIRED')?.institutionName;
  const balances = <BalancesCard loading={loading} accounts={netWorth?.accounts ?? []} syncing={syncing} />;

  return (
    <SidebarLayout title="Dashboard" actions={syncAction}>
      {/* Balances are of today, whatever month is on view: on a phone they stand above the month. */}
      {isPhone && (
        <div className="mb-4 space-y-4 empty:hidden">
          {balances}
          {!loading && <ReviewLine total={review.total} />}
        </div>
      )}
      <div className="mb-4 flex flex-col gap-2 md:mb-6 md:flex-row md:items-center md:justify-between md:gap-4">
        <MonthStepper
          label={monthName(month)}
          hint={stepperHint}
          onPrevious={() => setMonth(addMonths(month, -1))}
          onNext={() => setMonth(addMonths(month, 1))}
          nextDisabled={isCurrent}
        />

        {toClose && (
          <Button asChild variant="outline" size="sm" className="self-center">
            <Link to={`/close/${toClose}`}>Close {monthName(toClose, false)}</Link>
          </Button>
        )}
      </div>

      {error && <ErrorBanner className="mb-4 md:mb-6" message={error} onAction={() => load()} />}

      {sync?.status === 'TOKEN_EXPIRED' && !reconnectInBalances && (
        <div
          role="alert"
          className="sheet mb-4 flex items-center justify-between gap-3 px-4 py-3 text-sm text-ink md:mb-6"
        >
          <div className="flex min-w-0 items-center gap-2.5 font-medium">
            <AlertCircle className="size-5 shrink-0 text-negative" aria-hidden />
            <span>{lostBank ?? 'A bank'} needs you to log in again</span>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0 text-ink">
            <Link to="/connections">Reconnect</Link>
          </Button>
        </div>
      )}

      {connected === false && !loading && (
        <div className="sheet mb-4 px-4 py-3.5 text-sm text-ink md:mb-6">
          No bank is connected yet.{' '}
          <Link to="/connections" className="font-medium text-primary underline-offset-4 hover:underline">
            Connect a bank
          </Link>{' '}
          to fill your dashboard, or add a manual account there.
        </div>
      )}

      <div className="flex flex-col gap-4 md:gap-6 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-6">
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <SpendingCard
            loading={loading}
            isCurrent={isCurrent}
            monthLabel={monthLabel}
            prevMonthLabel={prevMonthLabel}
            income={summary.income}
            expenses={summary.expenses}
            comparison={comparison}
            trendPoints={trendPoints}
            reflection={reflection}
          />
          <BudgetsCard loading={loading} budgets={budgets} month={month} isPhone={isPhone} />
        </div>

        <div className="contents lg:flex lg:flex-col lg:gap-6">
          {!isPhone && balances}
          {!isPhone && <ReviewCard loading={loading} rows={review.rows} total={review.total} />}
          <ComingUpCard loading={loading} upcoming={upcoming} />
          <NetWorthCard loading={loading} netWorth={netWorth} />
        </div>
      </div>
    </SidebarLayout>
  );
};

export default Overview;
