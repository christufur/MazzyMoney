import { describe, it, expect } from 'vitest';
import { buildSpendingTrend, spendingComparison } from './spendingTrend';

describe('buildSpendingTrend', () => {
  it('accumulates spending with cents-safe rounding and nulls days after cutoff', () => {
    const points = buildSpendingTrend({
      currentDays: [
        { date: '2026-11-01', amount: 0.1 },
        { date: '2026-11-03', amount: 0.2 },
      ],
      previousDays: [
        { date: '2026-10-02', amount: 12.34 },
        { date: '2026-10-05', amount: 7.66 },
      ],
      daysInCurrent: 30,
      daysInPrevious: 31,
      cutoffDay: 3,
    });

    expect(points).toHaveLength(31);
    expect(points[0]).toEqual({ day: 1, current: 0.1, previous: 0 });
    expect(points[1]).toEqual({ day: 2, current: 0.1, previous: 12.34 });
    expect(points[2]).toEqual({ day: 3, current: 0.3, previous: 12.34 });
    expect(points[3]).toEqual({ day: 4, current: null, previous: 12.34 });
    expect(points[4]).toEqual({ day: 5, current: null, previous: 20 });
    expect(points[30]).toEqual({ day: 31, current: null, previous: 20 });
  });

  it('handles months of different length when the current month is longer', () => {
    const points = buildSpendingTrend({
      currentDays: [
        { date: '2026-03-01', amount: 50 },
        { date: '2026-03-31', amount: 25 },
      ],
      previousDays: [{ date: '2026-02-28', amount: 100 }],
      daysInCurrent: 31,
      daysInPrevious: 28,
    });

    expect(points).toHaveLength(31);
    expect(points[27]).toEqual({ day: 28, current: 50, previous: 100 });
    expect(points[28]).toEqual({ day: 29, current: 50, previous: null });
    expect(points[30]).toEqual({ day: 31, current: 75, previous: null });
  });
});

describe('spendingComparison', () => {
  it('compares up to the same day for the current month', () => {
    const points = buildSpendingTrend({
      currentDays: [{ date: '2026-11-10', amount: 280 }],
      previousDays: [
        { date: '2026-10-05', amount: 400 },
        { date: '2026-10-25', amount: 300 },
      ],
      daysInCurrent: 30,
      daysInPrevious: 31,
      cutoffDay: 15,
    });

    expect(spendingComparison(points, true, true, 'October')).toBe('$120 less than at this point last month');
  });

  it('compares full months and names the previous month when finished', () => {
    const points = buildSpendingTrend({
      currentDays: [{ date: '2026-11-20', amount: 500 }],
      previousDays: [
        { date: '2026-10-10', amount: 400 },
        { date: '2026-10-31', amount: 250 },
      ],
      daysInCurrent: 30,
      daysInPrevious: 31,
    });

    expect(spendingComparison(points, true, false, 'October')).toBe('$150 less than in October');
  });
});
