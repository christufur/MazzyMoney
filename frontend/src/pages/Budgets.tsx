import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import SidebarLayout from '../components/layout/SidebarLayout';
import { budgetAPI, categoryAPI } from '../services/api';
import type { Budget, BudgetAlert, BudgetTotals } from '../services/api';
import { BudgetAlertsDialog } from '@/components/budgets/BudgetAlertsDialog';
import {
  BudgetFormDialog,
  type CreateBudgetRequest,
  type UpdateBudgetRequest,
} from '@/components/budgets/BudgetFormDialog';
import { BudgetRow } from '@/components/budgets/BudgetRow';
import { SuggestBudgetsDialog } from '@/components/budgets/SuggestBudgetsDialog';
import budgetsImage from '@/assets/illustrations/budgets.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Figure } from '@/components/shared/Figure';
import { MonthStepper } from '@/components/shared/MonthStepper';
import { usePhoneLayout } from '@/components/transactions/usePhoneLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { moneyWhole } from '@/lib/money';

/* Month helpers. Months are `YYYY-MM` strings compared in UTC, like the API. */

const currentMonthKey = (): string => {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
};

const shiftMonth = (month: string, delta: number): string => {
  const [year, monthNumber] = month.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
};

const formatMonth = (month: string): string => {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });
};

const EMPTY_TOTALS: BudgetTotals = { budgeted: 0, spent: 0, available: 0, remaining: 0 };

const budgetRatio = (budget: Budget) =>
  budget.available > 0
    ? budget.spent / budget.available
    : budget.spent > budget.available
      ? Number.MAX_SAFE_INTEGER
      : 0;

/** Over-budget items surface first, then highest percent used. */
const sortBudgets = (list: Budget[]): Budget[] =>
  [...list].sort((a, b) => {
    const aOver = a.spent > a.available ? 1 : 0;
    const bOver = b.spent > b.available ? 1 : 0;
    if (aOver !== bOver) return bOver - aOver;
    const ratioDiff = budgetRatio(b) - budgetRatio(a);
    if (ratioDiff !== 0) return ratioDiff;
    return a.category.localeCompare(b.category);
  });

