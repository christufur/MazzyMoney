import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest';
import NetWorthChart from './NetWorthChart';
import { networthAPI } from '../../services/api';
import type { NetWorthResponse } from '../../services/api';

// Recharts' ResponsiveContainer measures its parent, which is always 0x0 in jsdom.
// A fixed-size stand-in lets the chart render while keeping the real AreaChart.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 800, height: 300 }}>{children}</div>
    ),
  };
});

vi.mock('../../services/api', () => ({
  networthAPI: {
    get: vi.fn(),
  },
}));

const getNetWorth = vi.mocked(networthAPI.get);

const renderChart = () =>
  render(
    <MemoryRouter>
      <NetWorthChart />
    </MemoryRouter>
  );

const chooseRange = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const response = (overrides: Partial<NetWorthResponse> = {}): NetWorthResponse => ({
  current: { assets: 30000, liabilities: 22000, netWorth: 8000 },
  change: { amount: 1500.5, percent: 23.08 },
  points: [
    { date: '2025-01-01', assets: 29000, liabilities: 22500.5, netWorth: 6499.5 },
    { date: '2025-02-01', assets: 29500, liabilities: 22300, netWorth: 7200 },
    { date: '2025-03-01', assets: 30000, liabilities: 22000, netWorth: 8000 },
  ],
  accounts: [
    {
      id: 'acct-checking',
      name: 'Everyday Checking',
      type: 'depository',
      isManual: false,
      isLiability: false,
      balance: 5000,
      mask: '1111',
      institutionName: 'Chase',
      availableBalance: null,
      lastSyncAt: null,
      needsLogin: false,
    },
    {
      id: 'acct-401k',
      name: 'Fidelity 401(k)',
      type: 'retirement',
      isManual: true,
      isLiability: false,
      balance: 25000,
      mask: null,
      institutionName: null,
      availableBalance: null,
      lastSyncAt: null,
      needsLogin: false,
    },
    {
      id: 'acct-card',
      name: 'Travel Card',
      type: 'credit',
      isManual: false,
      isLiability: true,
      balance: 22000,
      mask: '1111',
      institutionName: 'Chase',
      availableBalance: null,
      lastSyncAt: null,
      needsLogin: false,
    },
  ],
  ...overrides,
});

