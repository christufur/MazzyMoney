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

/** What the phone list and the desktop table both get from the page. */
export interface TransactionListProps {
  dayGroups: TransactionDayGroup[];
  pagination: PaginationState;
  loading: boolean;
  error: string | null;
  /** What to show when no row matches. */
  emptyState: React.ReactNode;
  /** The page already names the account. */
  hideAccount: boolean;
  selected: Set<string>;
  allOnPageSelected: boolean;
  onToggleAllOnPage: () => void;
  onToggleRow: (id: string) => void;
  onOpenDetail: (row: TransactionRow) => void;
  onReload: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export const TransactionCount: React.FC<{ count: number; loading: boolean }> = ({ count, loading }) => (
  <p className="text-sm text-muted-foreground">
    {loading && count === 0 ? (
      'Loading…'
    ) : (
      <>
        <span className="font-medium text-ink">{count}</span> transaction{count === 1 ? '' : 's'}
      </>
    )}
  </p>
);

/** The rows by day with their loading, error and empty states, and the page buttons below. */
export const TransactionListBody: React.FC<
  Pick<
    TransactionListProps,
    'dayGroups' | 'pagination' | 'loading' | 'error' | 'emptyState' | 'onReload' | 'onPrevPage' | 'onNextPage'
  > & { badgeClass: string; renderRow: (row: TransactionRow) => React.ReactNode }
> = ({
  dayGroups,
  pagination,
  loading,
  error,
  emptyState,
  onReload,
  onPrevPage,
  onNextPage,
  badgeClass,
  renderRow,
}) => (
  <>
    {loading ? (
      <div aria-busy="true" aria-label="Loading transactions">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="row-line last:border-b-0 flex items-center gap-3 px-4 py-3.5"
          >
            <Skeleton className={cn('shrink-0 rounded-full', badgeClass)} />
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
    ) : dayGroups.length === 0 ? (
      emptyState
    ) : (
      <div role="group" aria-label="Transactions">
        {dayGroups.map(group => (
          <div key={group.key} role="list" aria-label={group.label}>
            <div className="border-b border-rule bg-canvas px-4 py-1.5 text-xs font-medium text-muted-foreground">
              {group.label}
            </div>
            {group.rows.map(renderRow)}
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
            disabled={!pagination.hasPrev}
            onClick={onPrevPage}
          >
            Prev
          </Button>
          <Button
            variant="outline"
            className="min-w-20"
            disabled={!pagination.hasNext}
            onClick={onNextPage}
          >
            Next
          </Button>
        </div>
      </div>
    )}
  </>
);

interface PhoneTransactionListProps extends TransactionListProps {
  selectMode: boolean;
  onEnterSelectMode: () => void;
}

export const PhoneTransactionList: React.FC<PhoneTransactionListProps> = ({
  hideAccount,
  selectMode,
  selected,
  allOnPageSelected,
  onEnterSelectMode,
  onToggleAllOnPage,
  onToggleRow,
  onOpenDetail,
  ...list
}) => {
  const { dayGroups, pagination, loading } = list;
  const noRows = loading || dayGroups.length === 0;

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
              disabled={noRows}
            />
            <span>Select all on this page</span>
          </label>
        ) : (
          <>
            <TransactionCount count={pagination.totalCount} loading={loading} />
            <Button
              variant="ghost"
              size="sm"
              className="text-primary hover:text-primary"
              disabled={noRows}
              onClick={onEnterSelectMode}
            >
              Select
            </Button>
          </>
        )}
      </div>

      <TransactionListBody
        {...list}
        badgeClass="size-10"
        renderRow={row => (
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
        )}
      />
    </div>
  );
};
