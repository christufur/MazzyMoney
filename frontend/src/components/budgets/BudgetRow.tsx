import React from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bell, ChevronDown, Pencil, ReceiptText, Trash2 } from 'lucide-react';
import type { Budget, BudgetAlert } from '@/services/api';
import { IconBadge } from '@/components/shared/IconBadge';
import { Button } from '@/components/ui/button';
import { categoryIcon } from '@/lib/category';
import { money, moneyWhole, rangeFor, wholeDiff } from '@/lib/money';
import { transactionsLink } from '@/lib/transactionsLink';
import { cn } from '@/lib/utils';

const shortMonth = (month: string): string => {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
  });
};

const rolloverLabel = (rolloverIn: number) =>
  rolloverIn >= 0
    ? `includes ${money(rolloverIn)} rolled over`
    : `includes −${money(Math.abs(rolloverIn))} overspent last month`;

export interface BudgetRowProps {
  budget: Budget;
  month: string;
  expanded: boolean;
  chartMax: number;
  alerts: BudgetAlert[];
  busy: boolean;
  formatMonth: (month: string) => string;
  onToggle: () => void;
  onEdit: () => void;
  onAlerts: () => void;
  onDelete: () => void;
}

export const BudgetRow: React.FC<BudgetRowProps> = ({
  budget,
  month,
  expanded,
  chartMax,
  alerts,
  busy,
  formatMonth,
  onToggle,
  onEdit,
  onAlerts,
  onDelete,
}) => {
  const over = budget.spent > budget.available;
  const pct =
    budget.available > 0
      ? Math.min(100, (budget.spent / budget.available) * 100)
      : budget.spent > 0
        ? 100
        : 0;
  const points = (budget.history ?? []).map((point) => ({ ...point, label: shortMonth(point.month) }));
  const { dateFrom, dateTo } = rangeFor(month);
  const transactionsHref = transactionsLink({ category: budget.category, from: dateFrom, to: dateTo });

  return (
    <li
      data-testid={`budget-card-${budget.id}`}
      className={cn('row-line last:border-b-0', busy && 'opacity-60')}
    >
      <button
        type="button"
        data-testid={`budget-row-${budget.id}`}
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={`budget-detail-${budget.id}`}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2.5 px-4 py-3.5 text-left -outline-offset-2 transition-colors hover:bg-canvas/70 md:grid-cols-[14rem_minmax(0,1fr)_8.5rem_auto] md:gap-x-5 md:px-6 md:py-4 lg:grid-cols-[16.5rem_minmax(0,1fr)_9rem_auto]"
      >
        <span className="flex min-w-0 items-center gap-3">
          <IconBadge {...categoryIcon(budget.category)} />
          <span className="min-w-0">
            <span className="block truncate text-base font-medium text-ink">{budget.category}</span>
            {budget.name !== budget.category && (
              <span className="block truncate text-xs text-muted-foreground">{budget.name}</span>
            )}
            {budget.rolloverIn !== 0 && (
              <span data-testid={`rollover-${budget.id}`} className="block text-xs text-muted-foreground">
                {rolloverLabel(budget.rolloverIn)}
              </span>
            )}
          </span>
        </span>

        <span
          className="order-4 col-span-3 h-2 w-full overflow-hidden rounded-full bg-muted md:order-none md:col-span-1"
          aria-hidden
        >
          <span
            className={cn(
              'block h-full rounded-full',
              over ? 'bg-negative' : 'bg-positive'
            )}
            style={{ width: `${pct}%` }}
          />
        </span>

        <span className="shrink-0 text-right tabular-nums whitespace-nowrap">
          <span className={cn('block text-base font-semibold', over ? 'text-negative' : 'text-ink')}>
            {moneyWhole(Math.abs(wholeDiff(budget.available, budget.spent)))} {over ? 'over' : 'left'}
          </span>
          <span className="block text-xs text-muted-foreground">
            {moneyWhole(budget.spent)} of {moneyWhole(budget.available)}
          </span>
        </span>

        <ChevronDown
          aria-hidden
          strokeWidth={1.75}
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform duration-200',
            expanded && 'rotate-180'
          )}
        />
      </button>

      {expanded && (
        <div id={`budget-detail-${budget.id}`} className="px-4 pb-4 pt-2 md:px-6 md:pb-5">
          <p className="mb-2 text-xs text-muted-foreground">
            Last 6 months of spending. The dashed line shows your monthly budget.
          </p>
          <div className="h-36" data-testid={`history-${budget.id}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={points} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                />
                <YAxis
                  domain={[0, chartMax]}
                  ticks={[0, Math.round(chartMax / 2), chartMax]}
                  width={56}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(value) => moneyWhole(Number(value))}
                />
                <Tooltip
                  formatter={(value) => money(Number(value))}
                  labelFormatter={(_label, payload) => {
                    const month = (payload?.[0]?.payload as { month?: string } | undefined)?.month;
                    return month ? formatMonth(month) : '';
                  }}
                  contentStyle={{
                    background: 'var(--card)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    boxShadow: 'var(--shadow-md)',
                    fontSize: '12px',
                    color: 'var(--foreground)',
                  }}
                  labelStyle={{ color: 'var(--muted-foreground)', marginBottom: '2px' }}
                  cursor={{ fill: 'var(--muted)' }}
                />
                <ReferenceLine y={budget.budgeted} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
                <Bar
                  dataKey="spent"
                  name="Spent"
                  maxBarSize={24}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  {points.map((point) => (
                    <Cell
                      key={point.month}
                      fill={point.spent > point.budgeted ? 'var(--negative)' : 'var(--positive)'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 md:flex md:flex-wrap md:items-center">
            <Button asChild size="sm" className="col-span-3">
              <Link to={transactionsHref}>
                <ReceiptText aria-hidden />
                See transactions
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={onEdit} disabled={busy}>
              <Pencil aria-hidden />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onAlerts}
              disabled={busy}
              aria-label={alerts.length > 0 ? `Alerts, ${alerts.length} active` : 'Alerts'}
            >
              <Bell aria-hidden />
              Alerts
              {alerts.length > 0 && (
                <span aria-hidden className="text-muted-foreground">
                  · {alerts.length}
                </span>
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onDelete}
              disabled={busy}
              className="text-negative hover:bg-negative-tint hover:text-negative"
            >
              <Trash2 aria-hidden />
              Delete
            </Button>
          </div>
        </div>
      )}
    </li>
  );
};
