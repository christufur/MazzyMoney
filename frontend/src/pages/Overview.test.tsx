import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi, beforeEach, describe, it, expect } from 'vitest';
import type { ReactNode } from 'react';
import Overview from './Overview';
import { accountAPI, analyticsAPI, budgetAPI, monthNoteAPI, networthAPI, recurringAPI, transactionAPI } from '../services/api';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: vi.fn(), user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('../services/api', () => ({
  accountAPI: { getAccounts: vi.fn() },
  analyticsAPI: { getDailySpending: vi.fn() },
  budgetAPI: { getBudgets: vi.fn() },
  networthAPI: { get: vi.fn() },
  recurringAPI: { getAll: vi.fn() },
  monthNoteAPI: { get: vi.fn(async (month: string) => ({ month, note: null, savingsTarget: null, closedAt: null })), save: vi.fn() },
  transactionAPI: {
    getTransactions: vi.fn(),
    getSyncStatus: vi.fn(),
    getReviewCount: vi.fn(),
    syncTransactions: vi.fn(),
  },
}));

const getTransactions = vi.mocked(transactionAPI.getTransactions);

beforeEach(() => {
  vi.mocked(accountAPI.getAccounts).mockResolvedValue({ connected: true, accounts: [] } as any);
  vi.mocked(analyticsAPI.getDailySpending).mockResolvedValue([]);
  vi.mocked(budgetAPI.getBudgets).mockResolvedValue({
    month: '2026-11',
    budgets: [],
    totals: { budgeted: 0, spent: 0, available: 0, remaining: 0 },
  } as any);
  vi.mocked(networthAPI.get).mockResolvedValue({
    current: { assets: 0, liabilities: 0, netWorth: 0 },
    change: { amount: 0, percent: null },
    points: [],
    accounts: [],
  } as any);
  vi.mocked(recurringAPI.getAll).mockResolvedValue({ series: [], monthlyTotal: 0, upcoming: [] } as any);
  vi.mocked(transactionAPI.getSyncStatus).mockResolvedValue({ connected: false, status: 'ACTIVE', lastSyncAt: null } as any);
  vi.mocked(transactionAPI.getReviewCount).mockResolvedValue({ count: 0 });

  // The month's figures, then the review panel: the queue request is the one with `reviewed: false`.
  getTransactions.mockResolvedValue({
    transactions: [],
    pagination: { currentPage: 1, totalPages: 0, totalCount: 0, hasNext: false, hasPrev: false },
    summary: { income: 0, expenses: 0, netAmount: 0, totalTransactions: 0 },
  } as any);

  getTransactions.mockImplementation(async (params: any) => {
    const total = params?.reviewed === false ? 4 : 0;
    return {
      transactions:
        params?.reviewed === false
          ? [{ id: 'rv-1', date: '2026-11-01T12:00:00.000Z', name: 'Blue Bottle', amount: 6.75 }]
          : [],
      pagination: { currentPage: 1, totalPages: 1, totalCount: total, hasNext: false, hasPrev: false },
      summary: { income: 0, expenses: 6.75, netAmount: -6.75, totalTransactions: 0 },
    } as any;
  });
});

