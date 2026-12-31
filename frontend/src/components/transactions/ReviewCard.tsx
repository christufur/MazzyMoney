import React from 'react';
import { Button } from '@/components/ui/button';
import { TransactionDetailBody } from './TransactionDetail';
import { displayNameOf } from './transaction';
import type { TransactionRow } from './transaction';

export interface ReviewCardProps {
  row: TransactionRow;
  categories: string[];
  busy: boolean;
  editingNote: boolean;
  onEditingNote: (open: boolean) => void;
  onCategoryChange: (category: string) => void;
  onNoteChange: (notes: string) => void;
  onFlag: (changes: { isTransfer?: boolean; hidden?: boolean }) => void;
  onConfirm: () => void;
  onSkip: () => void;
  refCallback?: (node: HTMLElement | null) => void;
}

/**
 * One snapping phone review card sharing its fields with TransactionDetail, with
 * the primary thumb actions anchored at the bottom.
 */
export const ReviewCard: React.FC<ReviewCardProps> = ({
  row,
  categories,
  busy,
  editingNote,
  onEditingNote,
  onCategoryChange,
  onNoteChange,
  onFlag,
  onConfirm,
  onSkip,
  refCallback,
}) => {
  const displayName = displayNameOf(row);

  return (
    <div
      role="listitem"
      aria-label={displayName}
      ref={refCallback}
      className="flex min-h-[calc(100dvh-13.5rem)] w-full min-w-full shrink-0 snap-center flex-col gap-3 p-3.5"
    >
      <TransactionDetailBody
        row={row}
        categories={categories}
        busy={busy}
        editingNote={editingNote}
        onEditingNoteChange={onEditingNote}
        onCategoryChange={onCategoryChange}
        onNoteChange={onNoteChange}
        onFlag={onFlag}
      />

      <div className="mt-auto flex items-center gap-2.5 pt-2">
        <Button className="h-12 flex-1 text-base" onClick={onConfirm} disabled={busy}>
          Looks right
        </Button>
        <Button variant="outline" className="h-12 px-5 text-base" onClick={onSkip} disabled={busy}>
          Skip
        </Button>
      </div>
    </div>
  );
};
