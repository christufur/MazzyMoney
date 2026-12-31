import React, { useState } from 'react';
import { ChevronRight, NotebookPen } from 'lucide-react';
import { Hint } from '@/components/shared/Hint';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { categoryIcon } from '@/lib/category';
import { cn } from '@/lib/utils';
import { SmartCategorySelector } from './SmartCategorySelector';
import { TransactionNotes } from './TransactionNotes';
import {
  accountLabel,
  amountTone,
  bankMemoOf,
  displayNameOf,
  shortDay,
  signedAmount,
} from './transaction';
import type { TransactionRow } from './transaction';

/**
 * Desktop list grid (date headers replace the date column).
 * Fixed first/last tracks keep column headers pixel-aligned with the rows below.
 * On md (768–1023px), Account drops cleanly beneath Description so names never crush.
 */
export const TRANSACTION_GRID =
  'md:grid-cols-[1.25rem_minmax(0,1fr)_8.75rem_5.5rem_4.5rem] lg:grid-cols-[1.25rem_minmax(0,1fr)_10.5rem_10rem_6.5rem_4.5rem]';

/** The same grid on a page that already names the account: the description takes that width. */
export const TRANSACTION_GRID_NO_ACCOUNT =
  'md:grid-cols-[1.25rem_minmax(0,1fr)_8.75rem_5.5rem_4.5rem] lg:grid-cols-[1.25rem_minmax(0,1fr)_10rem_6.5rem_4.5rem]';

/** Desktop review queue grid (keeps the date column). */
export const REVIEW_GRID =
  'md:grid-cols-[1rem_3rem_minmax(0,1fr)_9.5rem_5rem_6.25rem] lg:grid-cols-[1rem_3.5rem_minmax(0,1fr)_10rem_10rem_6.5rem_6.25rem]';

export interface PhoneTransactionRowProps {
  row: TransactionRow;
  selectMode?: boolean;
  selected?: boolean;
  /** The page already names the account. */
  hideAccount?: boolean;
  /** Another account on the page has the same name. */
  showMask?: boolean;
  onSelect?: () => void;
  onOpenDetail: () => void;
}

/**
 * Compact ~60px transaction row for phones. Whole row opens the detail sheet,
 * or toggles selection in select mode. No inline controls.
 */
