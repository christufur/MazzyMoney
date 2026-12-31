import React, { useEffect, useMemo, useState } from 'react';
import { FileUp } from 'lucide-react';
import { toast } from 'sonner';
import { accountAPI } from '../../services/api';
import type {
  AccountListItem,
  CsvImportFormat,
  CsvImportMapping,
  CsvImportPreview,
  CsvImportResult,
} from '../../services/api';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { money } from '@/lib/money';

const errorMessage = (err: any, fallback = 'Something went wrong. Try again.') => {
  const serverError = err?.response?.data?.error;
  return typeof serverError === 'string' && serverError.trim() ? serverError : fallback;
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The header cells of the file, so "Other bank" can offer them as columns. */
export const csvHeaderRow = (csv: string): string[] => {
  const line = csv.split(/\r?\n/, 1)[0] ?? '';
  const cells: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      cells.push(cell);
      cell = '';
    } else {
      cell += char;
    }
  }
  cells.push(cell);

  return cells.map((value) => value.trim()).filter((value) => value.length > 0);
};

const NONE_COLUMN = '__none__';

interface ColumnMap {
  date: string;
  description: string;
  amount: string;
  merchant: string;
}

const EMPTY_COLUMNS: ColumnMap = { date: '', description: '', amount: '', merchant: '' };

/** A first guess from common header names; every guess is a Select the user can change. */
const guessColumns = (headers: string[]): ColumnMap => {
  const find = (...needles: string[]) =>
    headers.find((header) => {
      const lower = header.trim().toLowerCase();
      return needles.some((needle) => lower === needle || lower.includes(needle));
    }) ?? '';

  return {
    date: find('transaction date', 'date', 'posted'),
    description: find('description', 'name', 'memo', 'payee', 'details'),
    amount: find('amount', 'debit', 'charge'),
    merchant: find('merchant', 'payee') || '',
  };
};

const shortDate = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

/**
 * One card statement at a time. The file is read in the browser and sent as text,
 * so the server sees exactly what the bank exported. A dry run always comes first:
 * the user sees the first five rows and the errors before anything is written.
 */
