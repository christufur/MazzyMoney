import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { transactionAPI, categoryAPI } from '../../services/api';
import { IconBadge } from '@/components/shared/IconBadge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { categoryIcon } from '@/lib/category';
import { cn } from '@/lib/utils';
import { usePhoneLayout } from './usePhoneLayout';

interface SmartCategorySelectorProps {
  transactionId: string;
  currentCategory: string;
  onUpdate: (category: string) => void;
  compact?: boolean;
  /** 'row' renders a full-width 48px row for detail sheets and phone review cards. */
  variant?: 'pill' | 'row';
  /** A page that already has the list passes it in; otherwise the selector loads it. */
  categories?: string[];
  className?: string;
}

// One request for the whole app: the list is owned by the backend and never changes
// while the app is open, so every selector on the page shares this promise.
let categoriesPromise: Promise<string[]> | null = null;

const loadCategories = (): Promise<string[]> => {
  if (!categoriesPromise) {
    categoriesPromise = categoryAPI
      .getAll()
      .then(response => response.categories ?? [])
      .catch(error => {
        console.error('Failed to load categories:', error);
        // Allow a retry on the next selector that opens.
        categoriesPromise = null;
        return [];
      });
  }
  return categoriesPromise;
};

/**
 * Category picker for a transaction. Opens a bottom sheet with 48px rows on phones,
 * and a popover with small category icons on desktop.
 */
export const SmartCategorySelector: React.FC<SmartCategorySelectorProps> = ({
  transactionId,
  currentCategory,
  onUpdate,
  compact = false,
  variant = 'pill',
  categories: presetCategories,
  className,
}) => {
  const phone = usePhoneLayout();
  const [isOpen, setIsOpen] = useState(false);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = presetCategories && presetCategories.length > 0 ? presetCategories : loaded;

  useEffect(() => {
    let active = true;

    // A page that owns the list hands it down, so no selector has to fetch.
    if (!isOpen || categories.length > 0) {
      return;
    }

    setLoading(true);
    loadCategories().then(list => {
      if (active) {
        setLoaded(list);
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
    // `categories.length` only makes this run again after a failed first load.
  }, [isOpen, categories.length]);

  const handleCategoryChange = async (category: string) => {
    if (category === currentCategory) {
      setIsOpen(false);
      return;
    }

    try {
      setUpdating(true);
      setError(null);
      await transactionAPI.updateCategory(transactionId, category);
      onUpdate(category);
      setIsOpen(false);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not change the category. Try again.');
    } finally {
      setUpdating(false);
    }
  };

  const currentIcon = categoryIcon(currentCategory);
  const CurrentIcon = currentIcon.icon;

  const triggerContent =
    variant === 'row' ? (
      <>
        <IconBadge {...currentIcon} size="sm" />
        <span className="min-w-0 flex-1 truncate text-left text-base font-medium text-ink">
          {updating ? 'Saving…' : currentCategory}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      </>
    ) : (
      <>
        <CurrentIcon
          className="size-3.5 shrink-0"
          style={{ color: `var(--cat-${currentIcon.hue})` }}
          strokeWidth={2}
          aria-hidden
        />
        <span className="truncate">{updating ? 'Saving…' : currentCategory}</span>
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      </>
    );

  const triggerClass =
    variant === 'row'
      ? cn(
          'flex min-h-12 w-full items-center gap-3 rounded-md border border-rule bg-card px-3 py-2 text-ink transition-colors hover:bg-canvas disabled:opacity-50',
          className
        )
      : cn(
          'inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted text-ink transition-colors hover:bg-secondary disabled:opacity-50',
          compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
          className
        );

  if (phone) {
    return (
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetTrigger
          type="button"
          disabled={updating}
          aria-label={`Category: ${currentCategory}`}
          className={triggerClass}
        >
          {triggerContent}
        </SheetTrigger>
        <SheetContent side="bottom" className="gap-0 p-0">
          <SheetHeader className="border-b border-rule px-5 py-4 pr-14">
            <SheetTitle className="text-lg">Category</SheetTitle>
            <SheetDescription className="sr-only">
              Choose a category for this transaction
            </SheetDescription>
          </SheetHeader>

          {error && <p className="px-5 pt-3 text-sm text-negative">{error}</p>}

          <div className="overflow-y-auto px-2 py-2">
            {loading ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">Loading categories…</p>
            ) : categories.length === 0 ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">No categories available</p>
            ) : (
              categories.map(category => {
                const isCurrent = category === currentCategory;
                return (
                  <button
                    type="button"
                    key={category}
                    aria-pressed={isCurrent}
                    onClick={() => handleCategoryChange(category)}
                    className={cn(
                      'flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-base text-ink active:bg-muted',
                      isCurrent && 'bg-primary-tint font-medium text-primary'
                    )}
                  >
                    <IconBadge {...categoryIcon(category)} size="sm" />
                    <span className="min-w-0 flex-1 truncate">{category}</span>
                    {isCurrent && (
                      <Check className="size-4 shrink-0 text-primary" strokeWidth={2} aria-hidden />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        disabled={updating}
        aria-label={`Category: ${currentCategory}`}
        className={triggerClass}
      >
        {triggerContent}
      </PopoverTrigger>

      <PopoverContent align="start" className="w-60 p-1">
        {error && <p className="px-2 py-1.5 text-xs text-negative">{error}</p>}

        {loading ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">Loading categories…</p>
        ) : categories.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">No categories available</p>
        ) : (
          <div className="max-h-64 overflow-y-auto">
            {categories.map(category => {
              const isCurrent = category === currentCategory;

              return (
                <button
                  type="button"
                  key={category}
                  aria-pressed={isCurrent}
                  onClick={() => handleCategoryChange(category)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-ink hover:bg-canvas',
                    isCurrent && 'bg-primary-tint font-medium text-primary'
                  )}
                >
                  <IconBadge
                    {...categoryIcon(category)}
                    size="sm"
                    className="size-6 [&_svg]:size-3.5"
                  />
                  <span className="min-w-0 flex-1 truncate">{category}</span>
                  {isCurrent && (
                    <Check className="size-4 shrink-0 text-primary" strokeWidth={2} aria-hidden />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};