export const PhoneTransactionRow: React.FC<PhoneTransactionRowProps> = ({
  row,
  selectMode = false,
  selected = false,
  hideAccount = false,
  showMask = false,
  onSelect,
  onOpenDetail,
}) => {
  const displayName = displayNameOf(row);
  const category = row.primaryCategory || 'Other';
  const showTransfer = row.isTransfer && row.primaryCategory !== 'Transfer';

  const body = (
    <>
      <LogoBadge kind="merchant" name={row.merchantName} {...categoryIcon(category)} />

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-base font-medium text-ink">{displayName}</span>
          {!row.reviewed && (
            <>
              <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden />
              <span className="sr-only">Needs review</span>
            </>
          )}
        </div>

        <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <span className="max-w-full shrink-0 truncate">{category}</span>
          {!selectMode && !hideAccount && row.account && (
            <>
              <span aria-hidden>·</span>
              <span aria-hidden className="truncate">
                {row.account.name}
              </span>
              {showMask && row.account.mask && (
                <span aria-hidden className="shrink-0 whitespace-nowrap tabular-nums">
                  ••{row.account.mask}
                </span>
              )}
              <span className="sr-only">{accountLabel(row.account)}</span>
            </>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right">
        <div
          className={cn(
            'whitespace-nowrap text-base font-semibold tabular-nums',
            amountTone(row.amount)
          )}
        >
          {signedAmount(row.amount)}
        </div>
        {row.pending ? (
          <div className="mt-0.5 text-xs text-muted-foreground">Pending</div>
        ) : showTransfer ? (
          <div className="mt-0.5 text-xs text-muted-foreground">Transfer</div>
        ) : null}
      </div>
    </>
  );

  if (selectMode) {
    return (
      <div
        role="listitem"
        className={cn('row-line last:border-b-0', selected && 'bg-primary-tint/50')}
      >
        <div
          onClick={onSelect}
          className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors active:bg-canvas"
        >
          <Checkbox
            aria-label={`Select ${displayName}`}
            checked={selected}
            onCheckedChange={onSelect}
            onClick={event => event.stopPropagation()}
          />
          {body}
        </div>
      </div>
    );
  }

  return (
    <div role="listitem" className="row-line last:border-b-0">
      <button
        type="button"
        onClick={onOpenDetail}
        className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-canvas"
      >
        {body}
      </button>
    </div>
  );
};

export interface TransactionRowViewProps {
  row: TransactionRow;
  /** The category list, loaded once by the page. */
  categories?: string[];
  selected?: boolean;
  /** Passing this shows the checkbox that puts the row in a bulk edit. */
  onSelect?: () => void;
  onCategoryChange?: (category: string) => void;
  onNoteChange?: (notes: string) => void;
  /** Opens the detail sheet at the right on desktop. */
  onOpenDetail?: () => void;
  /** The trailing control: the reviewed toggle in the list, "Looks right" in review mode. */
  action?: React.ReactNode;
  /** Controls under the active row in review mode (transfer, hide, skip). */
  detail?: React.ReactNode;
  /** The row under the keyboard cursor in review mode. */
  active?: boolean;
  /** Show the short date column (used in desktop review mode). */
  showDate?: boolean;
  /** A click on row space makes this the active row. */
  onActivate?: () => void;
  /** The page already names the account: no Account column. */
  hideAccount?: boolean;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, [role="checkbox"], [role="switch"], [role="combobox"], [data-slot="popover-content"]';

/**
 * Desktop inline table row (~56px): badge, vertically centred name with inline
 * status chips and a single muted subtitle line (note, else bank memo), account,
 * category pill, amount, and trailing actions. Clicking row space opens detail.
 */
export const TransactionRowView: React.FC<TransactionRowViewProps> = ({
  row,
  categories,
  selected = false,
  onSelect,
  onCategoryChange,
  onNoteChange,
  onOpenDetail,
  action,
  detail,
  active = false,
  showDate = false,
  onActivate,
  hideAccount = false,
}) => {
  const [editingNote, setEditingNote] = useState(false);

  const displayName = displayNameOf(row);
  const memo = bankMemoOf(row);
  const category = row.primaryCategory || 'Other';
  const hasNote = Boolean(row.notes?.trim());
  const subtitle = hasNote ? row.notes!.trim() : memo;
  // Beside a two-line name cell on a tablet, the other review cells centre on both lines.
  const tall = showDate && 'md:max-lg:row-span-2';
  const onRowClick = onActivate ?? onOpenDetail;
  const showTransferPill = row.isTransfer && row.primaryCategory !== 'Transfer';

  const handleRowClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!onRowClick) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE_SELECTOR)) return;
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) return;
    onRowClick();
  };

  return (
    <div
      role="listitem"
      aria-current={active ? 'true' : undefined}
      onClick={handleRowClick}
      className={cn(
        'group/row row-line last:border-b-0 grid min-h-14 items-center gap-x-3 gap-y-0.5 px-4 py-2.5 transition-colors lg:gap-x-4 lg:gap-y-0',
        showDate ? REVIEW_GRID : hideAccount ? TRANSACTION_GRID_NO_ACCOUNT : TRANSACTION_GRID,
        onRowClick && !active && 'cursor-pointer',
        selected || active ? 'bg-canvas' : 'hover:bg-canvas'
      )}
    >
      <span className={cn('flex items-center md:col-start-1 md:row-start-1', tall)}>
        {onSelect ? (
          <Checkbox aria-label={`Select ${displayName}`} checked={selected} onCheckedChange={onSelect} />
        ) : (
          <span
            aria-hidden
            className={cn('size-2 rounded-full', !row.reviewed && 'bg-primary')}
          />
        )}
      </span>

      {showDate && (
        <span className={cn('whitespace-nowrap text-xs text-muted-foreground md:col-start-2 md:row-start-1', tall)}>
          {shortDay(row.date)}
        </span>
      )}

      <div
        className={cn(
          'flex min-w-0 items-center gap-3 md:row-start-1',
          showDate ? 'md:col-start-3' : 'md:col-start-2'
        )}
      >
        {/* The review table has a date column too: on a tablet the name needs the badge's room. */}
        <span className={cn('shrink-0', showDate && 'md:max-lg:hidden')}>
          <LogoBadge kind="merchant" name={row.merchantName} {...categoryIcon(category)} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-base font-medium text-ink">{displayName}</span>

            {onSelect && !row.reviewed && (
              <>
                <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden />
                <span className="sr-only">Needs review</span>
              </>
            )}

            {row.pending && (
              <Badge variant="outline" className="shrink-0 text-muted-foreground">
                Pending
              </Badge>
            )}

            {showTransferPill && (
              <Badge variant="outline" className="shrink-0 text-muted-foreground">
                Transfer
              </Badge>
            )}

            <Popover open={editingNote} onOpenChange={setEditingNote}>
              <Hint label={hasNote ? 'Edit note' : 'Add a note'}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={hasNote ? 'Edit note' : 'Add a note'}
                    className={cn(
                      'grid size-8 shrink-0 place-items-center rounded-full transition-opacity focus-visible:opacity-100',
                      hasNote
                        ? 'text-primary opacity-100 hover:bg-primary-tint'
                        : 'text-muted-foreground hover:bg-muted hover:text-ink md:opacity-0 md:group-hover/row:opacity-100 md:group-focus-within/row:opacity-100'
                    )}
                  >
                    <NotebookPen className="size-3.5" strokeWidth={1.75} aria-hidden />
                  </button>
                </PopoverTrigger>
              </Hint>
              <PopoverContent align="start" className="w-80 p-3">
                <TransactionNotes
                  transactionId={row.id}
                  initialNotes={row.notes ?? ''}
                  compact
                  editing={editingNote}
                  onEditingChange={setEditingNote}
                  onUpdate={notes => onNoteChange?.(notes)}
                />
              </PopoverContent>
            </Popover>
          </div>

          {subtitle && (
            <p title={subtitle} className="mt-0.5 truncate text-xs text-muted-foreground md:max-lg:hidden">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* On md (tablet), Account sits neatly under Description; on lg+, it has its own column. */}
      {!hideAccount && (
        <div
          className={cn(
            'min-w-0 text-xs text-muted-foreground md:row-start-2 lg:row-start-1 lg:pl-0',
            // The review table hides the badge on a tablet, so there is nothing to indent past.
            showDate ? 'md:col-start-3 lg:col-start-4' : 'md:col-start-2 md:pl-12 lg:col-start-3'
          )}
        >
          {row.account && (
            <span className="flex min-w-0 items-center gap-1">
              {/* The name gives way; the last four digits never do so two cards stay distinct. */}
              <span aria-hidden className="truncate">
                {row.account.name}
              </span>
              {row.account.mask && (
                <span aria-hidden className="shrink-0 whitespace-nowrap tabular-nums">
                  ••{row.account.mask}
                </span>
              )}
              <span className="sr-only">{accountLabel(row.account)}</span>
            </span>
          )}
        </div>
      )}

      <div
        className={cn(
          'min-w-0 md:row-start-1',
          showDate ? 'md:col-start-4 lg:col-start-5' : 'md:col-start-3',
          !showDate && !hideAccount && 'lg:col-start-4',
          tall
        )}
      >
        <SmartCategorySelector
          transactionId={row.id}
          currentCategory={category}
          categories={categories}
          compact
          onUpdate={next => onCategoryChange?.(next)}
        />
      </div>

      <span
        className={cn(
          'whitespace-nowrap text-right text-base font-semibold tabular-nums md:row-start-1',
          showDate ? 'md:col-start-5 lg:col-start-6' : 'md:col-start-4',
          !showDate && !hideAccount && 'lg:col-start-5',
          tall,
          amountTone(row.amount)
        )}
      >
        {signedAmount(row.amount)}
      </span>

      <div
        className={cn(
          'flex items-center justify-end gap-1 md:row-start-1',
          showDate ? 'md:col-start-6 lg:col-start-7' : 'md:col-start-5',
          !showDate && !hideAccount && 'lg:col-start-6',
          tall
        )}
      >
        {action}
        {onOpenDetail && (
          <Hint label="Open details">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Open details for ${displayName}`}
              onClick={onOpenDetail}
              className="rounded-full text-muted-foreground hover:bg-muted hover:text-ink"
            >
              <ChevronRight className="size-4" />
            </Button>
          </Hint>
        )}
      </div>

      {/* Its own grid row, so the controls have the width to stand on one line. */}
      {detail && active && (
        <div className="mt-1 md:col-start-3 md:col-end-[-1] md:row-start-3 lg:row-start-2 lg:pl-12">
          {detail}
        </div>
      )}
    </div>
  );
};
