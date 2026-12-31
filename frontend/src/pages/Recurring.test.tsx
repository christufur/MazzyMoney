import type { ReactNode } from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest';
import RecurringPage from './Recurring';
import { recurringAPI } from '../services/api';
import type { RecurringResponse, RecurringSeries } from '../services/api';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: vi.fn(), user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('../services/api', () => ({
  recurringAPI: {
    getAll: vi.fn(),
    refresh: vi.fn(),
    setStatus: vi.fn(),
  },
}));

const getAll = vi.mocked(recurringAPI.getAll);
const refresh = vi.mocked(recurringAPI.refresh);
const setStatus = vi.mocked(recurringAPI.setStatus);

const daysFromNow = (days: number) => {
  const date = new Date();
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days, 12));
};

const series = (overrides: Partial<RecurringSeries> = {}): RecurringSeries => ({
  id: 'series-netflix',
  merchantKey: 'netflix',
  displayName: 'Netflix',
  averageAmount: 15.49,
  intervalDays: 30,
  lastDate: daysFromNow(-10).toISOString(),
  nextDate: daysFromNow(20).toISOString(),
  status: 'ACTIVE',
  monthlyEquivalent: 15.49,
  previousAmount: null,
  amountChangedAt: null,
  ...overrides,
});

const payload = (overrides: Partial<RecurringResponse> = {}): RecurringResponse => ({
  series: [
    series(),
    series({
      id: 'series-gym',
      merchantKey: 'gym',
      displayName: 'Planet Fitness',
      averageAmount: 25,
      intervalDays: 7,
      nextDate: daysFromNow(3).toISOString(),
      monthlyEquivalent: 108.7,
    }),
    series({
      id: 'series-ignored',
      merchantKey: 'old magazine',
      displayName: 'Old Magazine',
      averageAmount: 5,
      intervalDays: 91,
      nextDate: daysFromNow(200).toISOString(),
      status: 'IGNORED',
      monthlyEquivalent: 1.67,
    }),
  ],
  monthlyTotal: 12442,
  upcoming: [
    series({
      id: 'series-gym',
      merchantKey: 'gym',
      displayName: 'Planet Fitness',
      averageAmount: 25,
      intervalDays: 7,
      nextDate: daysFromNow(3).toISOString(),
      monthlyEquivalent: 108.7,
    }),
    series(),
  ],
  ...overrides,
});

/** A figure is a number, a unit and a caption in one paragraph; match it as it is read. */
const figure = (text: string) =>
  screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === text);

const renderPage = () =>
  render(
    <MemoryRouter>
      <RecurringPage />
    </MemoryRouter>
  );

const stubPhoneViewport = (matches: boolean) => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('max-width') ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );
};

/** The section whose heading is `label`, so a name in two sections stays unambiguous. */
const sectionFor = (label: string) => screen.getByRole('region', { name: label });

