import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { budgetAPI } from '@/services/api';
import { IconBadge } from '@/components/shared/IconBadge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { categoryIcon } from '@/lib/category';
import { moneyWhole } from '@/lib/money';

interface SuggestionDraft {
  category: string;
  average: number;
  suggested: number;
  monthsWithSpending: number;
  checked: boolean;
  amount: string;
}

export interface SuggestBudgetsDialogProps {
  open: boolean;
  startMonth: string;
  onClose: () => void;
  onCreated: (createdCategories: string[]) => Promise<void>;
}

export const SuggestBudgetsDialog: React.FC<SuggestBudgetsDialogProps> = ({
  open,
  startMonth,
  onClose,
  onCreated,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<SuggestionDraft[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [rollover, setRollover] = useState(false);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) {
      setRows([]);
      setRowErrors({});
      setError(null);
      return;
    }

    let active = true;
    const loadSuggestions = async () => {
      setLoading(true);
      setError(null);
      setRowErrors({});
      setRollover(false);
      setRows([]);
      setMonths([]);

      try {
        const response = await budgetAPI.getSuggestions();
        if (!active) return;
        setMonths(response.months ?? []);
        setRows(
          (response.suggestions ?? []).map((suggestion) => ({
            ...suggestion,
            checked: true,
            amount: String(suggestion.suggested),
          }))
        );
      } catch (err: any) {
        if (!active) return;
        setError(
          err.response?.data?.error ||
            'Could not load suggestions. Check that the server is running, then try again.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadSuggestions();
    return () => {
      active = false;
    };
  }, [open]);

  const patchSuggestion = (category: string, patch: Partial<SuggestionDraft>) => {
    setRows((current) =>
      current.map((row) => (row.category === category ? { ...row, ...patch } : row))
    );
    setRowErrors((errors) => {
      if (!errors[category]) return errors;
      const { [category]: _dropped, ...rest } = errors;
      return rest;
    });
  };

  /** Create every checked row sequentially so one duplicate does not block the rest. */
  const createSuggestedBudgets = async () => {
    const selected = rows.filter((row) => row.checked);

    const errors: Record<string, string> = {};
    for (const row of selected) {
      const amount = parseFloat(row.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        errors[row.category] = 'Enter an amount above $0.';
      }
    }

    if (Object.keys(errors).length > 0) {
      setRowErrors(errors);
      return;
    }

    setCreating(true);
    setRowErrors({});

    let created = 0;
    const createdCategories: string[] = [];
    const failures: Record<string, string> = {};

    for (const row of selected) {
      try {
        await budgetAPI.createBudget({
          name: row.category,
          category: row.category,
          amount: parseFloat(row.amount),
          rollover,
          startMonth,
        });
        created += 1;
        createdCategories.push(row.category);
      } catch (err: any) {
        failures[row.category] =
          err.response?.data?.error || 'Could not create this budget. Try again.';
      }
    }

    setCreating(false);

    if (created > 0) {
      await onCreated(createdCategories);
    }

    if (Object.keys(failures).length > 0) {
      setRowErrors(failures);
      setRows((current) => current.filter((row) => failures[row.category]));
      if (created > 0) toast.success(`Created ${created} ${created === 1 ? 'budget' : 'budgets'}.`);
      return;
    }

    onClose();
    toast.success(`Created ${created} ${created === 1 ? 'budget' : 'budgets'}.`);
  };

  const selectedCount = rows.filter((row) => row.checked).length;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="md:max-w-xl">
        <DialogHeader className="pr-8">
          <DialogTitle>Suggest budgets</DialogTitle>
          <DialogDescription>
            From your last {months.length || 3} full months of spending. Untick what you do not want, and
            change any amount before creating it.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <p role="alert" className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative">
            {error}
          </p>
        )}

        {loading ? (
          <div className="space-y-3 py-2" data-testid="suggestions-loading">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-2 text-base leading-relaxed text-ink">
            No suggestions: every category with regular spending already has a budget.
          </p>
        ) : (
          <ul className="md:max-h-80 md:overflow-y-auto" data-testid="suggestion-rows">
            {rows.map((row) => (
              <li
                key={row.category}
                data-testid={`suggestion-${row.category}`}
                className="row-line py-3 last:border-b-0"
              >
                <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 sm:grid-cols-[auto_auto_minmax(0,1fr)_8.5rem]">
                  <Checkbox
                    id={`suggestion-${row.category}-on`}
                    aria-label={row.category}
                    checked={row.checked}
                    onCheckedChange={(value) => patchSuggestion(row.category, { checked: value === true })}
                  />
                  <IconBadge {...categoryIcon(row.category)} size="sm" />
                  <div className="min-w-0">
                    <Label
                      htmlFor={`suggestion-${row.category}-on`}
                      className="block cursor-pointer truncate text-base font-medium text-ink"
                    >
                      {row.category}
                    </Label>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      about {moneyWhole(row.average)} a month over the last {months.length || 3} months
                    </span>
                  </div>
                  <div className="col-start-3 sm:col-start-4">
                    <div className="relative w-36 sm:w-full">
                      <span
                        aria-hidden
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
                      >
                        $
                      </span>
                      <Input
                        aria-label={`${row.category} monthly amount`}
                        type="text"
                        inputMode="decimal"
                        value={row.amount}
                        disabled={!row.checked}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === '' || /^\d*\.?\d*$/.test(value)) {
                            patchSuggestion(row.category, { amount: value });
                          }
                        }}
                        className="pr-10 pl-7 tabular-nums"
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground"
                      >
                        /mo
                      </span>
                    </div>
                  </div>
                  {rowErrors[row.category] && (
                    <p className="col-start-3 text-sm text-negative sm:col-span-2 sm:col-start-3">
                      {rowErrors[row.category]}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {rows.length > 0 && (
          <div className="flex items-center gap-3 border-t border-rule pt-4">
            <Checkbox
              id="suggestion-rollover"
              checked={rollover}
              onCheckedChange={(value) => setRollover(value === true)}
            />
            <Label htmlFor="suggestion-rollover" className="font-normal">
              Roll over unused money
            </Label>
          </div>
        )}

        <DialogFooter className="pt-2 max-md:flex-col-reverse md:flex-row md:justify-end">
          <Button type="button" variant="outline" className="max-md:w-full" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className="max-md:w-full"
            onClick={createSuggestedBudgets}
            disabled={creating || loading || selectedCount === 0}
          >
            {creating ? 'Creating…' : `Create ${selectedCount} ${selectedCount === 1 ? 'budget' : 'budgets'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
