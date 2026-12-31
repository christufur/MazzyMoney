import React, { useCallback, useEffect, useState } from 'react';
import { Landmark, RefreshCw } from 'lucide-react';
import SidebarLayout from '../components/layout/SidebarLayout';
import { PlaidLink } from '../components/plaid/PlaidLink';
import ManualAccounts from '../components/accounts/ManualAccounts';
import { plaidAPI } from '../services/api';
import type { PlaidItem, PlaidItemStatus, PlaidItemsResponse } from '../services/api';
import connectBankImage from '@/assets/illustrations/connect-bank.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { IconBadge } from '@/components/shared/IconBadge';
import { LogoBadge } from '@/components/shared/LogoBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { accountIcon } from '@/lib/category';
import { cn } from '@/lib/utils';

const POLL_INTERVAL_MS = 5000;

const statusLabels: Record<PlaidItemStatus, string> = {
  ACTIVE: 'Connected',
  SYNCING: 'Syncing',
  LOGIN_REQUIRED: 'Login needed',
  ERROR: 'Error',
};

/** A status is a word first, a dot second: color never carries it alone. */
const StatusTag: React.FC<{ status: PlaidItemStatus }> = ({ status }) => {
  if (status === 'SYNCING') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <RefreshCw className="size-3.5 animate-spin" strokeWidth={1.75} aria-hidden />
        {statusLabels.SYNCING}
      </span>
    );
  }

  const needsCare = status === 'LOGIN_REQUIRED' || status === 'ERROR';

  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm', needsCare ? 'text-negative' : 'text-ink')}>
      <span
        aria-hidden
        className={cn('size-1.5 shrink-0 rounded-full', needsCare ? 'bg-negative' : 'bg-positive')}
      />
      {statusLabels[status] ?? status}
    </span>
  );
};

const formatLastSync = (lastSyncAt: string | null) => {
  if (!lastSyncAt) return 'Not synced yet';
  const date = new Date(lastSyncAt);
  if (Number.isNaN(date.getTime())) return 'Not synced yet';
  return `Last sync ${date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })}`;
};

const formatMask = (mask: string | null) => (mask ? `••${mask}` : '');

const formatSubtype = (subtype: string) =>
  subtype && subtype !== 'unknown' ? subtype.replace(/_/g, ' ') : 'account';

const errorMessage = (err: any, fallback: string) => {
  const serverError = err?.response?.data?.error;
  return typeof serverError === 'string' && serverError.trim() ? serverError : fallback;
};

