import { moneyWhole, wholeDiff } from './money';

export interface DailySpend {
  date: string;
  amount: number;
}

export interface SpendingTrendPoint {
  day: number;
  current: number | null;
  previous: number | null;
}

interface SpendingTrendInput {
  currentDays: DailySpend[];
  previousDays: DailySpend[];
  daysInCurrent: number;
  daysInPrevious: number;
  /** Last day of the current month to plot (e.g. today). Omit for a finished month. */
  cutoffDay?: number | null;
}

const sumByDayInCents = (days: DailySpend[]): Map<number, number> => {
  const byDay = new Map<number, number>();
  for (const entry of days) {
    const day = Number(entry.date.slice(8, 10));
    if (!Number.isInteger(day) || day < 1 || day > 31) continue;
    const cents = Math.round(entry.amount * 100);
    byDay.set(day, (byDay.get(day) ?? 0) + cents);
  }
  return byDay;
};

/**
 * Turns daily spending for this month and last month into cumulative chart points
 * aligned by day of month, using integer cents to avoid float drift.
 */
export function buildSpendingTrend({
  currentDays,
  previousDays,
  daysInCurrent,
  daysInPrevious,
  cutoffDay,
}: SpendingTrendInput): SpendingTrendPoint[] {
  const currentByDay = sumByDayInCents(currentDays);
  const previousByDay = sumByDayInCents(previousDays);
  const totalDays = Math.max(daysInCurrent, daysInPrevious);
  const currentEnd = cutoffDay != null ? Math.min(Math.max(0, cutoffDay), daysInCurrent) : daysInCurrent;

  const points: SpendingTrendPoint[] = [];
  let currentCents = 0;
  let previousCents = 0;

  for (let day = 1; day <= totalDays; day += 1) {
    let current: number | null = null;
    if (day <= currentEnd) {
      currentCents += currentByDay.get(day) ?? 0;
      current = currentCents / 100;
    }

    let previous: number | null = null;
    if (day <= daysInPrevious) {
      previousCents += previousByDay.get(day) ?? 0;
      previous = previousCents / 100;
    }

    points.push({ day, current, previous });
  }

  return points;
}

/** One comparison line from the chart points: same day for the current month, full months for a finished one. */
export function spendingComparison(
  points: SpendingTrendPoint[],
  hasPreviousData: boolean,
  isCurrent: boolean,
  prevMonthLabel: string
): string | null {
  if (!hasPreviousData) return null;
  const current = points.filter((point) => point.current !== null).pop();
  if (!current) return null;
  // A longer month runs past the end of the previous one, so take the last day that has a figure.
  const previous = (isCurrent ? points.slice(0, current.day) : points).filter((point) => point.previous !== null).pop();
  if (!previous) return null;

  const diff = wholeDiff(current.current!, previous.previous!);
  const against = isCurrent ? 'at this point last month' : `in ${prevMonthLabel}`;
  if (diff < 0) return `${moneyWhole(-diff)} less than ${against}`;
  if (diff > 0) return `${moneyWhole(diff)} more than ${against}`;
  return `About the same as ${against}`;
}
