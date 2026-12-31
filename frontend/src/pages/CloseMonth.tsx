import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import SidebarLayout from '../components/layout/SidebarLayout';
import { budgetAPI, monthNoteAPI, transactionAPI, type Budget, type MonthNote } from '../services/api';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Figure } from '@/components/shared/Figure';
import { IconBadge } from '@/components/shared/IconBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { categoryIcon } from '@/lib/category';
import { addMonths, moneyWhole, monthKey, monthName, rangeFor, wholeDiff } from '@/lib/money';
import { reflectOnMonth } from '@/lib/reflection';
import { cn } from '@/lib/utils';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const closedOn = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const BudgetResult: React.FC<{ b: Budget }> = ({ b }) => {
  const diff = wholeDiff(b.available, b.spent);
  const over = diff < 0;
  const pct = b.available > 0 ? Math.min(100, (b.spent / b.available) * 100) : b.spent > 0 ? 100 : 0;

  return (
    <li className="row-line py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <IconBadge {...categoryIcon(b.category)} size="sm" />
          <div className="min-w-0">
            <div className="truncate text-base font-medium text-ink">{b.category}</div>
            <div className="text-xs tabular-nums text-muted-foreground">
              {moneyWhole(b.spent)} of {moneyWhole(b.available)}
            </div>
          </div>
        </div>
        <span
          className={cn(
            'shrink-0 whitespace-nowrap text-sm tabular-nums',
            over ? 'font-medium text-negative' : 'text-muted-foreground'
          )}
        >
          {over ? `${moneyWhole(-diff)} over` : `${moneyWhole(diff)} left`}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn('h-full rounded-full', over ? 'bg-negative' : 'bg-positive')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </li>
  );
};