const ConnectionsPage: React.FC = () => {
  const [data, setData] = useState<PlaidItemsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  // The bank whose Remove dialog is open; null keeps the dialog closed.
  const [removeTarget, setRemoveTarget] = useState<PlaidItem | null>(null);
  // A failed removal stays in the dialog with the buttons, not on the page behind it.
  const [removeError, setRemoveError] = useState<string | null>(null);

  const fetchItems = useCallback(async (options: { silent?: boolean } = {}) => {
    try {
      setError(null);
      const response = await plaidAPI.getItems();
      setData(response);
    } catch (err: any) {
      console.error('Error fetching connected banks:', err);
      setError(errorMessage(err, 'Could not load your banks. Try again.'));
    } finally {
      // Only the first load shows the skeleton; a refresh keeps the cards in place.
      if (!options.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // Poll while a bank is syncing, and stop as soon as none is.
  const hasSyncingItem = Boolean(data?.items.some((item) => item.status === 'SYNCING'));

  useEffect(() => {
    if (!hasSyncingItem) {
      return;
    }

    const timer = setInterval(() => {
      fetchItems({ silent: true });
    }, POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [hasSyncingItem, fetchItems]);

  const handleRemove = async (item: PlaidItem) => {
    try {
      setRemovingId(item.id);
      setRemoveError(null);
      await plaidAPI.removeItem(item.id);
      setRemoveTarget(null);
      await fetchItems();
    } catch (err: any) {
      console.error('Remove bank error:', err);
      setRemoveError(errorMessage(err, `Could not remove ${item.institutionName}. Try again.`));
    } finally {
      setRemovingId(null);
    }
  };

  const items = data?.items ?? [];
  const used = data?.used ?? 0;
  const limit = data?.limit ?? 10;
  const yours = items.length;
  const atLimit = used >= limit;
  const progressPercent = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;

  const addBankButton = (
    <PlaidLink
      onSuccess={() => fetchItems()}
      buttonText="Add bank"
      disabled={atLimit}
      className="w-full sm:w-auto"
    />
  );

  return (
    <SidebarLayout title="Connections">
      <div className="space-y-4 md:space-y-6">
        {error && <ErrorBanner message={error} onAction={() => fetchItems()} />}

        <section aria-label="Bank connections" className="sheet p-4 md:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="section-label">Bank connections</h2>
            {!(loading && !data) && (
              <span className="text-sm font-semibold tabular-nums whitespace-nowrap text-ink">
                {used} of {limit} used
              </span>
            )}
          </div>

          {loading && !data ? (
            <div className="mt-3 space-y-2.5">
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-11 w-full sm:w-40" />
            </div>
          ) : (
            <>
              <div
                role="progressbar"
                aria-label="Bank connections used"
                aria-valuenow={used}
                aria-valuemin={0}
                aria-valuemax={limit}
                className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn('h-2 rounded-full', atLimit ? 'bg-negative' : 'bg-primary')}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {used > yours && (
                <p className="mt-2.5 text-sm text-muted-foreground">
                  {yours || 'None'} of these {yours === 1 ? 'is' : 'are'} yours.
                </p>
              )}
              {atLimit && (
                <p className="mt-2 text-sm text-negative">
                  All {limit} bank connections are in use. Remove one before adding another.
                </p>
              )}
              {/* The empty state below carries the button when there is nothing to add to. */}
              {items.length > 0 && <div className="mt-4">{addBankButton}</div>}
            </>
          )}
        </section>

        <section aria-label="Banks" className="space-y-3">
          <h2 className="section-label">Banks</h2>
          {loading ? (
            <div className="space-y-4" aria-busy="true">
              <span className="sr-only">Loading connections</span>
              {[0, 1].map((key) => (
                <div key={key} className="sheet p-4 md:p-6">
                  <Skeleton className="h-11 w-56" />
                  <Skeleton className="mt-4 h-52 w-full" />
                </div>
              ))}
            </div>
          ) : !data ? null : items.length === 0 ? (
            <EmptyState
              className="sheet"
              image={connectBankImage}
              title="No banks connected yet"
              description="Connect a bank to see its accounts, balances, and transactions here."
            >
              {addBankButton}
            </EmptyState>
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  role="region"
                  aria-label={item.institutionName}
                  className="sheet p-4 md:p-6"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <LogoBadge kind="institution" name={item.institutionName} icon={Landmark} hue="blue" />
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-2 break-words text-base font-semibold leading-snug text-ink">
                          {item.institutionName}
                        </h3>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm">
                          <StatusTag status={item.status} />
                          <span className="text-muted-foreground">
                            {formatLastSync(item.lastSyncAt)}
                          </span>
                        </p>
                        {item.status === 'ERROR' && item.lastError && (
                          <p className="mt-1 text-xs text-muted-foreground">{item.lastError}</p>
                        )}
                      </div>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-ink"
                      onClick={() => {
                        setRemoveError(null);
                        setRemoveTarget(item);
                      }}
                      disabled={removingId === item.id}
                    >
                      {removingId === item.id ? 'Removing…' : 'Remove'}
                    </Button>
                  </div>

                  {/* Update mode: reconnect the existing Item instead of using another free place. */}
                  {item.status === 'LOGIN_REQUIRED' && (
                    <div className="mt-3">
                      <PlaidLink
                        itemId={item.id}
                        buttonText="Reconnect"
                        variant="primary"
                        size="sm"
                        className="w-full sm:w-auto"
                        onSuccess={() => fetchItems()}
                      />
                    </div>
                  )}

                  {item.accounts.length > 0 && (
                    <ul className="mt-4 border-t border-rule">
                      {item.accounts.map((account) => (
                        <li
                          key={account.id}
                          className="row-line flex items-center gap-3 py-3 last:border-b-0"
                        >
                          <IconBadge {...accountIcon(account.type)} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p
                              className="truncate text-base font-medium text-ink"
                              title={account.name}
                            >
                              {account.name}
                            </p>
                            <p className="text-xs text-muted-foreground first-letter:uppercase">
                              {formatSubtype(account.subtype)}
                            </p>
                          </div>
                          {account.mask && (
                            <span className="shrink-0 text-sm tabular-nums whitespace-nowrap text-muted-foreground">
                              {formatMask(account.mask)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <ManualAccounts />
      </div>

      <AlertDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRemoveTarget(null);
            setRemoveError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeTarget?.institutionName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its accounts and transactions will be deleted from Mazzy Money.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {removeError && (
            <p role="alert" className="text-sm text-negative">
              {removeError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(removingId)}>Keep bank</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={Boolean(removingId)}
              onClick={(event) => {
                // Keep the dialog open while the request runs; the list reloads first.
                event.preventDefault();
                if (removeTarget) handleRemove(removeTarget);
              }}
            >
              {removingId ? 'Removing…' : 'Remove bank'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarLayout>
  );
};

export default ConnectionsPage;
