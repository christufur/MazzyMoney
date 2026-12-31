import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { accountAPI } from '../../services/api';
import type { AccountListItem, ManualAccountKind } from '../../services/api';
import { CsvImportDialog } from './CsvImportDialog';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { IconBadge } from '@/components/shared/IconBadge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { accountIcon } from '@/lib/category';
import { money } from '@/lib/money';

/**
 * Manual accounts are for the things Plaid does not connect well or cheaply:
 * the 401(k), cars, the house, and cash. A manual card can also hold the charges
 * Plaid never sees, imported from the card's own CSV statement.
 */
const KIND_OPTIONS: Array<{ value: ManualAccountKind; label: string }> = [
  { value: 'retirement', label: 'Retirement (401k, IRA)' },
  { value: 'investment', label: 'Investment' },
  { value: 'property', label: 'Property' },
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'cash', label: 'Cash' },
  { value: 'loan', label: 'Loan' },
  { value: 'other', label: 'Other' },
];

const kindLabel = (kind: string) => {
  const option = KIND_OPTIONS.find((candidate) => candidate.value === kind);
  return option ? option.label : kind.replace(/_/g, ' ');
};

/** Assets read plain; money owed reads with a real minus in ink. */
const signedBalance = (account: AccountListItem) => {
  const amount = account.isLiability ? -Math.abs(account.balances.current) : account.balances.current;
  return amount < 0 ? `−${money(Math.abs(amount))}` : money(amount);
};

const todayIsoDate = () => new Date().toISOString().slice(0, 10);

const errorMessage = (err: any, fallback = 'Something went wrong. Try again.') => {
  const serverError = err?.response?.data?.error;
  return typeof serverError === 'string' && serverError.trim() ? serverError : fallback;
};

interface RowProps {
  account: AccountListItem;
  onSaved: () => Promise<void>;
  onDelete: (account: AccountListItem) => void;
  deleting: boolean;
}

const NAME_PROBLEM = 'Enter a name of 1 to 80 characters.';
const BALANCE_PROBLEM = 'Enter a number for the balance.';

