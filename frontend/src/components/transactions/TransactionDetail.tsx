import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { categoryIcon } from '@/lib/category';
import { cn } from '@/lib/utils';
import { RowToggle } from './RowToggle';
import { SmartCategorySelector } from './SmartCategorySelector';
import { TransactionNotes } from './TransactionNotes';
import {
  accountLabel,
  amountTone,
  bankMemoOf,
  displayNameOf,
  longDay,
  signedAmount,
} from './transaction';
import type { TransactionRow } from './transaction';
import { usePhoneLayout } from './usePhoneLayout';

interface TransactionDetailBodyProps {
  row: TransactionRow;
  categories: string[];
  busy: boolean;
  onCategoryChange: (category: string) => void;
  onNoteChange: (notes: string) => void;
  onFlag: (changes: { isTransfer?: boolean; hidden?: boolean }) => void;
  /** Optional controlled note-editor state for surfaces that coordinate multiple cards. */
  editingNote?: boolean;
  onEditingNoteChange?: (open: boolean) => void;
}

/**
 * Shared fields for a single transaction: icon, merchant, amount, date, account,
 * bank memo, category row, transfer/hide switches, and note editor.
 * Rendered by both the detail sheet and the phone review card.
 */
export const TransactionDetailBody: React.FC<TransactionDetailBodyProps> = ({
  row,
  categories,
  busy,
  onCategoryChange,
  onNoteChange,
  onFlag,
  editingNote: controlledEditing,
  onEditingNoteChange,
}) => {
  const [localEditing, setLocalEditing] = useState(false);
  const editingNote = controlledEditing ?? localEditing;
  const setEditingNote = onEditingNoteChange ?? setLocalEditing;

  useEffect(() => {
    setLocalEditing(false);
  }, [row.id]);

  const displayName = displayNameOf(row);
  const memo = bankMemoOf(row);
  const category = row.primaryCategory || 'Other';

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col items-center text-center">
        <LogoBadge
          kind="merchant"
          name={row.merchantName}
          {...categoryIcon(category)}
          className="size-11 [&_svg]:size-5"
        />

        <h2 className="mt-1.5 max-w-full break-words text-lg font-semibold leading-snug text-ink">
          {displayName}
        </h2>

        <p
          className={cn(
            'mt-0.5 whitespace-nowrap text-hero font-semibold tabular-nums',
            amountTone(row.amount)
          )}
        >
          {signedAmount(row.amount)}
        </p>

        <p className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 text-sm text-muted-foreground">
          <span>{longDay(row.date)}</span>
          {row.account && (
            <>
              <span aria-hidden>·</span>
              <span>{accountLabel(row.account)}</span>
            </>
          )}
        </p>

        {(row.pending || memo) && (
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
            {row.pending && (
              <span className="text-xs font-medium text-muted-foreground">Pending at the bank</span>
            )}
            {memo && (
              <span className="max-w-full break-words text-xs text-muted-foreground">
                {memo}
              </span>
            )}
          </div>
        )}
      </div>

      <SmartCategorySelector
        transactionId={row.id}
        currentCategory={category}
        categories={categories}
        variant="row"
        onUpdate={onCategoryChange}
      />

      <div className="divide-y divide-rule overflow-hidden rounded-md border border-rule bg-card">
        <RowToggle
          variant="row"
          label="Transfer"
          checked={row.isTransfer}
          onChange={checked => onFlag({ isTransfer: checked })}
          disabled={busy}
        />
        <RowToggle
          variant="row"
          label="Hide from totals"
          checked={row.hidden}
          onChange={checked => onFlag({ hidden: checked })}
          disabled={busy}
        />
      </div>

      <div className="rounded-md border border-rule bg-card">
        {editingNote ? (
          <div className="p-3">
            <TransactionNotes
              transactionId={row.id}
              initialNotes={row.notes ?? ''}
              editing={editingNote}
              onEditingChange={setEditingNote}
              onUpdate={onNoteChange}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditingNote(true)}
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3.5 py-2.5 text-left transition-colors hover:bg-canvas"
          >
            <span
              className={cn(
                'min-w-0 flex-1 whitespace-pre-wrap break-words text-sm',
                row.notes ? 'text-ink' : 'text-muted-foreground'
              )}
            >
              {row.notes || 'Add a note'}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
              <Pencil className="size-3.5" aria-hidden />
              {row.notes ? 'Edit note' : 'Add'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};

interface TransactionDetailProps {
  /** The open transaction, or null when the sheet is closed. */
  row: TransactionRow | null;
  onClose: () => void;
  categories: string[];
  busy: boolean;
  onCategoryChange: (row: TransactionRow, category: string) => void;
  onNoteChange: (id: string, notes: string) => void;
  onFlag: (row: TransactionRow, changes: { isTransfer?: boolean; hidden?: boolean }) => void;
  onToggleReviewed: (row: TransactionRow) => void;
}

/**
 * Detail sheet for a single transaction: slides up from the bottom on phones and
 * from the right on desktop.
 */
export const TransactionDetail: React.FC<TransactionDetailProps> = ({
  row,
  onClose,
  categories,
  busy,
  onCategoryChange,
  onNoteChange,
  onFlag,
  onToggleReviewed,
}) => {
  const phone = usePhoneLayout();

  return (
    <Sheet open={row !== null} onOpenChange={open => !open && onClose()}>
      <SheetContent
        side={phone ? 'bottom' : 'right'}
        className={cn('gap-0 p-0', phone ? 'max-h-[90dvh]' : 'w-full sm:max-w-md')}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{row ? displayNameOf(row) : 'Transaction details'}</SheetTitle>
          <SheetDescription>View and edit this transaction</SheetDescription>
        </SheetHeader>

        {row && (
          <>
            <div className="flex-1 overflow-y-auto px-5 pb-4 pt-6">
              <TransactionDetailBody
                row={row}
                categories={categories}
                busy={busy}
                onCategoryChange={category => onCategoryChange(row, category)}
                onNoteChange={notes => onNoteChange(row.id, notes)}
                onFlag={changes => onFlag(row, changes)}
              />
            </div>

            <div className="border-t border-rule px-5 py-4">
              <Button
                variant={row.reviewed ? 'outline' : 'default'}
                className="h-12 w-full text-base md:h-10 md:text-sm"
                disabled={busy}
                onClick={() => onToggleReviewed(row)}
              >
                {row.reviewed ? 'Mark as not reviewed' : 'Mark as reviewed'}
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
};