const BudgetPage: React.FC = () => {
  const phone = usePhoneLayout();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [totals, setTotals] = useState<BudgetTotals>(EMPTY_TOTALS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumping this loads the month again (the Try again button).
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Budget | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [selectedBudgetAlerts, setSelectedBudgetAlerts] = useState<Record<string, BudgetAlert[]>>({});
  const [alertModalBudget, setAlertModalBudget] = useState<Budget | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  const thisMonth = currentMonthKey();
  const nextMonthKey = shiftMonth(thisMonth, 1);
  // The month and the open row live in the address, so Back from a list of transactions returns to them.
  const [params, setParams] = useSearchParams();
  const asked = params.get('month') ?? '';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= nextMonthKey ? asked : thisMonth;
  const expandedId = params.get('open');
  const show = (nextMonth: string, open: string | null) =>
    setParams(
      { ...(nextMonth !== thisMonth && { month: nextMonth }), ...(open && { open }) },
      { replace: true }
    );
  const canGoForward = month < nextMonthKey;
  const monthPosition = month === thisMonth ? 'This month' : month > thisMonth ? 'Next month' : 'Closed month';

  const applyMonthPayload = useCallback((payload: { budgets: Budget[]; totals?: BudgetTotals }) => {
    setBudgets(payload.budgets);
    setTotals(payload.totals ?? EMPTY_TOTALS);

    const alertsByBudget: Record<string, BudgetAlert[]> = {};
    payload.budgets.forEach((budget) => {
      alertsByBudget[budget.id] = budget.budgetAlerts || [];
    });
    setSelectedBudgetAlerts(alertsByBudget);
  }, []);

  const fetchCategories = async (): Promise<string[]> => {
    try {
      const response = await categoryAPI.getAll();
      return [...(response.categories ?? [])].sort();
    } catch (err) {
      console.error('Failed to fetch categories:', err);
      return [];
    }
  };

  useEffect(() => {
    const loadCategories = async () => {
      setLoadingCategories(true);
      try {
        setCategories(await fetchCategories());
      } finally {
        setLoadingCategories(false);
      }
    };

    loadCategories();
  }, []);

  useEffect(() => {
    let active = true;

    const loadBudgets = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await budgetAPI.getBudgets(month);
        if (!active) return;
        applyMonthPayload(response);
      } catch (err: any) {
        if (!active) return;
        setError(
          err.response?.data?.error ||
            'Could not load this month’s budgets. Check that the server is running, then try again.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadBudgets();
    return () => {
      active = false;
    };
  }, [month, reloadKey, applyMonthPayload]);

  const refreshCategories = async () => {
    setLoadingCategories(true);
    setCategories(await fetchCategories());
    setLoadingCategories(false);
  };

  const reloadMonth = async () => {
    const response = await budgetAPI.getBudgets(month);
    applyMonthPayload(response);
  };

  const handleCreateBudget = async (budgetData: CreateBudgetRequest) => {
    const response = await budgetAPI.createBudget(budgetData);
    await reloadMonth();

    if (budgetData.startMonth && budgetData.startMonth > month) {
      setNotice(`${response.budget.name} starts in ${formatMonth(budgetData.startMonth)}.`);
    }

    if (!categories.includes(budgetData.category)) {
      setCategories([...categories, budgetData.category].sort());
    }
  };

  const handleUpdateBudget = async (id: string, budgetData: UpdateBudgetRequest) => {
    await budgetAPI.updateBudget(id, budgetData);
    await reloadMonth();
  };

  const handleSuggestionsCreated = async (createdCategories: string[]) => {
    try {
      await reloadMonth();
    } catch (err: any) {
      setError(err.response?.data?.error || 'The budgets were created, but this page could not reload them.');
    }
    setCategories((current) => [...new Set([...current, ...createdCategories])].sort());
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const budget = pendingDelete;
    try {
      setDeleting(budget.id);
      await budgetAPI.deleteBudget(budget.id);
      await reloadMonth();
      setPendingDelete(null);
      if (expandedId === budget.id) show(month, null);
    } catch (err: any) {
      setPendingDelete(null);
      toast.error(err.response?.data?.error || 'Could not delete this budget. Try again.');
    } finally {
      setDeleting(null);
    }
  };

  const sortedBudgets = useMemo(() => sortBudgets(budgets), [budgets]);

  // One fixed vertical scale for every history chart on the page, so the bars compare.
  const chartMax = useMemo(() => {
    let max = 0;
    for (const budget of budgets) {
      max = Math.max(max, budget.budgeted ?? 0);
      for (const point of budget.history ?? []) {
        max = Math.max(max, point.budgeted ?? 0, point.spent ?? 0);
      }
    }
    if (max <= 0) return 100;
    return Math.ceil((max * 1.1) / 50) * 50;
  }, [budgets]);

  const overBudgets = sortedBudgets.filter((b) => b.spent > b.available);
  const totalOver = totals.remaining < 0;
  const totalPct =
    totals.available > 0
      ? Math.min(100, (totals.spent / totals.available) * 100)
      : totals.spent > 0
        ? 100
        : 0;
  const rolloverDiff = totals.available - totals.budgeted;
  // Worked out from the whole-dollar figures under it, so the card adds up.
  const remaining = Math.round(totals.budgeted) + Math.round(rolloverDiff) - Math.round(totals.spent);

  const headerActions = (
    <>
      <Button
        variant="outline"
        size={phone ? 'icon' : 'default'}
        aria-label="Suggest budgets"
        onClick={() => setSuggestionsOpen(true)}
      >
        <Sparkles aria-hidden />
        {!phone && 'Suggest budgets'}
      </Button>
      <Button
        size={phone ? 'icon' : 'default'}
        aria-label="New budget"
        onClick={() => {
          setEditingBudget(null);
          setShowCreateForm(true);
        }}
      >
        <Plus aria-hidden />
        {!phone && 'New budget'}
      </Button>
    </>
  );

  return (
    <SidebarLayout title="Budgets" actions={headerActions}>
      <div className="space-y-4 md:space-y-6">
        <MonthStepper
          label={formatMonth(month)}
          hint={monthPosition}
          onPrevious={() => show(shiftMonth(month, -1), expandedId)}
          onNext={() => show(shiftMonth(month, 1), expandedId)}
          nextDisabled={!canGoForward}
        />

        {error && <ErrorBanner message={error} onAction={() => setReloadKey((key) => key + 1)} />}

        {notice && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-rule bg-card px-4 py-3 text-sm">
            <span>{notice}</span>
            <Button variant="ghost" size="sm" aria-label="Dismiss notice" onClick={() => setNotice(null)}>
              Dismiss
            </Button>
          </div>
        )}

        {loading ? (
          <>
            <div className="sheet p-4 md:p-6">
              <Skeleton className="h-10 w-44" />
              <Skeleton className="mt-4 h-2.5 w-full rounded-full" />
              <div className="mt-4 grid grid-cols-2 gap-6 md:flex md:gap-12">
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-14" />
                  <Skeleton className="h-6 w-24" />
                </div>
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-16" />
                  <Skeleton className="h-6 w-24" />
                </div>
              </div>
            </div>
            <div className="sheet">
              <div className="border-b border-rule px-4 py-3.5 md:px-6">
                <Skeleton className="h-5 w-24" />
              </div>
              <div className="divide-y divide-rule">
                {[0, 1, 2, 3].map((item) => (
                  <div key={item} className="space-y-2.5 px-4 py-3.5 md:px-6 md:py-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Skeleton className="size-10 rounded-full md:size-9" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-4 w-28" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                      </div>
                      <div className="space-y-1.5 text-right">
                        <Skeleton className="ml-auto h-4 w-20" />
                        <Skeleton className="ml-auto h-3 w-24" />
                      </div>
                    </div>
                    <Skeleton className="h-2 w-full rounded-full md:hidden" />
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : budgets.length === 0 ? (
          <EmptyState
            className="sheet"
            image={budgetsImage}
            title={`No budgets in ${formatMonth(month)}`}
            description="A budget is a monthly amount for one category. It repeats until you delete it."
          >
            <Button
              onClick={() => {
                setEditingBudget(null);
                setShowCreateForm(true);
              }}
            >
              Plan a budget
            </Button>
            <Button variant="outline" onClick={() => setSuggestionsOpen(true)}>
              Suggest budgets
            </Button>
          </EmptyState>
        ) : (
          <>
            <section
              className="sheet p-4 md:p-6"
              data-testid="budget-totals"
              aria-label="Monthly budget summary"
            >
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span
                  data-testid="remaining-total"
                  className={cn(
                    'text-hero font-semibold tracking-tight tabular-nums whitespace-nowrap',
                    totalOver ? 'text-negative' : 'text-ink'
                  )}
                >
                  {moneyWhole(Math.abs(remaining))}
                </span>
                <span
                  className={cn(
                    'text-base font-medium md:text-lg',
                    totalOver ? 'text-negative' : 'text-muted-foreground'
                  )}
                >
                  {totalOver ? 'over' : 'left'}
                </span>
              </div>

              <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                <div
                  className={cn(
                    'h-full rounded-full',
                    totalOver ? 'bg-negative' : 'bg-positive'
                  )}
                  style={{ width: `${totalPct}%` }}
                />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 md:flex md:gap-12">
                <Figure label="Budgeted" value={moneyWhole(totals.budgeted)} testId="budgeted-total" />
                {Math.round(rolloverDiff) !== 0 && (
                  <Figure
                    label={rolloverDiff > 0 ? 'Rolled over' : 'Overspent before'}
                    value={`${rolloverDiff > 0 ? '+' : '−'}${moneyWhole(Math.abs(rolloverDiff))}`}
                    testId="rollover-total"
                  />
                )}
                <Figure label="Spent" value={moneyWhole(totals.spent)} testId="spent-total" />
              </div>
            </section>

            <section aria-label={`Budgets for ${formatMonth(month)}`} className="sheet">
              <div className="flex items-center justify-between border-b border-rule px-4 py-3.5 md:px-6">
                <h2 className="section-label">Categories</h2>
                <span className="text-xs text-muted-foreground">
                  {sortedBudgets.length} {sortedBudgets.length === 1 ? 'budget' : 'budgets'}
                </span>
              </div>
              <ul>
                {sortedBudgets.map((budget) => (
                  <BudgetRow
                    key={budget.id}
                    budget={budget}
                    month={month}
                    expanded={expandedId === budget.id}
                    chartMax={chartMax}
                    alerts={selectedBudgetAlerts[budget.id] ?? []}
                    busy={deleting === budget.id}
                    formatMonth={formatMonth}
                    onToggle={() => show(month, expandedId === budget.id ? null : budget.id)}
                    onEdit={() => {
                      setEditingBudget(budget);
                      setShowCreateForm(true);
                    }}
                    onAlerts={() => setAlertModalBudget(budget)}
                    onDelete={() => setPendingDelete(budget)}
                  />
                ))}
              </ul>
            </section>

            <p className="px-1 text-base text-muted-foreground">
              {overBudgets.length === 0
                ? `Every budget is inside its amount in ${formatMonth(month)}.`
                : `${overBudgets.length === 1 ? overBudgets[0].name : `${overBudgets.length} budgets`} went past the amount in ${formatMonth(
                    month
                  )}. ${
                    overBudgets.length === 1 && !overBudgets[0].rollover
                      ? 'It starts fresh next month.'
                      : 'What is over comes out of next month when a budget rolls over.'
                  }`}
            </p>
          </>
        )}
      </div>

      <BudgetFormDialog
        open={showCreateForm}
        editingBudget={editingBudget}
        defaultStartMonth={thisMonth}
        categories={categories}
        loadingCategories={loadingCategories}
        onRefreshCategories={refreshCategories}
        onClose={() => {
          setShowCreateForm(false);
          setEditingBudget(null);
        }}
        onCreate={handleCreateBudget}
        onUpdate={handleUpdateBudget}
      />

      <SuggestBudgetsDialog
        open={suggestionsOpen}
        startMonth={thisMonth}
        onClose={() => setSuggestionsOpen(false)}
        onCreated={handleSuggestionsCreated}
      />

      <BudgetAlertsDialog
        budget={alertModalBudget}
        alerts={alertModalBudget ? selectedBudgetAlerts[alertModalBudget.id] ?? [] : []}
        onClose={() => setAlertModalBudget(null)}
        onAlertsChange={(budgetId, nextAlerts) =>
          setSelectedBudgetAlerts((prev) => ({ ...prev, [budgetId]: nextAlerts }))
        }
      />

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the {pendingDelete?.name} budget?</AlertDialogTitle>
            <AlertDialogDescription>
              It stops repeating from next month. Spending already recorded stays as it is.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="max-md:flex-col-reverse md:flex-row md:justify-end">
            <AlertDialogCancel className="max-md:w-full">Keep budget</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="max-md:w-full"
              onClick={confirmDelete}
              disabled={Boolean(deleting)}
            >
              {deleting ? 'Deleting…' : 'Delete budget'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarLayout>
  );
};

export default BudgetPage;