describe('Overview', () => {
  it('sends the review button into the review queue', async () => {
    render(
      <MemoryRouter initialEntries={['/overview']}>
        <Overview />
      </MemoryRouter>
    );

    const button = await screen.findByRole('link', { name: 'Review 4 transactions' });
    expect(button).toHaveAttribute('href', '/transactions?review=1');
  });

  it('offers to close last month in the first week until it is closed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 3, 12));
    try {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/overview']}>
          <Overview />
        </MemoryRouter>
      );
      const link = await screen.findByRole('link', { name: 'Close October' });
      expect(link).toHaveAttribute('href', '/close/2026-10');
      unmount();

      vi.mocked(monthNoteAPI.get).mockImplementation(async (month: string) =>
        ({ month, note: null, savingsTarget: null, closedAt: '2026-11-02T00:00:00.000Z' }) as any
      );
      render(
        <MemoryRouter initialEntries={['/overview']}>
          <Overview />
        </MemoryRouter>
      );
      await screen.findByRole('link', { name: 'Review 4 transactions' });
      expect(screen.queryByRole('link', { name: 'Close October' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('compares spending to the same day last month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 15, 12));
    try {
      vi.mocked(analyticsAPI.getDailySpending).mockImplementation(async ({ dateFrom }) => {
        if (dateFrom.startsWith('2026-11')) {
          return [
            { date: '2026-11-02', amount: 180 },
            { date: '2026-11-10', amount: 100 },
          ];
        }
        return [
          { date: '2026-10-05', amount: 400 },
          { date: '2026-10-25', amount: 300 },
        ];
      });

      render(
        <MemoryRouter initialEntries={['/overview']}>
          <Overview />
        </MemoryRouter>
      );

      expect(await screen.findByText('$120 less than at this point last month')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('compares full months and names the previous month when viewing a past month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 12));
    try {
      vi.mocked(analyticsAPI.getDailySpending).mockImplementation(async ({ dateFrom }) => {
        if (dateFrom.startsWith('2026-11')) {
          return [{ date: '2026-11-10', amount: 500 }];
        }
        if (dateFrom.startsWith('2026-10')) {
          return [
            { date: '2026-10-05', amount: 400 },
            { date: '2026-10-31', amount: 250 },
          ];
        }
        return [];
      });

      render(
        <MemoryRouter initialEntries={['/overview']}>
          <Overview />
        </MemoryRouter>
      );
      await screen.findByRole('link', { name: 'Review 4 transactions' });

      fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));

      expect(await screen.findByText('$150 less than in October')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('links budget rows to filtered transactions for the month and coming up rows to recurring', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 15, 12));
    try {
      vi.mocked(budgetAPI.getBudgets).mockResolvedValue({
        month: '2026-11',
        budgets: [{ id: 'b-1', category: 'Food & Dining', spent: 256, available: 220, rollover: false }],
        totals: { budgeted: 220, spent: 256, available: 220, remaining: -36 },
      } as any);
      vi.mocked(recurringAPI.getAll).mockResolvedValue({
        series: [],
        monthlyTotal: 0,
        upcoming: [{ id: 'r-1', displayName: 'Spotify', nextDate: '2026-11-20T00:00:00.000Z', averageAmount: 11.99 }],
      } as any);

      render(
        <MemoryRouter initialEntries={['/overview']}>
          <Overview />
        </MemoryRouter>
      );

      const budgetLink = await within(screen.getByRole('region', { name: 'Budgets' })).findByRole('link', {
        name: /Food & Dining/,
      });
      expect(budgetLink).toHaveAttribute('href', '/transactions?category=Food+%26+Dining&from=2026-11-01&to=2026-11-30');

      const upcomingLink = within(screen.getByRole('region', { name: 'Coming up' })).getByRole('link', {
        name: /Spotify/,
      });
      expect(upcomingLink).toHaveAttribute('href', '/recurring');
      expect(upcomingLink).toHaveTextContent('Nov 20 · in 5 days');

      const reviewRowLink = within(screen.getByRole('region', { name: 'To review' })).getByRole('link', {
        name: /Blue Bottle/,
      });
      expect(reviewRowLink).toHaveAttribute('href', '/transactions?review=1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the selected month in ?month=YYYY-MM and ignores invalid or future values', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 15, 12));
    const LocationEcho = () => {
      const loc = useLocation();
      return <output data-testid="loc">{loc.pathname + loc.search}</output>;
    };
    try {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/overview?month=2026-10']}>
          <Overview />
          <LocationEcho />
        </MemoryRouter>
      );

      expect(await screen.findByText('October 2026')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
      expect(await screen.findByText('November 2026')).toBeInTheDocument();
      expect(screen.getByTestId('loc')).toHaveTextContent('/overview');
      expect(screen.getByTestId('loc').textContent).toBe('/overview');

      fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
      expect(await screen.findByText('October 2026')).toBeInTheDocument();
      expect(screen.getByTestId('loc').textContent).toBe('/overview?month=2026-10');
      unmount();

      render(
        <MemoryRouter initialEntries={['/overview?month=2099-05']}>
          <Overview />
        </MemoryRouter>
      );
      expect(await screen.findByText('November 2026')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks a new user to connect a bank instead of showing $0 cards', async () => {
    vi.mocked(accountAPI.getAccounts).mockResolvedValue({ connected: false, accounts: [] } as any);
    render(
      <MemoryRouter initialEntries={['/overview']}>
        <Overview />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Connect your first bank' })).toBeInTheDocument();
    expect(screen.queryByText(/\$0/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Budgets' })).not.toBeInTheDocument();
  });

  it('shows the normal dashboard to a user with only a manual account', async () => {
    vi.mocked(accountAPI.getAccounts).mockResolvedValue({ connected: false, accounts: [] } as any);
    vi.mocked(networthAPI.get).mockResolvedValue({
      current: { assets: 500, liabilities: 0, netWorth: 500 },
      change: { amount: 0, percent: null },
      points: [],
      accounts: [
        { id: 'm-1', name: 'Cash', type: 'cash', isManual: true, isLiability: false, balance: 500, mask: null, institutionName: null },
      ],
    } as any);
    render(
      <MemoryRouter initialEntries={['/overview']}>
        <Overview />
      </MemoryRouter>
    );

    expect(await screen.findByRole('region', { name: 'Budgets' })).toBeInTheDocument();
    expect(screen.queryByText('Connect your first bank')).not.toBeInTheDocument();
  });
});
