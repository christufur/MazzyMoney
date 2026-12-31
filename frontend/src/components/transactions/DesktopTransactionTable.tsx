import React from 'react';
import { Check, CircleCheck } from 'lucide-react';
import type { TransactionBulkChanges } from '../../services/api';
import { Hint } from '@/components/shared/Hint';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { DesktopBulkBar } from './TransactionBulkBar';
import {
  TRANSACTION_GRID,
  TRANSACTION_GRID_NO_ACCOUNT,
  TransactionRowView,
} from './TransactionRowView';
import { displayNameOf, type TransactionRow } from './transaction';
import { TransactionCount, TransactionListBody, type TransactionListProps } from './PhoneTransactionList';

interface DesktopTransactionTableProps extends TransactionListProps {
  categories: string[];
  busy: boolean;
  reviewActions: React.ReactNode;
  onClearSelection: () => void;
  onMarkSelectedReviewed: () => void;
  onBulkChange: (changes: TransactionBulkChanges, description: string) => void;
  onCategoryChange: (row: TransactionRow, category: string) => void;
  onNoteChange: (id: string, notes: string) => void;
  onToggleReviewed: (row: TransactionRow) => void;
}

export const DesktopTransactionTable: React.FC<DesktopTransactionTableProps> = ({
  categories,
  busy,
  selected,
  allOnPageSelected,
  reviewActions,
  hideAccount,
  onToggleAllOnPage,
  onToggleRow,
  onClearSelection,
  onMarkSelectedReviewed,
  onBulkChange,
  onCategoryChange,
  onNoteChange,
  onToggleReviewed,
  onOpenDetail,
  ...list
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
          disabled={list.loading || list.dayGroups.length === 0}
        />
        <TransactionCount count={list.pagination.totalCount} loading={list.loading} />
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

    <TransactionListBody
      {...list}
      badgeClass="size-7"
      renderRow={row => {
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
      }}
    />
  </div>
);
