import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import SidebarLayout from '../components/layout/SidebarLayout';
import caughtUpImage from '@/assets/illustrations/caught-up.svg';
import connectBankImage from '@/assets/illustrations/connect-bank.svg';
import reportsImage from '@/assets/illustrations/reports.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  accountAPI,
  categoryAPI,
  transactionAPI,
  type TransactionBulkChanges,
  type TransactionChanges,
} from '../services/api';
import { AccountHeader } from '../components/transactions/AccountHeader';
import { DesktopTransactionTable } from '../components/transactions/DesktopTransactionTable';
import {
  PhoneTransactionList,
  type PaginationState,
} from '../components/transactions/PhoneTransactionList';
import { ReviewQueue } from '../components/transactions/ReviewQueue';
import { PhoneBulkBar } from '../components/transactions/TransactionBulkBar';
import { TransactionDetail } from '../components/transactions/TransactionDetail';
import {
  DesktopFilterBar,
  PhoneFilterSheet,
  PhoneSearchBar,
  type AccountOption,
} from '../components/transactions/TransactionFilters';
import { offerRule } from '../components/transactions/offerRule';
import {
  dayMonth,
  displayNameOf,
  groupRowsByDay,
  type TransactionRow,
} from '../components/transactions/transaction';
import {
  activeFilterCountOf,
  parseTransactionFilters,
  periodLabelFor,
  toApiParams,
  type DateRange,
  type Tab,
  type TypeFilter,
} from '../components/transactions/transactionFilters';
import { usePhoneLayout } from '../components/transactions/usePhoneLayout';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Figure } from '@/components/shared/Figure';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { onSynced } from '@/lib/freshData';
import { money, moneyWhole, wholeDiff } from '@/lib/money';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const PAGE_SIZE = 50;

interface Summary {
  income: number;
  expenses: number;
  netAmount: number;
  totalTransactions: number;
}

const EMPTY_PAGINATION: PaginationState = {
  currentPage: 1,
  totalPages: 0,
  totalCount: 0,
  hasNext: false,
  hasPrev: false,
};

const withSign = (amount: number, sign: '+' | '−', format = money) =>
  amount === 0 ? format(0) : `${sign}${format(Math.abs(amount))}`;

const segmentedTriggerClass =
  'text-muted-foreground hover:text-ink data-[state=active]:bg-card data-[state=active]:text-ink data-[state=active]:font-semibold data-[state=active]:shadow-xs';

