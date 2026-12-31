import React from 'react';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { PhoneTransactionRow } from './TransactionRowView';
import type { TransactionDayGroup, TransactionRow } from './transaction';

export interface PaginationState {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  hasNext: boolean;
  hasPrev: boolean;
}

interface PhoneTransactionListProps {
  dayGroups: TransactionDayGroup[];
  rowCount: number;
  pagination: PaginationState;
  loading: boolean;
  error: string | null;
  /** What to show when no row matches. */
  emptyState: React.ReactNode;
  hideAccount: boolean;
  selectMode: boolean;
  selected: Set<string>;
  allOnPageSelected: boolean;
  onEnterSelectMode: () => void;
  onToggleAllOnPage: () => void;
  onToggleRow: (id: string) => void;
  onOpenDetail: (row: TransactionRow) => void;
  onReload: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export const PhoneTransactionList: React.FC<PhoneTransactionListProps> = ({
  dayGroups,
  rowCount,
  pagination,
  loading,
  error,
  emptyState,
  hideAccount,
  selectMode,
  selected,
  allOnPageSelected,
  onEnterSelectMode,
  onToggleAllOnPage,
  onToggleRow,
  onOpenDetail,
  onReload,
  onPrevPage,
  onNextPage,
}) => {
  // Account names that two different accounts on this page share: only those rows need the digits.
  const idByName = new Map<string, string>();
  const sharedNames = new Set<string>();
  for (const { account } of dayGroups.flatMap(group => group.rows)) {
    if (!account) continue;
    if ((idByName.get(account.name) ?? account.id) !== account.id) sharedNames.add(account.name);
    idByName.set(account.name, account.id);
  }

  return (
    <div className={cn('sheet overflow-hidden', selectMode && 'mb-28')}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-2">
        {selectMode ? (
          <label className="flex min-h-10 items-center gap-3 text-sm font-medium text-ink">
            <Checkbox
              aria-label="Select all on this page"
              checked={allOnPageSelected}
              onCheckedChange={onToggleAllOnPage}
              disabled={loading || rowCount === 0}
            />
            <span>Select all on this page</span>
          </label>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {loading && pagination.totalCount === 0 ? (
                'Loading…'
              ) : (
                <>
                  <span className="font-medium text-ink">{pagination.totalCount}</span>{' '}
                  transaction{pagination.totalCount === 1 ? '' : 's'}
                </>
              )}
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="text-primary hover:text-primary"
              disabled={loading || rowCount === 0}
              onClick={onEnterSelectMode}
            >
              Select
            </Button>
          </>
        )}
      </div>

      {loading ? (
        <div aria-busy="true" aria-label="Loading transactions">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="row-line last:border-b-0 flex items-center gap-3 px-4 py-3.5"
            >
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-2/5 max-w-56" />
                <Skeleton className="h-3 w-1/3 max-w-36" />
              </div>
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorBanner className="m-4" message={error} onAction={onReload} />
      ) : rowCount === 0 ? (
        emptyState
      ) : (
        <div role="group" aria-label="Transactions">
          {dayGroups.map(group => (
            <div key={group.key} role="list" aria-label={group.label}>
              <div className="border-b border-rule bg-canvas px-4 py-1.5 text-xs font-medium text-muted-foreground">
                {group.label}
              </div>
              {group.rows.map(row => (
                <PhoneTransactionRow
                  key={row.id}
                  row={row}
                  hideAccount={hideAccount}
                  showMask={sharedNames.has(row.account?.name ?? '')}
                  selectMode={selectMode}
                  selected={selected.has(row.id)}
                  onSelect={() => onToggleRow(row.id)}
                  onOpenDetail={() => onOpenDetail(row)}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {!loading && !error && pagination.totalCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule px-4 py-3">
          <span className="text-sm text-muted-foreground">
            Page {pagination.currentPage} of {pagination.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="min-w-20"
              disabled={!pagination.hasPrev || loading}
              onClick={onPrevPage}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              className="min-w-20"
              disabled={!pagination.hasNext || loading}
              onClick={onNextPage}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
