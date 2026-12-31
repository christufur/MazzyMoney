import React from 'react';
import { Check, CircleCheck } from 'lucide-react';
import type { TransactionBulkChanges } from '../../services/api';
import { Hint } from '@/components/shared/Hint';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { DesktopBulkBar } from './TransactionBulkBar';
import {
  TRANSACTION_GRID,
  TRANSACTION_GRID_NO_ACCOUNT,
  TransactionRowView,
} from './TransactionRowView';
import { displayNameOf, type TransactionDayGroup, type TransactionRow } from './transaction';
import type { PaginationState } from './PhoneTransactionList';

interface DesktopTransactionTableProps {
  dayGroups: TransactionDayGroup[];
  rowCount: number;
  pagination: PaginationState;
  categories: string[];
  loading: boolean;
  busy: boolean;
  error: string | null;
  /** What to show when no row matches. */
  emptyState: React.ReactNode;
  selected: Set<string>;
  allOnPageSelected: boolean;
  reviewActions?: React.ReactNode;
  /** The page already names the account. */
  hideAccount?: boolean;
  onToggleAllOnPage: () => void;
  onToggleRow: (id: string) => void;
  onClearSelection: () => void;
  onMarkSelectedReviewed: () => void;
  onBulkChange: (changes: TransactionBulkChanges, description: string) => void;
  onCategoryChange: (row: TransactionRow, category: string) => void;
  onNoteChange: (id: string, notes: string) => void;
  onToggleReviewed: (row: TransactionRow) => void;
  onOpenDetail: (row: TransactionRow) => void;
  onReload: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export const DesktopTransactionTable: React.FC<DesktopTransactionTableProps> = ({
  dayGroups,
  rowCount,
  pagination,
  categories,
  loading,
  busy,
  error,
  emptyState,
  selected,
  allOnPageSelected,
  reviewActions,
  hideAccount = false,
  onToggleAllOnPage,
  onToggleRow,
  onClearSelection,
  onMarkSelectedReviewed,
  onBulkChange,
  onCategoryChange,
  onNoteChange,
  onToggleReviewed,
  onOpenDetail,
  onReload,
  onPrevPage,
  onNextPage,
}) => (
  <div className="sheet overflow-hidden">
    <DesktopBulkBar
      selectedCount={selected.size}
      categories={categories}
      busy={busy}
      onMarkReviewed={onMarkSelectedReviewed}
      onBulkChange={onBulkChange}
      onClear={onClearSelection}
    />

    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
      <div className="flex items-center gap-3">
        <Checkbox
          aria-label="Select all on this page"
          checked={allOnPageSelected}
          onCheckedChange={onToggleAllOnPage}
          disabled={loading || rowCount === 0}
        />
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
      </div>
      {reviewActions}
    </div>

    <div
      aria-hidden
      className={cn(
        'hidden items-center gap-x-3 border-b border-rule px-4 py-2 md:grid lg:gap-x-4',
        hideAccount ? TRANSACTION_GRID_NO_ACCOUNT : TRANSACTION_GRID
      )}
    >
      <span />
      <span className="col-label">Description</span>
      {!hideAccount && <span className="col-label hidden lg:block">Account</span>}
      <span className="col-label">Category</span>
      <span className="col-label text-right">Amount</span>
      <span />
    </div>

    {loading ? (
      <div aria-busy="true" aria-label="Loading transactions">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="row-line last:border-b-0 flex items-center gap-3 px-4 py-3.5"
          >
            <Skeleton className="size-7 shrink-0 rounded-full" />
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
            {group.rows.map(row => {
              const displayName = displayNameOf(row);
              return (
                <TransactionRowView
                  key={row.id}
                  row={row}
                  categories={categories}
                  hideAccount={hideAccount}
                  selected={selected.has(row.id)}
                  onSelect={() => onToggleRow(row.id)}
                  onCategoryChange={nextCategory => onCategoryChange(row, nextCategory)}
                  onNoteChange={notes => onNoteChange(row.id, notes)}
                  onOpenDetail={() => onOpenDetail(row)}
                  action={
                    <Hint label={row.reviewed ? 'Mark as not reviewed' : 'Mark as reviewed'}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={
                          row.reviewed
                            ? `Mark ${displayName} as not reviewed`
                            : `Mark ${displayName} as reviewed`
                        }
                        aria-pressed={row.reviewed}
                        onClick={() => onToggleReviewed(row)}
                        className={cn(
                          'rounded-full',
                          row.reviewed
                            ? 'text-positive-ink hover:bg-positive-tint hover:text-positive-ink'
                            : 'text-muted-foreground hover:bg-muted hover:text-ink'
                        )}
                      >
                        {row.reviewed ? <CircleCheck /> : <Check />}
                      </Button>
                    </Hint>
                  }
                />
              );
            })}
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