const TransactionsPage: React.FC = () => {
  const phone = usePhoneLayout();
  const [searchParams, setSearchParams] = useSearchParams();
  // Where an account link came from; it survives filter changes, for the back arrow.
  const { state: origin } = useLocation();
  const searchKey = searchParams.toString();
  const reviewing = searchParams.get('review') === '1';

  const filters = useMemo(
    () => parseTransactionFilters(new URLSearchParams(searchKey)),
    [searchKey]
  );

  // Only the live typing buffer lives in local state; every applied filter lives in the address.
  const [searchInput, setSearchInput] = useState(filters.search);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [detailRow, setDetailRow] = useState<TransactionRow | null>(null);

  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [pagination, setPagination] = useState<PaginationState>(EMPTY_PAGINATION);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  /** null until the first answer: a 0 here would say "all caught up" too early. */
  const [reviewCount, setReviewCount] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [categories, setCategories] = useState<string[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);

  const reload = useCallback(() => setRefreshKey(key => key + 1), []);

  // After a background sync the rows change in place, without a loading state.
  const quiet = useRef(false);
  const [syncs, setSyncs] = useState(0);
  useEffect(
    () =>
      onSynced(() => {
        quiet.current = true;
        setSyncs(count => count + 1);
        reload();
      }),
    [reload]
  );

  const updateParams = useCallback(
    (mutate: (next: URLSearchParams) => void, resetPage = true) => {
      setSearchParams(
        previous => {
          const next = new URLSearchParams(previous);
          mutate(next);
          if (resetPage) next.delete('page');
          return next;
        },
        { replace: true, state: origin }
      );
    },
    [setSearchParams, origin]
  );

  const setPage = useCallback(
    (nextPage: number) => {
      updateParams(next => {
        if (nextPage <= 1) next.delete('page');
        else next.set('page', String(nextPage));
      }, false);
      setSelected(new Set());
    },
    [updateParams]
  );

  // Sync the input when navigation (links, Back/Forward, Clear) changes the URL search param.
  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  // Debounce typing into the URL without touching page or selection on mount.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === filters.search) return;

    const timer = setTimeout(() => {
      updateParams(next => {
        if (trimmed) next.set('search', trimmed);
        else next.delete('search');
      });
      setSelected(new Set());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, updateParams]);

  useEffect(() => {
    let active = true;

    categoryAPI
      .getAll()
      .then(response => {
        if (active) setCategories(response.categories ?? []);
      })
      .catch(() => {
        // The selector keeps working with an empty filter list; rows still load.
      });

    accountAPI
      .getAccounts()
      .then(response => {
        if (!active) return;
        setAccounts(
          (response.accounts ?? []).map((account: any) => ({
            id: account.id,
            name: account.name,
            mask: account.mask ?? null,
            institutionName: account.institutionName ?? null,
            type: account.type,
            balance: account.balances?.current ?? 0,
            availableBalance: account.balances?.available ?? null,
            lastSyncAt: account.lastSyncAt ?? null,
            needsLogin: Boolean(account.needsLogin),
          }))
        );
      })
      .catch(() => {
        // Account filtering is a convenience; a failure must not block the list.
      });

    return () => {
      active = false;
    };
  }, [syncs]);

  useEffect(() => {
    let active = true;

    transactionAPI
      .getReviewCount()
      .then(response => {
        if (active) setReviewCount(response.count ?? 0);
      })
      .catch(() => {
        if (active) setReviewCount(0);
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const params = useMemo(() => toApiParams(filters, PAGE_SIZE), [filters]);

  useEffect(() => {
    if (reviewing) return;

    let active = true;

    const fetchTransactions = async () => {
      try {
        if (!quiet.current) setLoading(true);
        quiet.current = false;
        setError(null);
        const response = await transactionAPI.getTransactions(params);
        if (!active) return;
        const nextRows: TransactionRow[] = response.transactions ?? [];
        const nextPagination: PaginationState = response.pagination ?? EMPTY_PAGINATION;
        setRows(nextRows);
        setPagination(nextPagination);
        // A row that left the list must not stay in a bulk edit nobody can see.
        setSelected(previous => {
          const kept = nextRows.filter(row => previous.has(row.id)).map(row => row.id);
          return kept.length === previous.size ? previous : new Set(kept);
        });
        // Reviewing the last page empties it, so step back to the page that is now last.
        if (nextRows.length === 0 && filters.page > 1) {
          setPage(Math.max(1, Math.min(filters.page - 1, nextPagination.totalPages)));
        }
        setSummary(response.summary ?? null);
      } catch (err: any) {
        if (!active) return;
        setError(
          err.response?.data?.error ||
            'Could not load these transactions. Check that the server is running, then try again.'
        );
        setRows([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchTransactions();

    return () => {
      active = false;
    };
  }, [params, filters.page, refreshKey, reviewing, setPage]);

  const selectedIds = useMemo(() => Array.from(selected), [selected]);
  const activeFilterCount = activeFilterCountOf(filters);
  const periodLabel = periodLabelFor(filters);
  const account = accounts.find(option => option.id === filters.accountId);

  const handleCategoryFilter = (value: string) => {
    updateParams(next => {
      if (value === 'all') next.delete('category');
      else next.set('category', value);
    });
    setSelected(new Set());
  };

  const handleAccountFilter = (value: string) => {
    updateParams(next => {
      if (value === 'all') next.delete('account');
      else next.set('account', value);
    });
    setSelected(new Set());
  };

  const handleDateRangeFilter = (value: DateRange) => {
    updateParams(next => {
      next.delete('from');
      next.delete('to');
      if (value === '90') next.delete('range');
      else next.set('range', value);
    });
    setSelected(new Set());
  };

  const handleTypeFilter = (value: TypeFilter) => {
    updateParams(next => {
      if (value === 'all') next.delete('type');
      else next.set('type', value);
    });
    setSelected(new Set());
  };

  const handleTabChange = (value: Tab) => {
    updateParams(next => {
      if (value === 'review') next.set('tab', 'review');
      else next.delete('tab');
    });
    setSelected(new Set());
    setSelectMode(false);
  };

  const clearFilters = () => {
    updateParams(next => {
      for (const key of ['category', 'account', 'type', 'range', 'from', 'to', 'search']) {
        next.delete(key);
      }
    });
    setSearchInput('');
    setSelected(new Set());
  };

  const toggleRow = (id: string) => {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allOnPageSelected = rows.length > 0 && rows.every(row => selected.has(row.id));

  const toggleAllOnPage = () => {
    setSelected(allOnPageSelected ? new Set() : new Set(rows.map(row => row.id)));
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const runBulk = async (changes: TransactionBulkChanges, message: string) => {
    if (selectedIds.length === 0) return;

    try {
      setBusy(true);
      setActionError(null);
      await transactionAPI.bulkUpdate(selectedIds, changes);
      setSelected(new Set());
      setSelectMode(false);
      reload();
    } catch (err: any) {
      setActionError(err.response?.data?.error || `Could not ${message}. Try again.`);
    } finally {
      setBusy(false);
    }
  };

  const undoReviewed = async (ids: string[]) => {
    try {
      await transactionAPI.setReviewed(ids, false);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not undo that. Try again.');
    } finally {
      reload();
    }
  };

  /** Marks rows reviewed, says how many, and offers the way back. */
  const markReviewed = async (findIds: () => string[] | Promise<string[]>) => {
    try {
      setBusy(true);
      setActionError(null);
      const ids = await findIds();
      if (ids.length > 0) {
        await transactionAPI.setReviewed(ids, true);
        toast.success(`${ids.length} transaction${ids.length === 1 ? '' : 's'} marked reviewed`, {
          action: { label: 'Undo', onClick: () => undoReviewed(ids) },
        });
      }
      setSelected(new Set());
      setSelectMode(false);
    } catch (err: any) {
      setActionError(
        err.response?.data?.error || 'Could not mark these transactions as reviewed. Try again.'
      );
    } finally {
      // Also after a failure: an earlier batch may have been saved.
      reload();
      setBusy(false);
    }
  };

  const markSelectedReviewed = () =>
    markReviewed(() => rows.filter(row => selected.has(row.id) && !row.reviewed).map(row => row.id));

  const markPageReviewed = () => markReviewed(() => rows.map(row => row.id));

  const markAllReviewed = () => markReviewed(() => transactionAPI.getUnreviewedIds(params));

  const patchRowState = (id: string, patch: Partial<TransactionRow>) => {
    setRows(previous => previous.map(entry => (entry.id === id ? { ...entry, ...patch } : entry)));
    setDetailRow(previous => (previous && previous.id === id ? { ...previous, ...patch } : previous));
  };

  const toggleReviewed = async (row: TransactionRow) => {
    const nextReviewed = !row.reviewed;
    patchRowState(row.id, { reviewed: nextReviewed });
    try {
      setBusy(true);
      setActionError(null);
      await transactionAPI.update(row.id, { reviewed: nextReviewed });
      reload();
    } catch (err: any) {
      patchRowState(row.id, { reviewed: row.reviewed });
      setActionError(err.response?.data?.error || 'Could not update the review status. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const setFlag = async (row: TransactionRow, changes: TransactionChanges) => {
    patchRowState(row.id, changes);
    try {
      await transactionAPI.update(row.id, changes);
      reload();
    } catch (err: any) {
      patchRowState(row.id, { isTransfer: row.isTransfer, hidden: row.hidden });
      toast.error(err.response?.data?.error || 'Could not save that change. Try again.');
    }
  };

  const changeCategory = (row: TransactionRow, nextCategory: string) => {
    offerRule({
      transactionId: row.id,
      merchant: displayNameOf(row),
      category: nextCategory,
      onApplied: reload,
    });
    // The server also flags a row filed under Transfer, which takes it out of the totals.
    const isTransfer = row.isTransfer || nextCategory === 'Transfer';
    patchRowState(row.id, { primaryCategory: nextCategory, isTransfer });
    if (isTransfer !== row.isTransfer) reload();
  };

  const setNotes = (id: string, notes: string) => {
    patchRowState(id, { notes });
  };

  const dayGroups = useMemo(() => groupRowsByDay(rows), [rows]);

  const guideWords = useMemo(() => {
    const days = rows
      .map(row => row.date)
      .filter(value => !Number.isNaN(new Date(value).getTime()))
      .sort();
    if (days.length === 0) return null;

    const oldest = dayMonth(days[0]);
    const newest = dayMonth(days[days.length - 1]);
    const span = oldest === newest ? oldest : `${oldest} – ${newest}`;
    return pagination.totalPages > 0
      ? `${span} · page ${pagination.currentPage} of ${pagination.totalPages}`
      : span;
  }, [rows, pagination]);

  const filterControlProps = {
    filters,
    categories,
    accounts,
    onCategoryChange: handleCategoryFilter,
    onAccountChange: handleAccountFilter,
    onDateRangeChange: handleDateRangeFilter,
    onTypeChange: handleTypeFilter,
  };

  // Three figures share one line on a phone: cents would make them touch.
  const summaryMoney = phone ? moneyWhole : money;
  const net = phone
    ? wholeDiff(summary?.income ?? 0, summary?.expenses ?? 0)
    : (summary?.netAmount ?? 0);

  const hasFilters = activeFilterCount > 0 || filters.search !== '';
  // With no transactions at all, three $0 figures say nothing.
  const summaryFigures = (
    <div className="md:flex md:items-center md:gap-12" role="group" aria-label="Summary">
      <div className="text-sm font-medium text-muted-foreground max-md:mb-2">{periodLabel}</div>
      <div className="grid grid-cols-3 gap-2 md:flex md:gap-12">
        {loading && !summary ? (
          <>
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </>
        ) : (
          <>
            <Figure label="Income" value={withSign(summary?.income ?? 0, '+', summaryMoney)} tone="positive" />
            <Figure label="Spending" value={withSign(summary?.expenses ?? 0, '−', summaryMoney)} />
            <Figure
              label="Net"
              value={`${net >= 0 ? '+' : '−'}${summaryMoney(Math.abs(net))}`}
              tone={net > 0 ? 'positive' : undefined}
            />
          </>
        )}
      </div>
    </div>
  );

  const summaryCard = !account && (loading || hasFilters || pagination.totalCount > 0) && (
    <div className="sheet p-4 md:px-6 md:py-3">{summaryFigures}</div>
  );

  const reviewActions = filters.tab === 'review' && (rows.length > 0 || Boolean(reviewCount)) && (
    <div className="space-y-2 md:flex md:flex-wrap md:items-center md:gap-2 md:space-y-0">
      <Button asChild className={phone ? 'w-full' : undefined} size={phone ? 'default' : 'sm'}>
        <Link to="/transactions?review=1">Review one by one</Link>
      </Button>
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className={phone ? 'flex-1' : undefined}
            onClick={markPageReviewed}
            disabled={busy || loading}
          >
            Mark all on this page reviewed
          </Button>
          {pagination.totalCount > rows.length && (
            <Button
              variant="outline"
              size="sm"
              className={phone ? 'flex-1' : undefined}
              onClick={markAllReviewed}
              disabled={busy || loading}
            >
              Mark all {pagination.totalCount} reviewed
            </Button>
          )}
        </div>
      )}
    </div>
  );

  const emptyState =
    filters.tab === 'review' && reviewCount === 0 ? (
      <EmptyState
        image={caughtUpImage}
        title="All caught up"
        description="Every transaction is reviewed. New ones appear here after the next sync."
      />
    ) : hasFilters ? (
      <EmptyState
        image={reportsImage}
        title="No transactions match"
        description="Nothing fits these filters and this search together."
      >
        <Button onClick={clearFilters}>Clear filters</Button>
      </EmptyState>
    ) : accounts.length > 0 ? (
      <EmptyState
        image={reportsImage}
        title="No transactions in the last 90 days"
        description="Older ones are still here."
      >
        <Button onClick={() => updateParams(next => next.set('range', 'all'))}>Show all dates</Button>
      </EmptyState>
    ) : (
      <EmptyState
        image={connectBankImage}
        title="No transactions yet"
        description="Connect a bank, or add an account by hand and import its file."
      >
        <Button asChild>
          <Link to="/connections">Connect a bank</Link>
        </Button>
      </EmptyState>
    );

  const listPanel = (
    <div className="space-y-4">
      {phone ? (
        <>
          {reviewActions}
          {summaryCard}
        </>
      ) : (
        <>
          <DesktopFilterBar
            {...filterControlProps}
            searchInput={searchInput}
            onSearchChange={setSearchInput}
            activeFilterCount={activeFilterCount}
            onClearFilters={clearFilters}
          />
          {guideWords && <p className="text-xs text-muted-foreground">{guideWords}</p>}
        </>
      )}

      {actionError && (
        <ErrorBanner
          className="flex"
          message={actionError}
          action="Dismiss"
          onAction={() => setActionError(null)}
        />
      )}

      {phone ? (
        <PhoneTransactionList
          dayGroups={dayGroups}
          rowCount={rows.length}
          pagination={pagination}
          loading={loading}
          error={error}
          emptyState={emptyState}
          hideAccount={Boolean(account)}
          selectMode={selectMode}
          selected={selected}
          allOnPageSelected={allOnPageSelected}
          onEnterSelectMode={() => setSelectMode(true)}
          onToggleAllOnPage={toggleAllOnPage}
          onToggleRow={toggleRow}
          onOpenDetail={setDetailRow}
          onReload={reload}
          onPrevPage={() => setPage(Math.max(1, filters.page - 1))}
          onNextPage={() => setPage(filters.page + 1)}
        />
      ) : (
        <DesktopTransactionTable
          dayGroups={dayGroups}
          rowCount={rows.length}
          pagination={pagination}
          categories={categories}
          loading={loading}
          busy={busy}
          error={error}
          emptyState={emptyState}
          selected={selected}
          allOnPageSelected={allOnPageSelected}
          reviewActions={reviewActions}
          hideAccount={Boolean(account)}
          onToggleAllOnPage={toggleAllOnPage}
          onToggleRow={toggleRow}
          onClearSelection={() => setSelected(new Set())}
          onMarkSelectedReviewed={markSelectedReviewed}
          onBulkChange={runBulk}
          onCategoryChange={changeCategory}
          onNoteChange={setNotes}
          onToggleReviewed={toggleReviewed}
          onOpenDetail={setDetailRow}
          onReload={reload}
          onPrevPage={() => setPage(Math.max(1, filters.page - 1))}
          onNextPage={() => setPage(filters.page + 1)}
        />
      )}
    </div>
  );

  return (
    <SidebarLayout
      title={reviewing ? 'Review' : account?.name ?? 'Transactions'}
      back={
        reviewing
          ? { to: '/transactions', label: 'Back to transactions' }
          : account &&
            (origin?.from === '/overview'
              ? { to: '/overview', label: 'Back to dashboard' }
              : { to: '/net-worth', label: 'Back to accounts' })
      }
    >
      {reviewing ? (
        <ReviewQueue />
      ) : (
        <div className="space-y-4 md:space-y-6">
          {account && <AccountHeader account={account}>{!phone && summaryFigures}</AccountHeader>}
          {phone ? (
            <PhoneSearchBar
              searchInput={searchInput}
              onSearchChange={setSearchInput}
              activeFilterCount={activeFilterCount}
              onOpenFilters={() => setFiltersOpen(true)}
            />
          ) : (
            summaryCard
          )}

          <Tabs value={filters.tab} onValueChange={value => handleTabChange(value as Tab)}>
            <TabsList
              aria-label="Transaction views"
              className={cn(
                phone
                  ? 'grid h-11 w-full grid-cols-2 p-0.5'
                  : 'w-fit'
              )}
            >
              <TabsTrigger value="all" className={segmentedTriggerClass}>
                All
              </TabsTrigger>
              <TabsTrigger value="review" className={segmentedTriggerClass}>
                Needs review{account || reviewCount === null ? '' : ` (${reviewCount})`}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="all" className="mt-4 outline-none">
              {filters.tab === 'all' && listPanel}
            </TabsContent>
            <TabsContent value="review" className="mt-4 outline-none">
              {filters.tab === 'review' && listPanel}
            </TabsContent>
          </Tabs>

          {phone && (
            <PhoneFilterSheet
              {...filterControlProps}
              open={filtersOpen}
              onOpenChange={setFiltersOpen}
              activeFilterCount={activeFilterCount}
              onClearFilters={clearFilters}
              loading={loading}
              totalCount={pagination.totalCount}
            />
          )}

          {phone && selectMode && (
            <PhoneBulkBar
              selectedCount={selectedIds.length}
              categories={categories}
              busy={busy}
              onMarkReviewed={markSelectedReviewed}
              onBulkChange={runBulk}
              onCancel={exitSelectMode}
            />
          )}

          <TransactionDetail
            row={detailRow}
            open={Boolean(detailRow)}
            onOpenChange={open => {
              if (!open) setDetailRow(null);
            }}
            categories={categories}
            busy={busy}
            onCategoryChange={nextCategory => {
              if (detailRow) changeCategory(detailRow, nextCategory);
            }}
            onNoteChange={notes => {
              if (detailRow) setNotes(detailRow.id, notes);
            }}
            onFlag={changes => {
              if (detailRow) setFlag(detailRow, changes);
            }}
            onToggleReviewed={() => {
              if (detailRow) toggleReviewed(detailRow);
            }}
          />
        </div>
      )}
    </SidebarLayout>
  );
};

export default TransactionsPage;
