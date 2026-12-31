import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { moneyWhole } from '@/lib/money';
import { historyChange, realHistory } from '@/lib/networth';
import type { NetWorthPoint, NetWorthResponse } from '@/services/api';

interface NetWorthCardProps {
  loading: boolean;
  netWorth: NetWorthResponse | null;
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

const NetWorthSparkline: React.FC<{ points: NetWorthPoint[] }> = ({ points }) => {
  if (points.length < 2) return null;
  const width = 120;
  const height = 40;
  const pad = 3;
  const values = points.map((p) => p.netWorth);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const coords = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = span === 0 ? height / 2 : height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-10 w-28 shrink-0" aria-hidden="true">
      <polyline
        points={coords}
        fill="none"
        stroke="var(--positive)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const NetWorthCard: React.FC<NetWorthCardProps> = ({ loading, netWorth }) => {
  const history = useMemo(() => (netWorth ? realHistory(netWorth.points) : []), [netWorth]);
  const change = useMemo(() => historyChange(history), [history]);

  if (loading) {
    return (
      <div className="sheet order-5 p-4 md:p-6">
        <Skeleton className="h-5 w-24" />
        <div className="mt-3 flex items-end justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-4 w-36" />
          </div>
          <Skeleton className="h-10 w-28" />
        </div>
      </div>
    );
  }

  if (!netWorth || history.length === 0) return null;

  return (
    <Link
      to="/net-worth"
      className="sheet order-5 block p-4 transition-colors hover:border-input md:p-6"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="section-label">Net worth</h2>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </div>
      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-figure font-semibold tabular-nums text-ink">
            {moneyWhole(netWorth.current.netWorth)}
          </div>
          {change && (
            <p className="mt-1 text-sm tabular-nums">
              <span className={change.amount >= 0 ? 'font-medium text-positive-ink' : 'text-ink'}>
                {change.amount >= 0 ? '+' : '−'}
                {moneyWhole(Math.abs(change.amount))}
              </span>{' '}
              <span className="text-muted-foreground">since {shortDate(history[0].date)}</span>
            </p>
          )}
        </div>
        <NetWorthSparkline points={history} />
      </div>
    </Link>
  );
};
