import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { categoryAPI, transactionAPI, type TransactionChanges } from '../../services/api';
import caughtUpImage from '@/assets/illustrations/caught-up.svg';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { ReviewCard } from './ReviewCard';
import { REVIEW_GRID, TransactionRowView } from './TransactionRowView';
import { RowToggle } from './RowToggle';
import { offerRule } from './offerRule';
import { usePhoneLayout } from './usePhoneLayout';
import { displayNameOf } from './transaction';
import type { TransactionRow } from './transaction';

const PAGE_SIZE = 50;
/** Ask for the next page while there are still this many rows ahead. */
const PREFETCH_AT = 3;
const REVIEW_UNDO_TOAST_ID = 'review-undo';
const LOAD_ERROR =
  'Could not load the review queue. Check that the server is running, then try again.';

interface ReviewQueueProps {
  /** Called when the last card of the queue is answered. */
  onFinished?: () => void;
}

/**
 * The daily habit, one transaction at a time.
 *
 * On a phone each card fills the screen and the track snaps to the next, so
 * "Looks right" is a single tap and swiping either way is free. On a desktop the
 * same queue is the ruled list, moved with J and K and answered with Enter.
 */
export const ReviewQueue: React.FC<ReviewQueueProps> = ({ onFinished }) => {
  const phone = usePhoneLayout();

  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [editingNote, setEditingNote] = useState<string | null>(null);

  /** The card the reader is on; null means the first one. */
  const [cursorId, setCursorId] = useState<string | null>(null);
  const rowRefs = useRef<Array<HTMLElement | null>>([]);
  /** Rows answered here: a list request already on its way may still bring them back. */
  const answeredIds = useRef<Set<string>>(new Set());
  const [fetching, setFetching] = useState(false);

  const found = cursorId ? rows.findIndex(row => row.id === cursorId) : 0;
  const index = found < 0 ? 0 : found;
  const current = rows[index] ?? null;

  useEffect(() => {
    let active = true;
    categoryAPI
      .getAll()
      .then(response => {
        if (active) setCategories(response.categories ?? []);
      })
      .catch(() => {
        // The selector loads its own list if the page could not preload one.
      });
    return () => {
      active = false;
    };
  }, []);

  /**
   * Answered rows leave the server's list, so "page 2" moves while the reader works. The rows
   * still held here are the ones that remain in it, so their number is where to read on from.
   */
  const fetchFrom = async (held: TransactionRow[], isActive: () => boolean) => {
    const response = await transactionAPI.getTransactions({
      reviewed: false,
      page: Math.floor(held.length / PAGE_SIZE) + 1,
      limit: PAGE_SIZE,
    });
    if (!isActive()) return;

    const received: TransactionRow[] = response.transactions ?? [];
    const open = received.filter(row => !answeredIds.current.has(row.id));
    const remaining = (response.pagination?.totalCount ?? received.length) - (received.length - open.length);
    const known = new Set(held.map(row => row.id));
    const added = open.filter(row => !known.has(row.id));

    // A row answered while this request ran is already gone from `previous`.
    setRows(previous => [...previous, ...added.filter(row => !previous.some(seen => seen.id === row.id))]);
    // Rows answered meanwhile no longer count as held. Guessing high only costs one more request.
    const stillHeld = held.filter(row => !answeredIds.current.has(row.id)).length;
    setHasMore(added.length > 0 && remaining > stillHeld + added.length);
    return remaining;
  };

  // The first rows, and again after a reload.
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const remaining = await fetchFrom([], () => active);
        if (active) setTotal(remaining ?? 0);
      } catch (err: any) {
        if (active) setError(err.response?.data?.error || LOAD_ERROR);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [reloadKey]);

  // More rows arrive while the reader is still a few cards away from the end.
  const generation = useRef(0);
  useEffect(() => {
    if (loading || error || !hasMore || fetching) return;
    if (index < rows.length - PREFETCH_AT) return;

    const started = generation.current;
    const isActive = () => started === generation.current;
    setFetching(true);
    fetchFrom(rows, isActive)
      .catch((err: any) => {
        if (isActive()) setError(err.response?.data?.error || LOAD_ERROR);
      })
      .finally(() => {
        if (isActive()) setFetching(false);
      });
  });

  const showRow = (at: number) => {
    const node = rowRefs.current[at];
    if (!node || typeof node.scrollIntoView !== 'function') return;
    try {
      node.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    } catch {
      // An engine without options support leaves the track where it already is.
    }
  };

  // Bring the cursor row into view whenever it moves.
  useEffect(() => {
    if (cursorId) showRow(index);
  }, [cursorId, index]);

  const reload = useCallback(() => {
    generation.current += 1;
    answeredIds.current = new Set();
    setError(null);
    setRows([]);
    setTotal(0);
    setAnswered(0);
    setCursorId(null);
    setHasMore(false);
    setFetching(false);
    setLoading(true);
    setReloadKey(key => key + 1);
  }, []);

  /** The row after `at`, or the one before at the very end, so the track never goes blank. */
  const nextAfter = (at: number) => rows[at + 1]?.id ?? rows[at - 1]?.id ?? null;

  /** Moves on without saving anything. */
  const skip = (row: TransactionRow) => {
    const next = nextAfter(rows.findIndex(entry => entry.id === row.id));
    setCursorId(next);
    // After a swipe the cursor can already be on this row, and then the effect does not run.
    showRow(rows.findIndex(entry => entry.id === next));
    setAnswered(value => value + 1);
  };

  const undoConfirm = async (row: TransactionRow, at: number) => {
    try {
      await transactionAPI.update(row.id, { reviewed: false });
      answeredIds.current.delete(row.id);
      setRows(previous => {
        if (previous.some(entry => entry.id === row.id)) return previous;
        const insertAt = Math.min(at, previous.length);
        const next = [...previous];
        next.splice(insertAt, 0, { ...row, reviewed: false });
        return next;
      });
      setCursorId(row.id);
      setAnswered(value => Math.max(0, value - 1));
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Could not undo that. Try again.', {
        id: REVIEW_UNDO_TOAST_ID,
        position: phone ? 'top-center' : undefined,
        style: phone ? { marginTop: '3rem' } : undefined,
      });
    }
  };

  const confirm = async (row: TransactionRow) => {
    if (busy) return;
    const at = Math.max(rows.findIndex(entry => entry.id === row.id), 0);
    try {
      setBusy(true);
      setActionError(null);
      answeredIds.current.add(row.id);
      await transactionAPI.update(row.id, { reviewed: true });
      setRows(previous => previous.filter(entry => entry.id !== row.id));
      setCursorId(nextAfter(at));
      setAnswered(value => value + 1);
      toast(`${displayNameOf(row)} marked reviewed`, {
        id: REVIEW_UNDO_TOAST_ID,
        position: phone ? 'top-center' : undefined,
        style: phone ? { marginTop: '3rem' } : undefined,
        action: {
          label: 'Undo',
          onClick: () => undoConfirm(row, at),
        },
      });
      if (rows.length === 1 && !hasMore) onFinished?.();
    } catch (err: any) {
      answeredIds.current.delete(row.id);
      setActionError(err.response?.data?.error || 'Could not mark this reviewed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  /** Transfer and hide are switches, not a form: the card shows the new state at once. */
  const setFlag = async (row: TransactionRow, changes: TransactionChanges) => {
    setRows(previous => previous.map(entry => (entry.id === row.id ? { ...entry, ...changes } : entry)));
    try {
      await transactionAPI.update(row.id, changes);
    } catch (err: any) {
      setRows(previous => previous.map(entry => (entry.id === row.id ? row : entry)));
      toast.error(err.response?.data?.error || 'Could not save that change. Try again.');
    }
  };

  const changeCategory = (row: TransactionRow, category: string) => {
    setRows(previous =>
      previous.map(entry =>
        entry.id === row.id
          ? { ...entry, primaryCategory: category, isTransfer: entry.isTransfer || category === 'Transfer' }
          : entry
      )
    );
    offerRule({ transactionId: row.id, merchant: displayNameOf(row), category, onApplied: reload });
  };

  const setNote = (id: string, notes: string) =>
    setRows(previous => previous.map(entry => (entry.id === id ? { ...entry, notes } : entry)));

  // J and K move the cursor, Enter answers the row under it. Typing ignores all three.
  // No dependency array: the handler reads the freshest rows and cursor on every render.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) {
        return;
      }

      if (event.key === 'j' || event.key === 'J') {
        event.preventDefault();
        setCursorId(rows[Math.min(index + 1, rows.length - 1)]?.id ?? null);
      } else if (event.key === 'k' || event.key === 'K') {
        event.preventDefault();
        setCursorId(rows[Math.max(index - 1, 0)]?.id ?? null);
      } else if (event.key === 'Enter') {
        // A focused control already answers its own Enter.
        if (target instanceof HTMLElement && target.closest('button, a, [role="switch"], [role="combobox"]')) {
          return;
        }
        if (!current) return;
        event.preventDefault();
        confirm(current);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const caughtUp = !loading && !error && rows.length === 0;
  const progress = useMemo(() => {
    if (total === 0) return 'Loading the queue…';
    return `${Math.min(answered + 1, total)} of ${total}`;
  }, [answered, total]);
  const progressPercent = total > 0 ? Math.min(100, Math.round((Math.min(answered + 1, total) / total) * 100)) : 0;

  if (loading || (rows.length === 0 && hasMore && !error)) {
    return (
      <div className="sheet space-y-4 p-5" aria-busy="true" aria-label="Loading the review queue">
        <Skeleton className="h-6 w-2/5" />
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  if (error) {
    return <ErrorBanner className="flex" message={error} onAction={reload} />;
  }

  if (caughtUp) {
    return (
      <EmptyState
        className="sheet"
        image={caughtUpImage}
        title="All caught up"
        description="Every transaction is reviewed. New ones appear here after the next sync."
      >
        <Button asChild>
          <Link to="/overview">Go to dashboard</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/transactions">See transactions</Link>
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium tabular-nums text-muted-foreground" aria-live="polite">
            {progress}
          </p>
          {!phone && (
            <div className="flex items-center gap-3">
              <p className="text-xs text-muted-foreground">J and K move · Enter marks</p>
              <Button asChild variant="ghost" size="sm">
                <Link to="/transactions">Done</Link>
              </Button>
            </div>
          )}
        </div>
        {phone && <Progress value={progressPercent} className="h-1.5 bg-muted" aria-label="Review progress" />}
      </div>

      {actionError && (
        <ErrorBanner className="flex" message={actionError} action="Dismiss" onAction={() => setActionError(null)} />
      )}

      <div className="sheet overflow-hidden">
        {!phone && (
          <div
            aria-hidden
            className={cn('hidden items-center gap-x-3 border-b border-rule px-4 py-2 md:grid lg:gap-x-4', REVIEW_GRID)}
          >
            <span />
            <span className="col-label">Date</span>
            <span className="col-label">Description</span>
            <span className="col-label hidden lg:block">Account</span>
            <span className="col-label">Category</span>
            <span className="col-label text-right">Amount</span>
            <span />
          </div>
        )}

        <div
          role="list"
          aria-label="Transactions to review"
          className={cn(
            phone ? 'flex w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain' : 'block'
          )}
        >
          {rows.map((row, rowIndex) => {
            const isCurrent = rowIndex === index;
            const attach = (node: HTMLElement | null) => {
              rowRefs.current[rowIndex] = node;
            };

            if (phone) {
              return (
                <ReviewCard
                  key={row.id}
                  refCallback={attach}
                  row={row}
                  categories={categories}
                  busy={busy}
                  editingNote={editingNote === row.id}
                  onEditingNote={open => setEditingNote(open ? row.id : null)}
                  onCategoryChange={category => changeCategory(row, category)}
                  onNoteChange={notes => setNote(row.id, notes)}
                  onFlag={changes => setFlag(row, changes)}
                  onConfirm={() => confirm(row)}
                  onSkip={() => skip(row)}
                />
              );
            }

            return (
              <div className="row-line last:border-b-0" key={row.id} ref={attach}>
                <TransactionRowView
                  row={row}
                  categories={categories}
                  showDate
                  active={isCurrent}
                  onActivate={() => setCursorId(row.id)}
                  onCategoryChange={category => changeCategory(row, category)}
                  onNoteChange={notes => setNote(row.id, notes)}
                  detail={
                    <div className="flex flex-wrap items-center gap-2">
                      <RowToggle
                        label="Transfer"
                        checked={row.isTransfer}
                        onChange={checked => setFlag(row, { isTransfer: checked })}
                      />
                      <RowToggle
                        label="Hide from totals"
                        checked={row.hidden}
                        onChange={checked => setFlag(row, { hidden: checked })}
                      />
                      <Button size="xs" variant="ghost" onClick={() => skip(row)} disabled={busy}>
                        Skip
                      </Button>
                    </div>
                  }
                  action={
                    <Button
                      size="sm"
                      variant={isCurrent ? 'default' : 'outline'}
                      onClick={() => confirm(row)}
                      disabled={busy}
                    >
                      Looks right
                    </Button>
                  }
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default ReviewQueue;