export const CsvImportDialog: React.FC<{
  account: AccountListItem;
  onImported: () => Promise<void>;
}> = ({ account, onImported }) => {
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [format, setFormat] = useState<CsvImportFormat>('apple-card');
  const [columns, setColumns] = useState<ColumnMap>(EMPTY_COLUMNS);
  const [negate, setNegate] = useState(false);
  const [preview, setPreview] = useState<CsvImportPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const headers = useMemo(() => (csv ? csvHeaderRow(csv) : []), [csv]);

  const mapping = useMemo<CsvImportMapping | undefined>(() => {
    if (format !== 'generic') return undefined;
    if (!columns.date || !columns.description || !columns.amount) return undefined;
    return {
      date: columns.date,
      description: columns.description,
      amount: columns.amount,
      ...(columns.merchant ? { merchant: columns.merchant } : {}),
      ...(negate ? { negateAmount: true } : {}),
    };
  }, [format, columns, negate]);

  const ready = csv.length > 0 && (format === 'apple-card' || Boolean(mapping));

  const reset = () => {
    setCsv('');
    setFileName(null);
    setFormat('apple-card');
    setColumns(EMPTY_COLUMNS);
    setNegate(false);
    setPreview(null);
    setError(null);
    setChecking(false);
    setImporting(false);
  };

  const handleFile = async (file: File | undefined) => {
    setError(null);
    setPreview(null);
    if (!file) {
      setCsv('');
      setFileName(null);
      return;
    }

    try {
      const text = await file.text();
      setCsv(text);
      setFileName(file.name);
      // A new file gets fresh column guesses; the format choice is kept.
      setColumns(guessColumns(csvHeaderRow(text)));
    } catch {
      setCsv('');
      setFileName(null);
      setError('Could not read that file. Choose the CSV export again.');
    }
  };

  const handleFormat = (value: CsvImportFormat) => {
    setFormat(value);
    setPreview(null);
    setError(null);
  };

  // A dry run on every change: no button to forget, and the count is always current.
  useEffect(() => {
    if (!open || !ready) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    setChecking(true);
    setError(null);

    accountAPI
      .importCsv(account.id, {
        csv,
        format,
        ...(mapping ? { mapping } : {}),
        dryRun: true,
      })
      .then((result) => {
        if (!cancelled) setPreview(result as CsvImportPreview);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setPreview(null);
        setError(
          errorMessage(err, 'Could not read that file. Check that it is a CSV export, then try again.')
        );
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, ready, csv, format, mapping, account.id]);

  const handleImport = async () => {
    if (!preview || preview.total === 0) return;

    try {
      setImporting(true);
      setError(null);
      const result = (await accountAPI.importCsv(account.id, {
        csv,
        format,
        ...(mapping ? { mapping } : {}),
      })) as CsvImportResult;

      toast.success(
        `Imported ${count(result.imported, 'transaction')}, skipped ${result.skipped} already imported.`,
        result.note ? { description: result.note } : undefined
      );
      setOpen(false);
      reset();
      await onImported();
    } catch (err: any) {
      setError(errorMessage(err, 'Could not import that file. Nothing was saved; try again.'));
    } finally {
      setImporting(false);
    }
  };

  const columnSelect = (
    label: string,
    key: keyof ColumnMap,
    placeholder: string,
    includeNone = false
  ) => (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={`import-${key}-${account.id}`}>{label}</Label>
      <Select
        value={columns[key] || (includeNone ? NONE_COLUMN : '')}
        onValueChange={(value) =>
          setColumns((current) => ({ ...current, [key]: value === NONE_COLUMN ? '' : value }))
        }
      >
        <SelectTrigger id={`import-${key}-${account.id}`} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {includeNone && <SelectItem value={NONE_COLUMN}>None</SelectItem>}
          {headers.map((header) => (
            <SelectItem key={header} value={header}>
              {header}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  const previewRows = preview?.preview.slice(0, 5) ?? [];

  return (
    <>
      <Button variant="ghost" size="sm" className="px-2.5 text-ink" onClick={() => setOpen(true)}>
        <FileUp /> Import CSV
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="overflow-x-hidden">
          <DialogHeader className="pr-8">
            <DialogTitle>Import CSV into {account.name}</DialogTitle>
            <DialogDescription>
              Adds the card's charges as transactions. Rows already imported are skipped.
            </DialogDescription>
          </DialogHeader>

          <p className="rounded-md bg-canvas px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            Apple Card: in the Wallet app, open the card, tap a monthly statement, then Export
            Transactions (CSV).
          </p>

          <div className="grid min-w-0 gap-4">
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor={`import-file-${account.id}`}>CSV file</Label>
              <Input
                id={`import-file-${account.id}`}
                type="file"
                accept=".csv"
                className="w-full min-w-0"
                onChange={(event) => handleFile(event.target.files?.[0])}
              />
              {fileName && <p className="truncate text-xs text-muted-foreground">{fileName}</p>}
            </div>

            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor={`import-format-${account.id}`}>Format</Label>
              <Select
                value={format}
                onValueChange={(value) => handleFormat(value as CsvImportFormat)}
              >
                <SelectTrigger id={`import-format-${account.id}`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="apple-card">Apple Card</SelectItem>
                  <SelectItem value="generic">Other bank</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {format === 'generic' && (
              <>
                {csv.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Choose a file first; its column names appear here.
                  </p>
                ) : (
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    {columnSelect('Date column', 'date', 'Pick the date')}
                    {columnSelect('Description column', 'description', 'Pick the description')}
                    {columnSelect('Amount column', 'amount', 'Pick the amount')}
                    {columnSelect('Merchant column', 'merchant', 'None', true)}
                  </div>
                )}
                <div className="flex min-h-10 items-center gap-2.5">
                  <Checkbox
                    id={`import-negate-${account.id}`}
                    checked={negate}
                    onCheckedChange={(checked) => setNegate(checked === true)}
                  />
                  <Label htmlFor={`import-negate-${account.id}`} className="text-sm">
                    Amounts are negative for purchases
                  </Label>
                </div>
              </>
            )}

            {checking && <p className="text-sm text-muted-foreground">Checking the file…</p>}

            {preview && !checking && (
              <div className="min-w-0 overflow-hidden rounded-md border border-rule">
                <p className="border-b border-rule px-3 py-2 text-sm">
                  {preview.total === 0
                    ? 'Nothing to import in this file.'
                    : `${count(preview.total, 'transaction')} ready to import.`}
                </p>
                {previewRows.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[280px] border-collapse text-sm">
                      <thead className="sr-only">
                        <tr>
                          <th>Date</th>
                          <th>Description</th>
                          <th>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.map((row, index) => (
                          <tr
                            key={`${row.date}-${row.description}-${index}`}
                            className="row-line last:border-b-0"
                          >
                            <td className="whitespace-nowrap px-3 py-2 align-top text-muted-foreground">
                              {shortDate(row.date)}
                            </td>
                            <td className="max-w-[11rem] px-2 py-2 align-top">
                              <span className="block truncate text-ink">
                                {row.merchant ?? row.description}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {row.isTransfer ? 'Transfer · ' : ''}
                                {row.category}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right align-top tabular-nums text-ink">
                              {money(row.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {preview.preview.length > previewRows.length && (
                  <p className="border-t border-rule px-3 py-2 text-xs text-muted-foreground">
                    First {previewRows.length} of {preview.preview.length} rows shown.
                  </p>
                )}
              </div>
            )}

            {preview && preview.errors.length > 0 && (
              <div role="alert" className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative">
                <p>{count(preview.errors.length, 'row')} could not be read.</p>
                <ul className="mt-1 list-disc pl-5 text-xs">
                  {preview.errors.slice(0, 3).map((row) => (
                    <li key={`${row.row}-${row.message}`}>
                      Row {row.row}: {row.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative">
                {error}
              </p>
            )}
          </div>

          <DialogFooter className="mt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={importing}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleImport}
              disabled={!preview || preview.total === 0 || checking || importing}
            >
              {importing
                ? 'Importing…'
                : preview && preview.total > 0
                  ? `Import ${count(preview.total, 'transaction')}`
                  : 'Import transactions'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
