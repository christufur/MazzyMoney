import React from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  customRangeLabel,
  type DateRange,
  type TransactionFiltersState,
  type TypeFilter,
} from './transactionFilters';
import type { BalanceSource } from '@/lib/balance';

export interface AccountOption extends BalanceSource {
  id: string;
  name: string;
  mask: string | null;
  institutionName: string | null;
}

export interface FilterControlsProps {
  filters: TransactionFiltersState;
  categories: string[];
  accounts: AccountOption[];
  onCategoryChange: (value: string) => void;
  onAccountChange: (value: string) => void;
  onDateRangeChange: (value: DateRange) => void;
  onTypeChange: (value: TypeFilter) => void;
}

const FilterSelects: React.FC<FilterControlsProps & { stacked: boolean }> = ({
  filters,
  categories,
  accounts,
  onCategoryChange,
  onAccountChange,
  onDateRangeChange,
  onTypeChange,
  stacked,
}) => {
  const customLabel = customRangeLabel(filters.from, filters.to);
  const dateSelectValue = customLabel ? 'custom' : filters.dateRange;

  return (
    <>
      <div className={stacked ? 'space-y-1.5' : undefined}>
        {stacked && <Label htmlFor="filter-category">Category</Label>}
        <Select value={filters.category} onValueChange={onCategoryChange}>
          <SelectTrigger
            id={stacked ? 'filter-category' : undefined}
            size="sm"
            aria-label="Category"
            className={stacked ? 'w-full' : 'w-40'}
          >
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map(name => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className={stacked ? 'space-y-1.5' : undefined}>
        {stacked && <Label htmlFor="filter-account">Account</Label>}
        <Select value={filters.accountId} onValueChange={onAccountChange}>
          <SelectTrigger
            id={stacked ? 'filter-account' : undefined}
            size="sm"
            aria-label="Account"
            className={stacked ? 'w-full' : 'w-44'}
          >
            <SelectValue placeholder="All accounts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All accounts</SelectItem>
            {accounts.map(account => (
              <SelectItem key={account.id} value={account.id}>
                {account.name}
                {account.mask ? ` ••${account.mask}` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className={stacked ? 'space-y-1.5' : undefined}>
        {stacked && <Label htmlFor="filter-date-range">Date range</Label>}
        <Select
          value={dateSelectValue}
          onValueChange={value => {
            if (value !== 'custom') onDateRangeChange(value as DateRange);
          }}
        >
          <SelectTrigger
            id={stacked ? 'filter-date-range' : undefined}
            size="sm"
            aria-label="Date range"
            className={stacked ? 'w-full' : 'w-40'}
          >
            <SelectValue placeholder="Last 90 days" />
          </SelectTrigger>
          <SelectContent>
            {customLabel && <SelectItem value="custom">{customLabel}</SelectItem>}
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
            <SelectItem value="365">Last 365 days</SelectItem>
            <SelectItem value="all">All time</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className={stacked ? 'space-y-1.5' : undefined}>
        {stacked && <Label htmlFor="filter-type">Type</Label>}
        <Select value={filters.type} onValueChange={value => onTypeChange(value as TypeFilter)}>
          <SelectTrigger
            id={stacked ? 'filter-type' : undefined}
            size="sm"
            aria-label="Type"
            className={stacked ? 'w-full' : 'w-32'}
          >
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="income">Income</SelectItem>
            <SelectItem value="expense">Expense</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </>
  );
};

interface DesktopFilterBarProps extends FilterControlsProps {
  searchInput: string;
  onSearchChange: (value: string) => void;
  activeFilterCount: number;
  onClearFilters: () => void;
}

export const DesktopFilterBar: React.FC<DesktopFilterBarProps> = ({
  searchInput,
  onSearchChange,
  activeFilterCount,
  onClearFilters,
  ...selectProps
}) => (
  <div className="flex flex-wrap items-center gap-2">
    <div className="relative min-w-52 flex-1 md:max-w-xs">
      <Search
        aria-hidden
        strokeWidth={1.75}
        className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label="Search transactions"
        value={searchInput}
        onChange={event => onSearchChange(event.target.value)}
        placeholder="Search name, merchant, or notes"
        className="w-full pl-8"
      />
    </div>

    <FilterSelects {...selectProps} stacked={false} />

    {activeFilterCount > 0 && (
      <Button variant="ghost" size="sm" onClick={onClearFilters}>
        Clear filters
      </Button>
    )}
  </div>
);

interface PhoneSearchBarProps {
  searchInput: string;
  onSearchChange: (value: string) => void;
  activeFilterCount: number;
  onOpenFilters: () => void;
}

export const PhoneSearchBar: React.FC<PhoneSearchBarProps> = ({
  searchInput,
  onSearchChange,
  activeFilterCount,
  onOpenFilters,
}) => (
  <div className="flex items-center gap-2">
    <div className="relative min-w-0 flex-1">
      <Search
        aria-hidden
        strokeWidth={1.75}
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label="Search transactions"
        value={searchInput}
        onChange={event => onSearchChange(event.target.value)}
        placeholder="Search transactions"
        className="w-full pl-9"
      />
    </div>

    <Button
      variant="outline"
      onClick={onOpenFilters}
      className="shrink-0 gap-1.5"
    >
      <SlidersHorizontal className="size-4" aria-hidden />
      <span>Filters</span>
      {activeFilterCount > 0 && (
        <>
          {' '}
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold leading-5 text-primary-foreground">
            {activeFilterCount}
          </span>{' '}
          <span className="sr-only">active</span>
        </>
      )}
    </Button>
  </div>
);

interface PhoneFilterSheetProps extends FilterControlsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeFilterCount: number;
  onClearFilters: () => void;
  loading: boolean;
  totalCount: number;
}

export const PhoneFilterSheet: React.FC<PhoneFilterSheetProps> = ({
  open,
  onOpenChange,
  activeFilterCount,
  onClearFilters,
  loading,
  totalCount,
  ...selectProps
}) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="bottom" className="gap-0 p-0">
      <SheetHeader className="border-b border-rule px-5 py-4 pr-14">
        <SheetTitle className="text-lg">Filters</SheetTitle>
        <SheetDescription className="sr-only">
          Filter transactions by category, account, date range, or type
        </SheetDescription>
      </SheetHeader>

      <div className="space-y-4 overflow-y-auto px-5 py-4">
        <FilterSelects {...selectProps} stacked />
      </div>

      <SheetFooter className="flex-row border-t border-rule px-5 py-4">
        <Button
          variant="outline"
          className="flex-1"
          disabled={activeFilterCount === 0}
          onClick={onClearFilters}
        >
          Clear filters
        </Button>
        <Button className="flex-1" onClick={() => onOpenChange(false)}>
          {loading
            ? 'Show transactions'
            : `Show ${totalCount} transaction${totalCount === 1 ? '' : 's'}`}
        </Button>
      </SheetFooter>
    </SheetContent>
  </Sheet>
);
