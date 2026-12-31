import React, { useState } from 'react';
import { Ellipsis } from 'lucide-react';
import type { TransactionBulkChanges } from '../../services/api';
import { IconBadge } from '@/components/shared/IconBadge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { categoryIcon } from '@/lib/category';

interface BulkBarBaseProps {
  selectedCount: number;
  categories: string[];
  busy: boolean;
  onMarkReviewed: () => void;
  onBulkChange: (changes: TransactionBulkChanges, description: string) => void;
}

interface DesktopBulkBarProps extends BulkBarBaseProps {
  onClear: () => void;
}

/** Sticky bulk action bar inside the desktop table card, sitting under the 64px header. */
export const DesktopBulkBar: React.FC<DesktopBulkBarProps> = ({
  selectedCount,
  categories,
  busy,
  onMarkReviewed,
  onBulkChange,
  onClear,
}) => {
  if (selectedCount === 0) return null;

  return (
    <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 border-b border-rule bg-card px-4 py-2.5">
      <span className="text-sm font-medium text-ink">{selectedCount} selected</span>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {categories.length > 0 && (
          <Select
            value=""
            disabled={busy}
            onValueChange={value => {
              if (value) onBulkChange({ category: value }, 'set the category');
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Set category for selected transactions"
              className="w-40"
            >
              <SelectValue placeholder="Set category" />
            </SelectTrigger>
            <SelectContent position="popper" className="w-40">
              {categories.map(name => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Button variant="outline" size="sm" disabled={busy} onClick={onMarkReviewed}>
          Mark reviewed
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => onBulkChange({ hidden: true }, 'hide these transactions')}
        >
          Hide
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => onBulkChange({ isTransfer: true }, 'mark these transactions as transfers')}
        >
          Mark as transfer
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            onBulkChange({ isTransfer: false }, 'mark these transactions as not transfers')
          }
        >
          Not a transfer
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onClear}>
          Clear
        </Button>
      </div>
    </div>
  );
};

interface PhoneBulkBarProps extends BulkBarBaseProps {
  onCancel: () => void;
}

/** Fixed phone bulk bar above the bottom tab bar, with a category sheet and More menu. */
export const PhoneBulkBar: React.FC<PhoneBulkBarProps> = ({
  selectedCount,
  categories,
  busy,
  onMarkReviewed,
  onBulkChange,
  onCancel,
}) => {
  const [categorySheetOpen, setCategorySheetOpen] = useState(false);

  return (
    <>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-rule bg-card px-4 py-2.5 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ink">{selectedCount} selected</span>
          <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            disabled={busy || selectedCount === 0 || categories.length === 0}
            onClick={() => setCategorySheetOpen(true)}
          >
            Set category
          </Button>
          <Button
            size="sm"
            className="flex-1"
            disabled={busy || selectedCount === 0}
            onClick={onMarkReviewed}
          >
            Mark reviewed
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                aria-label="More actions"
                disabled={busy || selectedCount === 0}
              >
                <Ellipsis className="size-4" aria-hidden />
                <span>More</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top">
              <DropdownMenuItem
                onSelect={() => onBulkChange({ hidden: true }, 'hide these transactions')}
              >
                Hide
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  onBulkChange({ isTransfer: true }, 'mark these transactions as transfers')
                }
              >
                Mark as transfer
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  onBulkChange({ isTransfer: false }, 'mark these transactions as not transfers')
                }
              >
                Not a transfer
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <Sheet open={categorySheetOpen} onOpenChange={setCategorySheetOpen}>
        <SheetContent side="bottom" className="gap-0 p-0">
          <SheetHeader className="border-b border-rule px-5 py-4 pr-14">
            <SheetTitle className="text-lg">Set category</SheetTitle>
            <SheetDescription className="sr-only">
              Choose a category for the selected transactions
            </SheetDescription>
          </SheetHeader>
          <div className="overflow-y-auto px-2 py-2">
            {categories.map(name => (
              <button
                type="button"
                key={name}
                disabled={busy}
                onClick={() => {
                  setCategorySheetOpen(false);
                  onBulkChange({ category: name }, 'set the category');
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-base text-ink active:bg-muted"
              >
                <IconBadge {...categoryIcon(name)} size="sm" />
                <span className="min-w-0 flex-1 truncate">{name}</span>
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};