beforeEach(() => {
  getAll.mockResolvedValue(payload());
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('Recurring page', () => {
  it('shows the monthly total and 30-day due sum for the active series', async () => {
    renderPage();

    await screen.findByText('Recurring bills');
    await waitFor(() => expect(figure('$124 a month 2 active bills · 1 ignored')).toBeInTheDocument());
    expect(figure('$40 due in the next 30 days')).toBeInTheDocument();
  });

  it('draws the summary, one bills list, and ignored as separate cards under the page title', async () => {
    renderPage();

    await screen.findByText('Recurring bills');

    expect(sectionFor('Recurring charges')).toHaveClass('sheet');
    expect(sectionFor('Recurring bills')).toHaveClass('sheet');
    expect(sectionFor('Ignored (1)')).toHaveClass('sheet');
    expect(screen.queryByRole('heading', { name: 'Next 30 days' })).not.toBeInTheDocument();

    // The page title comes from the layout, so no second title-size heading is drawn here.
    const titleSized = screen
      .getAllByRole('heading')
      .filter((heading) => heading.className.includes('text-title'));
    expect(titleSized).toHaveLength(1);
    expect(titleSized[0]).toBe(screen.getByRole('heading', { level: 1, name: 'Recurring' }));
  });

  it('sorts recurring bills by next date and leaves bills beyond 30 days and ignored ones out of the 30-day sum', async () => {
    getAll.mockResolvedValue(
      payload({
        series: [
          series({
            id: 'series-later',
            displayName: 'Annual Domain',
            averageAmount: 100,
            intervalDays: 365,
            nextDate: daysFromNow(60).toISOString(),
            monthlyEquivalent: 8.33,
          }),
          series(),
          series({
            id: 'series-gym',
            displayName: 'Planet Fitness',
            averageAmount: 25,
            intervalDays: 7,
            nextDate: daysFromNow(3).toISOString(),
            monthlyEquivalent: 108.7,
          }),
          series({
            id: 'series-ignored-soon',
            displayName: 'Old Magazine',
            averageAmount: 50,
            intervalDays: 30,
            nextDate: daysFromNow(2).toISOString(),
            status: 'IGNORED',
            monthlyEquivalent: 50,
          }),
        ],
        monthlyTotal: 13275,
      })
    );

    renderPage();

    await screen.findByText('Recurring bills');

    const bills = sectionFor('Recurring bills');
    const rows = within(bills).getAllByRole('listitem');

    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('Planet Fitness')).toBeInTheDocument();
    expect(within(rows[0]).getByText('$25.00')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Netflix')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Annual Domain')).toBeInTheDocument();

    // Only Planet Fitness ($25) + Netflix ($15.49) are active and within 30 days ($40.49 -> $40).
    expect(figure('$40 due in the next 30 days')).toBeInTheDocument();

    // Ignored series stay out of the active list.
    expect(within(bills).queryByText('Old Magazine')).not.toBeInTheDocument();
  });

  it('shows relative timing on bills for today and upcoming days', async () => {
    getAll.mockResolvedValue(
      payload({
        series: [
          series({
            id: 'series-today',
            displayName: 'Water Bill',
            averageAmount: 42,
            nextDate: daysFromNow(0).toISOString(),
            monthlyEquivalent: 42,
          }),
          series({
            id: 'series-gym',
            displayName: 'Planet Fitness',
            averageAmount: 25,
            intervalDays: 7,
            nextDate: daysFromNow(3).toISOString(),
            monthlyEquivalent: 108.7,
          }),
        ],
      })
    );

    renderPage();

    expect(within(await screen.findByTestId('recurring-row-series-today')).getByText('today')).toBeInTheDocument();
    expect(within(screen.getByTestId('recurring-row-series-gym')).getByText('in 3 days')).toBeInTheDocument();
  });

  it('shows charge amount and conditional monthly equivalent on phone rows', async () => {
    stubPhoneViewport(true);
    getAll.mockResolvedValue(
      payload({
        series: [
          series({
            id: 'series-same',
            displayName: 'Rent',
            averageAmount: 1450,
            intervalDays: 30,
            monthlyEquivalent: 1450,
          }),
          series({
            id: 'series-diff',
            displayName: 'Planet Fitness',
            averageAmount: 25,
            intervalDays: 7,
            monthlyEquivalent: 108.7,
          }),
        ],
      })
    );

    renderPage();

    const sameRow = await screen.findByTestId('recurring-row-series-same');
    expect(within(sameRow).getByText('$1,450.00')).toBeInTheDocument();
    expect(sameRow.textContent).not.toContain('≈');

    const diffRow = screen.getByTestId('recurring-row-series-diff');
    expect(within(diffRow).getByText('$25.00')).toBeInTheDocument();
    expect(within(diffRow).getByText('≈ $108.70/mo')).toBeInTheDocument();
    expect(
      within(diffRow).getByRole('button', { name: 'More actions for Planet Fitness' })
    ).toBeInTheDocument();
  });

  it('says a passed charge was expected and not seen, puts it first, and still counts it', async () => {
    getAll.mockResolvedValue(
      payload({
        series: [
          series(),
          series({
            id: 'series-overdue',
            merchantKey: 'spotify',
            displayName: 'Spotify',
            averageAmount: 11.99,
            nextDate: daysFromNow(-6).toISOString(),
            monthlyEquivalent: 11.99,
          }),
        ],
        monthlyTotal: 2771,
      })
    );

    renderPage();

    // Overdue bill sits first in Recurring bills and states the day it was due.
    const bills = await screen.findByRole('region', { name: 'Recurring bills' });
    const rows = within(bills).getAllByRole('listitem');
    expect(rows[0]).toBe(screen.getByTestId('recurring-row-series-overdue'));

    const expected = within(rows[0]).getByText(/^Expected .*, not seen yet$/);
    expect(expected.className).toContain('text-muted-foreground');

    // It is still part of the monthly total and the 30-day due sum ($11.99 + $15.49 = $27.48 -> $27).
    expect(figure('$28 a month 2 active bills')).toBeInTheDocument();
    expect(screen.getByText('1 charge is not seen yet this cycle.')).toBeInTheDocument();
    expect(figure('$27 due in the next 30 days')).toBeInTheDocument();
  });

  it('shows every series with its frequency, and the ignored one muted at the bottom', async () => {
    renderPage();

    await screen.findByText('Recurring bills');
    const bills = sectionFor('Recurring bills');

    // Frequencies are the detector's intervals in plain words.
    expect(within(screen.getByTestId('recurring-row-series-netflix')).getByText('Monthly')).toBeInTheDocument();
    expect(within(screen.getByTestId('recurring-row-series-gym')).getByText('Weekly')).toBeInTheDocument();
    expect(within(screen.getByTestId('recurring-row-series-ignored')).getByText('Quarterly')).toBeInTheDocument();

    // Amount, its monthly share, and Ignore sit on each active row.
    const netflix = screen.getByTestId('recurring-row-series-netflix');
    expect(within(netflix).getByText('$15.49')).toBeInTheDocument();
    expect(within(netflix).queryByText(/≈/)).toBeNull();
    expect(within(netflix).getByRole('button', { name: 'Ignore' })).toBeInTheDocument();

    // The ignored series get their own card at the bottom.
    const ignoredSection = sectionFor('Ignored (1)');
    expect(within(bills).queryByText('Old Magazine')).not.toBeInTheDocument();
    expect(within(ignoredSection).getByText('Old Magazine')).toBeInTheDocument();

    const ignoredRow = screen.getByTestId('recurring-row-series-ignored');
    expect(ignoredRow).toHaveClass('text-muted-foreground');
    expect(within(ignoredRow).getByText('Old Magazine')).toBeInTheDocument();
    expect(within(ignoredRow).getByRole('button', { name: 'Restore' })).toBeInTheDocument();
  });

  it('calls setStatus with IGNORED when Ignore is clicked', async () => {
    setStatus.mockResolvedValue({ series: series({ status: 'IGNORED' }) });

    renderPage();
    await screen.findByText('Recurring bills');

    const netflixRow = screen.getByTestId('recurring-row-series-netflix');
    fireEvent.click(within(netflixRow).getByRole('button', { name: 'Ignore' }));

    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('series-netflix', 'IGNORED'));

    // The row moves to the ignored card and the active total drops by its share.
    await waitFor(() =>
      expect(figure('$109 a month 1 active bill · 2 ignored')).toBeInTheDocument()
    );
    expect(figure('$25 due in the next 30 days')).toBeInTheDocument();
    expect(screen.getByText('Ignored (2)')).toBeInTheDocument();
  });

  it('restores an ignored series', async () => {
    setStatus.mockResolvedValue({
      series: series({
        id: 'series-ignored',
        merchantKey: 'old magazine',
        displayName: 'Old Magazine',
        averageAmount: 5,
        intervalDays: 91,
        status: 'ACTIVE',
        monthlyEquivalent: 1.67,
      }),
    });

    renderPage();
    await screen.findByText('Recurring bills');

    const ignoredRow = screen.getByTestId('recurring-row-series-ignored');
    fireEvent.click(within(ignoredRow).getByRole('button', { name: 'Restore' }));

    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('series-ignored', 'ACTIVE'));
  });

  it('shows a recent price change under the name, ink when up and positive when down', async () => {
    getAll.mockResolvedValue(
      payload({
        series: [
          series({
            id: 'series-spotify',
            merchantKey: 'spotify',
            displayName: 'Spotify',
            averageAmount: 14.08,
            monthlyEquivalent: 14.29,
            previousAmount: 11.99,
            amountChangedAt: daysFromNow(-25).toISOString(),
          }),
          series({
            id: 'series-gym-down',
            merchantKey: 'gym down',
            displayName: 'Gym',
            averageAmount: 20,
            monthlyEquivalent: 20.29,
            previousAmount: 25,
            amountChangedAt: daysFromNow(-10).toISOString(),
          }),
          series(),
        ],
        monthlyTotal: 2000,
      })
    );

    renderPage();

    const up = await screen.findByTestId('price-change-series-spotify');
    expect(up.textContent).toMatch(/^Up from \$11\.99 since \w{3} \d{1,2}$/);
    // "Up" is the household's ink; the rest of the line stays muted.
    expect(up.className).toContain('text-muted-foreground');
    expect(within(up).getByText('Up').className).toContain('text-ink');

    const down = screen.getByTestId('price-change-series-gym-down');
    expect(down.textContent).toMatch(/^Down from \$25\.00 since \w{3} \d{1,2}$/);
    expect(within(down).getByText('Down').className).toContain('text-positive-ink');

    // A series whose price never changed gets no line.
    expect(screen.queryByTestId('price-change-series-netflix')).not.toBeInTheDocument();
  });

  it('drops the price line once the change is older than 120 days', async () => {
    getAll.mockResolvedValue(
      payload({
        series: [
          series({
            id: 'series-old-change',
            previousAmount: 9.99,
            amountChangedAt: daysFromNow(-150).toISOString(),
          }),
        ],
        monthlyTotal: 1572,
      })
    );

    renderPage();

    await screen.findByText('Recurring bills');
    expect(screen.queryByTestId('price-change-series-old-change')).not.toBeInTheDocument();
  });

  it('asks the server to detect again when Refresh is clicked', async () => {
    refresh.mockResolvedValue(payload({ monthlyTotal: 20000 }));

    renderPage();
    await screen.findByText('Recurring bills');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh recurring bills' }));

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(figure('$200 a month 2 active bills · 1 ignored')).toBeInTheDocument());
  });

  it('shows the empty state when nothing is detected yet', async () => {
    getAll.mockResolvedValue({ series: [], monthlyTotal: 0, upcoming: [] });

    renderPage();

    expect(await screen.findByRole('heading', { name: 'No repeating bills yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See transactions' })).toHaveAttribute('href', '/transactions');
    expect(screen.queryByText('a month')).not.toBeInTheDocument();
    // Nothing ignored means no empty heading at the bottom.
    expect(screen.queryByRole('heading', { name: /^Ignored/ })).not.toBeInTheDocument();
  });

  it('shows a failed load inline', async () => {
    getAll.mockRejectedValue({ response: { data: { error: 'Failed to fetch recurring charges' } } });

    renderPage();

    expect(await screen.findByText('Failed to fetch recurring charges')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
