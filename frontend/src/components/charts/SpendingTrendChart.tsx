import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { money } from '@/lib/money';
import type { SpendingTrendPoint } from '@/lib/spendingTrend';

export interface SpendingTrendChartProps {
  data: SpendingTrendPoint[];
  currentLabel: string;
  previousLabel: string;
}

const formatAxisMoney = (amount: number) => {
  if (amount === 0) return '$0';
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) {
    const k = amount / 1_000;
    return `$${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `$${Math.round(amount)}`;
};

const buildYTicks = (data: SpendingTrendPoint[]): number[] | undefined => {
  let maxVal = 0;
  for (const p of data) {
    if (p.current !== null && p.current > maxVal) maxVal = p.current;
    if (p.previous !== null && p.previous > maxVal) maxVal = p.previous;
  }
  if (maxVal <= 0) return undefined;
  const rawStep = maxVal / 4;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  const step = nice * mag;
  const top = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step * 0.001; v += step) {
    ticks.push(Math.round(v * 100) / 100);
  }
  return ticks;
};

interface TooltipProps {
  active?: boolean;
  label?: number | string;
  payload?: Array<{ payload?: SpendingTrendPoint }>;
  currentLabel: string;
  previousLabel: string;
}

const SpendingTooltip: React.FC<TooltipProps> = ({
  active,
  label,
  payload,
  currentLabel,
  previousLabel,
}) => {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[11rem] rounded-md border border-rule bg-card px-3 py-2 shadow-sm">
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">Day {label}</p>
      <dl className="space-y-1 text-sm">
        {point.current !== null && (
          <div className="flex items-center justify-between gap-4">
            <dt className="flex items-center gap-1.5 text-ink">
              <span aria-hidden className="size-2 rounded-full bg-ink" />
              {currentLabel}
            </dt>
            <dd className="font-semibold tabular-nums text-ink">{money(point.current)}</dd>
          </div>
        )}
        {point.previous !== null && (
          <div className="flex items-center justify-between gap-4">
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <span aria-hidden className="size-2 rounded-full bg-[var(--compare)]" />
              {previousLabel}
            </dt>
            <dd className="tabular-nums text-muted-foreground">{money(point.previous)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
};

const SpendingTrendChart: React.FC<SpendingTrendChartProps> = ({
  data,
  currentLabel,
  previousLabel,
}) => {
  const lastDay = data.length;
  const ticks = [1, 8, 15, 22, lastDay].filter((d, i, arr) => d <= lastDay && arr.indexOf(d) === i);
  const yTicks = buildYTicks(data);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-3.5 rounded-full bg-ink" />
          {currentLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-3.5 rounded-full bg-[var(--compare)]" />
          {previousLabel}
        </span>
      </div>

      <div className="h-[200px] w-full md:h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="day"
              ticks={ticks}
              tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              ticks={yTicks}
              domain={yTicks ? [0, yTicks[yTicks.length - 1]] : [0, 'auto']}
              tickFormatter={formatAxisMoney}
              tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
              tickLine={false}
              axisLine={false}
              width={44}
            />
            <Tooltip
              content={<SpendingTooltip currentLabel={currentLabel} previousLabel={previousLabel} />}
              cursor={{ stroke: 'var(--border)' }}
            />
            <Area
              type="monotone"
              dataKey="previous"
              name={previousLabel}
              stroke="var(--compare)"
              strokeWidth={2}
              fill="none"
              dot={false}
              activeDot={{ r: 3.5, fill: 'var(--compare)', stroke: 'var(--card)', strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="current"
              name={currentLabel}
              stroke="var(--foreground)"
              strokeWidth={2}
              fill="var(--foreground)"
              fillOpacity={0.08}
              dot={false}
              activeDot={{ r: 4, fill: 'var(--foreground)', stroke: 'var(--card)', strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default SpendingTrendChart;