const CloseMonthPage: React.FC = () => {
  const { month = '' } = useParams();
  const valid = MONTH.test(month) && month < monthKey(new Date());
  const next = valid ? addMonths(month, 1) : '';
  const prev = valid ? addMonths(month, -1) : '';
  const name = valid ? monthName(month, false) : '';
  const prevName = valid ? monthName(prev, false) : '';
  const nextName = valid ? monthName(next, false) : '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState({ income: 0, expenses: 0 });
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [record, setRecord] = useState<MonthNote | null>(null);
  const [note, setNote] = useState('');
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);

  // The words typed here stay on this device until they are saved.
  const draftKey = `close-note-${month}`;

  const load = useCallback(async () => {
    if (!valid) return;
    setLoading(true);
    setError(null);
    try {
      const [tx, prevTx, budgetRes, mine, nextRecord] = await Promise.all([
        transactionAPI.getTransactions({ ...rangeFor(month), limit: 1 }),
        transactionAPI.getTransactions({ ...rangeFor(addMonths(month, -1)), limit: 1 }),
        budgetAPI.getBudgets(month),
        monthNoteAPI.get(month),
        monthNoteAPI.get(next),
      ]);
      setSummary({ income: tx.summary?.income ?? 0, expenses: tx.summary?.expenses ?? 0 });
      setLastSaved(prevTx.summary ? wholeDiff(prevTx.summary.income ?? 0, prevTx.summary.expenses ?? 0) : null);
      setBudgets(budgetRes.budgets ?? []);
      setRecord(mine);
      setNote(localStorage.getItem(draftKey) ?? mine.note ?? '');
      setTarget(nextRecord.savingsTarget != null ? String(nextRecord.savingsTarget) : '');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not load this month. Check that the server is running, then try again.');
    } finally {
      setLoading(false);
    }
  }, [valid, month, next, draftKey]);

  useEffect(() => { load(); }, [load]);

  if (!valid) return <Navigate to="/overview" replace />;

  const saved = wholeDiff(summary.income, summary.expenses);
  const targetValue = target.trim() === '' ? null : Number(target);
  const targetInvalid = targetValue !== null && (!Number.isFinite(targetValue) || targetValue < 0);
  const closed = Boolean(record?.closedAt);

  const reflection = reflectOnMonth({
    isCurrentMonth: false,
    monthLabel: name,
    previousMonthLabel: prevName,
    nextMonthLabel: nextName,
    income: summary.income,
    spent: summary.expenses,
    lastMonthSaved: lastSaved,
    overLines: budgets.map((b) => ({ category: b.category, over: wholeDiff(b.spent, b.available), rollover: b.rollover })),
    hasBudgets: budgets.length > 0,
    savingsTarget: record?.savingsTarget,
  });
  const pctOf = (b: Budget) => (b.available > 0 ? b.spent / b.available : b.spent > 0 ? Infinity : 0);
  const over = budgets.filter((b) => b.spent > b.available).sort((a, b) => pctOf(b) - pctOf(a));
  const onPlan = budgets.filter((b) => b.spent <= b.available).sort((a, b) => pctOf(b) - pctOf(a));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (targetInvalid) return;
    setSaving(true);
    try {
      const [mine] = await Promise.all([
        monthNoteAPI.save(month, { note, closed: true }),
        monthNoteAPI.save(next, { savingsTarget: targetValue }),
      ]);
      localStorage.removeItem(draftKey);
      setRecord(mine);
      toast.success(closed ? 'Changes saved.' : `${name} closed.`);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidebarLayout
      title={`Close ${monthName(month)}`}
      back={{ to: '/overview', label: 'Back to the dashboard' }}
    >
      <p className="mb-4 text-sm text-muted-foreground md:mb-6">
        {closed ? `Closed ${closedOn(record!.closedAt!)}` : 'Look back once, write it down, set the next target.'}
      </p>

      {error && <ErrorBanner className="mb-4 md:mb-6" message={error} onAction={load} />}

      <div className="flex flex-col gap-4 md:gap-6 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-6">
        <div className="space-y-4 md:space-y-6">
          <section aria-label="What came in and went out" className="sheet p-4 md:p-6">
            {loading ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-4">
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                </div>
                <Skeleton className="h-24 md:h-16 w-full" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-4">
                  <Figure label="Came in" value={moneyWhole(summary.income)} />
                  <Figure label="Went out" value={moneyWhole(summary.expenses)} />
                  <Figure
                    label={saved >= 0 ? 'Saved' : 'Net'}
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

          <section aria-label="Budgets" className="sheet p-4 md:p-6">
            <h2 className="section-label mb-1">Budgets</h2>
            {loading ? (
              <div className="mt-3 space-y-3">
                {[0, 1, 2, 3, 4, 5, 6].map((key) => (
                  <Skeleton key={key} className="h-16 w-full" />
                ))}
              </div>
            ) : budgets.length === 0 ? (
              <p className="mt-3 text-base text-muted-foreground">No budgets were planned for {name}.</p>
            ) : (
              <ul className="mt-1">
                {[...over, ...onPlan].map((b) => (
                  <BudgetResult key={b.id} b={b} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <form
          onSubmit={save}
          aria-label={`Close ${name}`}
          className="sheet p-4 md:p-6 lg:sticky lg:top-20"
        >
          <div className="space-y-2">
            <Label htmlFor="month-note">What would you keep or change?</Label>
            <Textarea
              id="month-note"
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                localStorage.setItem(draftKey, e.target.value);
              }}
              maxLength={2000}
              rows={6}
              placeholder={`A line or two about ${name}, for future you.`}
              disabled={loading}
            />
          </div>

          <div className="mt-6 space-y-2">
            <Label htmlFor="savings-target">Savings target for {nextName}</Label>
            <div className="relative max-w-[12rem]">
              <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
              <Input
                id="savings-target"
                inputMode="decimal"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={saved > 0 ? String(Math.round(saved)) : '0'}
                className="pl-7 tabular-nums"
                aria-invalid={targetInvalid || undefined}
                aria-describedby="savings-target-help"
                disabled={loading}
              />
            </div>
            <p id="savings-target-help" className={cn('text-sm', targetInvalid ? 'text-negative' : 'text-muted-foreground')}>
              {targetInvalid
                ? 'Enter an amount of 0 or more.'
                : `${nextName}'s dashboard measures savings against this. Leave it empty for no target.`}
            </p>
          </div>

          <Button type="submit" className="mt-6 w-full lg:w-auto" disabled={loading || saving || targetInvalid}>
            {closed ? 'Save changes' : `Close ${name}`}
          </Button>
        </form>
      </div>
    </SidebarLayout>
  );
};

export default CloseMonthPage;