/** One account row. "Update balance" opens an inline amount plus an optional past date. */
const AccountRow: React.FC<RowProps> = ({ account, onSaved, onDelete, deleting }) => {
  const [editing, setEditing] = useState(false);
  const [balance, setBalance] = useState('');
  const [date, setDate] = useState(todayIsoDate);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = () => {
    setBalance(String(account.balances.current));
    setDate(todayIsoDate());
    setError(null);
    setEditing(true);
  };

  const close = () => {
    setEditing(false);
    setError(null);
  };

  const findProblem = (): string | null => {
    if (balance.trim() === '' || !Number.isFinite(Number(balance))) {
      return BALANCE_PROBLEM;
    }
    if (date === '') return 'Enter a date.';
    return date > todayIsoDate() ? 'The date cannot be in the future.' : null;
  };

  const handleSave = async () => {
    const problem = findProblem();
    if (problem) {
      setError(problem);
      return;
    }

    try {
      setSaving(true);
      setError(null);
      await accountAPI.updateManualBalance(
        account.id,
        Number(balance),
        date === todayIsoDate() ? undefined : date
      );
      setEditing(false);
      await onSaved();
    } catch (err: any) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="row-line py-3.5 last:border-b-0">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <IconBadge {...accountIcon(account.type)} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-medium text-ink" title={account.name}>
              {account.name}
            </p>
            <p className="text-xs text-muted-foreground first-letter:uppercase">{kindLabel(account.type)}</p>
          </div>
          <span className="shrink-0 text-base font-semibold tabular-nums whitespace-nowrap text-ink md:mr-2">
            {signedBalance(account)}
          </span>
        </div>

        <div className="-ml-2.5 flex flex-wrap items-center gap-1 md:ml-0 md:shrink-0">
          <CsvImportDialog account={account} onImported={onSaved} />
          {!editing && (
            <Button variant="ghost" size="sm" className="px-2.5 text-ink" onClick={open}>
              Update balance
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="px-2.5 text-ink"
            onClick={() => onDelete(account)}
            disabled={deleting}
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        </div>
      </div>

      {editing && (
        <div
          onChange={() => setError(null)}
          onBlur={() => setError((shown) => findProblem() ?? shown)}
          className="mt-3 grid gap-3 rounded-md bg-canvas p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
        >
          <div className="min-w-0">
            <Label htmlFor={`balance-${account.id}`} className="mb-1.5 block text-xs text-muted-foreground">
              New balance
            </Label>
            <Input
              id={`balance-${account.id}`}
              aria-label={`New balance for ${account.name}`}
              type="number"
              inputMode="decimal"
              step="0.01"
              value={balance}
              onChange={(event) => setBalance(event.target.value)}
              className="w-full bg-card tabular-nums"
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor={`balance-date-${account.id}`} className="mb-1.5 block text-xs text-muted-foreground">
              Date
            </Label>
            <Input
              id={`balance-date-${account.id}`}
              aria-label={`Balance date for ${account.name}`}
              type="date"
              value={date}
              max={todayIsoDate()}
              onChange={(event) => setDate(event.target.value)}
              className="w-full bg-card tabular-nums"
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-negative sm:order-last sm:col-span-3">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button size="sm" onClick={handleSave} disabled={saving} className="w-full sm:w-auto">
              {saving ? 'Saving…' : 'Save'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={close}
              disabled={saving}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
};

const ManualAccounts: React.FC = () => {
  const [accounts, setAccounts] = useState<AccountListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AccountListItem | null>(null);
  // A failed delete stays in the dialog with the buttons, not on the page behind it.
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Add form: one dialog, fields reset when it opens.
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ManualAccountKind>('retirement');
  const [balance, setBalance] = useState('');
  const [isLiability, setIsLiability] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchManualAccounts = useCallback(async () => {
    try {
      setLoadError(null);
      const response = await accountAPI.getAccounts();
      const all: AccountListItem[] = response?.accounts ?? [];
      setAccounts(all.filter((account) => account.isManual));
    } catch (err: any) {
      setLoadError(errorMessage(err, 'Could not load your manual accounts. Try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchManualAccounts();
  }, [fetchManualAccounts]);

  const openAdd = () => {
    setName('');
    setKind('retirement');
    setBalance('');
    setIsLiability(false);
    setFormError(null);
    setAddOpen(true);
  };

  const handleKindChange = (value: ManualAccountKind) => {
    setKind(value);
    // A loan is a liability: check the box for it and uncheck it when leaving.
    setIsLiability(value === 'loan');
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();

    const trimmedName = name.trim();
    if (trimmedName.length === 0 || trimmedName.length > 80) {
      setFormError(NAME_PROBLEM);
      return;
    }
    const parsedBalance = Number(balance);
    if (balance.trim() === '' || !Number.isFinite(parsedBalance)) {
      setFormError(BALANCE_PROBLEM);
      return;
    }

    try {
      setCreating(true);
      setFormError(null);
      await accountAPI.createManual({
        name: trimmedName,
        kind,
        balance: parsedBalance,
        isLiability,
      });
      setAddOpen(false);
      setName('');
      setKind('retirement');
      setBalance('');
      setIsLiability(false);
      await fetchManualAccounts();
    } catch (err: any) {
      setFormError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (account: AccountListItem) => {
    try {
      setDeletingId(account.id);
      setDeleteError(null);
      await accountAPI.deleteManual(account.id);
      setDeleteTarget(null);
      await fetchManualAccounts();
    } catch (err: any) {
      setDeleteError(errorMessage(err, `Could not delete ${account.name}. Try again.`));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section aria-label="Manual accounts" className="sheet p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="section-label">Manual accounts</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            For accounts Plaid does not connect: 401(k), car, house, cash.
          </p>
        </div>
        <Button variant="outline" size="sm" className="w-full shrink-0 sm:w-auto" onClick={openAdd}>
          <Plus /> Add account
        </Button>
      </div>

      <div className="mt-4">
        {loading ? (
          <>
            <span className="sr-only">Loading manual accounts</span>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="mt-2 h-14 w-full" />
          </>
        ) : (
          <>
            {loadError && (
              <ErrorBanner
                className="mb-4"
                message={loadError}
                onAction={() => fetchManualAccounts()}
              />
            )}

            {accounts.length === 0 ? (
              loadError ? null : (
                <p className="text-base text-muted-foreground">
                  No manual accounts yet. Add the 401(k), car, house, or cash.
                </p>
              )
            ) : (
              <ul className="border-t border-rule">
                {accounts.map((account) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    onSaved={fetchManualAccounts}
                    onDelete={(target) => {
                      setDeleteError(null);
                      setDeleteTarget(target);
                    }}
                    deleting={deletingId === account.id}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <form onSubmit={handleCreate} onChange={() => setFormError(null)} noValidate>
            <DialogHeader className="pr-8">
              <DialogTitle>Add a manual account</DialogTitle>
              <DialogDescription>
                For what Plaid does not connect: the 401(k), car, house, or cash.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-4 grid gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="manual-name">Name</Label>
                <Input
                  id="manual-name"
                  type="text"
                  value={name}
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                  // An empty field is not wrong yet: "Add account" asks for it.
                  onBlur={() => {
                    if (name !== '' && name.trim() === '') setFormError(NAME_PROBLEM);
                  }}
                  placeholder="Fidelity 401(k)"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="manual-kind">Kind</Label>
                <Select
                  value={kind}
                  onValueChange={(value) => handleKindChange(value as ManualAccountKind)}
                >
                  <SelectTrigger id="manual-kind" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KIND_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="manual-balance">Balance</Label>
                <Input
                  id="manual-balance"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={balance}
                  onChange={(event) => setBalance(event.target.value)}
                  // The browser gives '' for text that is not a number; badInput tells them apart.
                  onBlur={(event) => {
                    if (event.target.validity.badInput) setFormError(BALANCE_PROBLEM);
                  }}
                  placeholder="0.00"
                  className="tabular-nums"
                />
              </div>

              <div className="flex min-h-10 items-center gap-2.5">
                <Checkbox
                  id="manual-liability"
                  checked={isLiability}
                  onCheckedChange={(checked) => setIsLiability(checked === true)}
                />
                <Label htmlFor="manual-liability" className="text-sm">
                  This is money owed
                </Label>
              </div>

              {formError && (
                <p role="alert" className="text-sm text-negative">
                  {formError}
                </p>
              )}
            </div>

            <DialogFooter className="mt-6">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setAddOpen(false)}
                disabled={creating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? 'Adding…' : 'Add account'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Its balance history will be deleted too.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-negative">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingId)}>Keep account</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={Boolean(deletingId)}
              onClick={(event) => {
                // Keep the dialog open while the request runs; the list reloads first.
                event.preventDefault();
                if (deleteTarget) handleDelete(deleteTarget);
              }}
            >
              {deletingId ? 'Deleting…' : 'Delete account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};

export default ManualAccounts;