beforeEach(() => {
  getNetWorth.mockResolvedValue(response());
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('NetWorthChart', () => {
  it('shows the current net worth and the signed change for the range', async () => {
    renderChart();

    expect(await screen.findByTestId('net-worth-value')).toHaveTextContent('$8,000.00');

    const change = screen.getByTestId('net-worth-change');
    expect(change).toHaveTextContent('+$1,500.50');
    // Money in over the range is positive, not a Tailwind green.
    expect(change.className).toContain('text-positive-ink');
    expect(screen.getByText('(+23.1%)')).toBeInTheDocument();

    // The first load uses the default range.
    expect(getNetWorth).toHaveBeenCalledWith('6m');
  });

  it('renders net worth, assets, and liabilities as separate cards', async () => {
    renderChart();

    const netWorthCard = await screen.findByRole('region', { name: 'Net worth' });
    expect(netWorthCard).toHaveClass('sheet');
    expect(within(netWorthCard).getByRole('group', { name: 'Net worth range' })).toBeInTheDocument();
    expect(within(netWorthCard).getByRole('region', { name: 'Net worth history' })).toBeInTheDocument();

    const assetsCard = screen.getByRole('region', { name: 'Assets' });
    const liabilitiesCard = screen.getByRole('region', { name: 'Liabilities' });
    expect(assetsCard).toHaveClass('sheet');
    expect(liabilitiesCard).toHaveClass('sheet');
    expect(within(assetsCard).getByRole('heading', { name: 'Assets' })).toBeInTheDocument();
    expect(within(liabilitiesCard).getByRole('heading', { name: 'Liabilities' })).toBeInTheDocument();

    // No second title-size heading: the page title lives in the layout.
    const titleSized = screen
      .getAllByRole('heading')
      .filter((heading) => heading.className.includes('text-title'));
    expect(titleSized).toHaveLength(0);
  });

  it('lists a liability under Liabilities as a negative amount in ink, and totals each card', async () => {
    renderChart();

    await screen.findByTestId('net-worth-value');

    const liabilities = screen.getByRole('region', { name: 'Liabilities' });
    const assets = screen.getByRole('region', { name: 'Assets' });

    const liabilityList = within(liabilities).getByRole('list');
    const liability = within(liabilityList).getByText('−$22,000.00');
    expect(liability).toBeInTheDocument();
    // Money owed is stated plainly, not colored as an error.
    expect(liability.className).toContain('text-ink');
    expect(liability.className).not.toContain('text-negative');

    expect(within(assets).getByText('Everyday Checking')).toBeInTheDocument();
    const retirementRow = within(assets).getByText('Fidelity 401(k)').closest('li') as HTMLElement;
    expect(within(retirementRow).getByText('$25,000.00')).toBeInTheDocument();
    expect(within(liabilities).queryByText('Everyday Checking')).not.toBeInTheDocument();

    // Totals sit in the card headers.
    expect(screen.getByTestId('assets-total')).toHaveTextContent('$30,000.00');
    expect(screen.getByTestId('liabilities-total')).toHaveTextContent('−$22,000.00');
  });

  it('groups accounts by type with subtotals, largest group first', async () => {
    getNetWorth.mockResolvedValue(
      response({
        accounts: [
          {
            id: 'acct-checking',
            name: 'Everyday Checking',
            type: 'depository',
            isManual: false,
            isLiability: false,
            balance: 5000,
            mask: '1111',
            institutionName: 'Chase',
            availableBalance: null,
            lastSyncAt: null,
            needsLogin: false,
          },
          {
            id: 'acct-savings',
            name: 'High-Yield Savings',
            type: 'depository',
            isManual: false,
            isLiability: false,
            balance: 7000,
            mask: '1111',
            institutionName: 'Chase',
            availableBalance: null,
            lastSyncAt: null,
            needsLogin: false,
          },
          {
            id: 'acct-401k',
            name: 'Fidelity 401(k)',
            type: 'retirement',
            isManual: true,
            isLiability: false,
            balance: 25000,
            mask: null,
            institutionName: null,
            availableBalance: null,
            lastSyncAt: null,
            needsLogin: false,
          },
        ],
      })
    );

    renderChart();

    await screen.findByTestId('net-worth-value');

    const assets = screen.getByRole('region', { name: 'Assets' });
    // Depository subtotal is $12,000.00; Retirement is $25,000.00, so Retirement comes first.
    expect(within(assets).getByText('$12,000.00')).toBeInTheDocument();
    const lists = within(assets).getAllByRole('list');
    expect(lists).toHaveLength(2);
    expect(within(lists[0]).getByText('Fidelity 401(k)')).toBeInTheDocument();
    expect(within(lists[1]).getByText('High-Yield Savings')).toBeInTheDocument();
    expect(within(lists[1]).getByText('Everyday Checking')).toBeInTheDocument();
  });

  it('marks a manual account with a muted tag', async () => {
    renderChart();

    await screen.findByTestId('net-worth-value');

    const manualRow = screen.getByText('Fidelity 401(k)').closest('li') as HTMLElement;
    expect(within(manualRow).getByText('Added by hand')).toBeInTheDocument();

    const plaidRow = screen.getByText('Everyday Checking').closest('li') as HTMLElement;
    expect(within(plaidRow).queryByText('Added by hand')).not.toBeInTheDocument();
  });

  it('shows a negative change in ink with a minus sign', async () => {
    getNetWorth.mockResolvedValue(
      response({
        change: { amount: -250.25, percent: -3.03 },
        points: [
          { date: '2025-01-01', assets: 30250.25, liabilities: 22000, netWorth: 8250.25 },
          { date: '2025-03-01', assets: 30000, liabilities: 22000, netWorth: 8000 },
        ],
      })
    );

    renderChart();

    await screen.findByTestId('net-worth-value');

    const change = screen.getByTestId('net-worth-change');
    expect(change).toHaveTextContent('\u2212$250.25');
    expect(change.className).toContain('text-ink');
    expect(change.className).not.toContain('text-positive-ink');
  });

  it('asks for 1y when the 1Y range is chosen', async () => {
    renderChart();

    await screen.findByTestId('net-worth-value');
    getNetWorth.mockClear();

    chooseRange('1Y');

    await waitFor(() => expect(getNetWorth).toHaveBeenCalledWith('1y'));
    expect(screen.getByRole('button', { name: '1Y' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '6M' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the bank and the last four digits on a linked account row', async () => {
    renderChart();

    await screen.findByTestId('net-worth-value');

    const row = screen.getByText('Everyday Checking').closest('li') as HTMLElement;
    expect(within(row).getByText('Chase')).toBeInTheDocument();
    expect(within(row).getByText('••1111')).toBeInTheDocument();
  });

  it('asks for a first account when there is none', async () => {
    getNetWorth.mockResolvedValue(response({ points: [], accounts: [] }));

    renderChart();

    expect(await screen.findByRole('heading', { name: 'No accounts yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add an account' })).toHaveAttribute('href', '/connections');
  });

  it('requests every range from its own tab', async () => {
    renderChart();

    await screen.findByTestId('net-worth-value');

    for (const [label, value] of [
      ['1M', '1m'],
      ['3M', '3m'],
      ['All', 'all'],
    ] as const) {
      getNetWorth.mockClear();
      chooseRange(label);
      await waitFor(() => expect(getNetWorth).toHaveBeenCalledWith(value));
    }
  });

  it('shows the empty state with a link to connections when the user has no snapshots yet', async () => {
    getNetWorth.mockResolvedValue(
      response({
        current: { assets: 0, liabilities: 0, netWorth: 0 },
        change: { amount: 0, percent: null },
        points: [],
      })
    );

    renderChart();

    expect(
      await screen.findByText(
        'Net worth history starts after your first sync. Add manual accounts on the Connections page.'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage connections' })).toHaveAttribute(
      'href',
      '/connections'
    );
    // The totals are still rendered, just with no history.
    expect(screen.getByTestId('net-worth-value')).toHaveTextContent('$0.00');
    // No history means no change to report, not a fake +$0.00.
    expect(screen.queryByTestId('net-worth-change')).not.toBeInTheDocument();
  });

  it('ignores leading $0 days and says when history starts', async () => {
    getNetWorth.mockResolvedValue(
      response({
        change: { amount: 8000, percent: null },
        points: [
          { date: '2025-01-01', assets: 0, liabilities: 0, netWorth: 0 },
          { date: '2025-03-01', assets: 30000, liabilities: 22000, netWorth: 8000 },
        ],
      })
    );

    renderChart();

    expect(await screen.findByText(/History starts Mar 1/)).toBeInTheDocument();
    expect(screen.queryByTestId('net-worth-change')).not.toBeInTheDocument();
  });

  it('says which part of the history is worked back from transactions', async () => {
    getNetWorth.mockResolvedValue(response({ estimatedBefore: '2025-03-01' }));
    renderChart();

    expect(
      await screen.findByText('Before Mar 1, balances are worked back from your transactions.')
    ).toBeInTheDocument();
  });

  it('keeps the chart visible while a new range loads', async () => {
    renderChart();

    await screen.findByTestId('net-worth-value');

    // A request that never answers keeps the loading state in place.
    getNetWorth.mockReturnValue(new Promise<NetWorthResponse>(() => {}));
    chooseRange('1M');
    await waitFor(() => expect(getNetWorth).toHaveBeenCalledWith('1m'));

    // The old points stay until the new answer arrives, so the figure does not blank out.
    expect(screen.getByTestId('net-worth-value')).toHaveTextContent('$8,000.00');
  });

  it('shows an inline error with a retry that reloads the data', async () => {
    getNetWorth.mockRejectedValueOnce({
      response: { status: 500, data: { error: 'Failed to fetch net worth' } },
    });

    renderChart();

    expect(await screen.findByText('Failed to fetch net worth')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(getNetWorth).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('net-worth-value')).toHaveTextContent('$8,000.00');
    expect(screen.queryByText('Failed to fetch net worth')).not.toBeInTheDocument();
  });

  it('does not read as "no history yet" when the request failed', async () => {
    getNetWorth.mockRejectedValueOnce({
      response: { status: 500, data: { error: 'Failed to fetch net worth' } },
    });

    renderChart();

    expect(await screen.findByText('Failed to fetch net worth')).toBeInTheDocument();
    expect(
      screen.queryByText(/Net worth history starts after your first sync/)
    ).not.toBeInTheDocument();
  });
});
