import type { ReactNode } from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, describe, it, expect } from 'vitest';
import InsightsPage from './Insights';
import { analyticsAPI, transactionAPI } from '../services/api';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: vi.fn(), user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));

// jsdom has no layout, so ResponsiveContainer would measure 0x0 and draw nothing.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <actual.ResponsiveContainer width={600} height={240}>
        {children}
      </actual.ResponsiveContainer>
    ),
  };
});

vi.mock('../services/api', () => ({
  transactionAPI: {
    getTransactions: vi.fn(),
    getSpendingByCategory: vi.fn(),
    getMonthlyTrends: vi.fn(),
    getReviewCount: vi.fn().mockResolvedValue({ count: 0 }),
  },
  analyticsAPI: {
    getInsights: vi.fn(),
    getMerchants: vi.fn(),
  },
}));

const getTransactions = vi.mocked(transactionAPI.getTransactions);
const getSpendingByCategory = vi.mocked(transactionAPI.getSpendingByCategory);
const getMonthlyTrends = vi.mocked(transactionAPI.getMonthlyTrends);
const getInsights = vi.mocked(analyticsAPI.getInsights);
const getMerchants = vi.mocked(analyticsAPI.getMerchants);

const listResponse = (income: number, expenses: number) => ({
  transactions: [],
  pagination: { currentPage: 1, totalPages: 1, totalCount: 0, hasNext: false, hasPrev: false },
  summary: {
    totalTransactions: 0,
    totalAmount: 0,
    income,
    incomeCount: 1,
    expenses,
    expenseCount: 4,
    netAmount: income - expenses,
  },
});

const categoryRows = [
  { category: 'Housing', amount: 1400, transactionCount: 1 },
  { category: 'Groceries', amount: 600, transactionCount: 9 },
  { category: 'Transportation', amount: 200, transactionCount: 5 },
];

const trends = [
  { month: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }), income: 5000, expenses: 2200 },
];

const renderPage = (initialEntry = '/insights') =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <InsightsPage />
    </MemoryRouter>
  );

/**
 * Pretend a viewport `matches` the query. jsdom has no layout, so the chart reads the media
 * query itself; this is the only way to prove the phone branch is what a phone gets.
 */
const stubViewport = (matches: boolean) => {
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

/** The start of the period the page asks for, counted from the same clock the page uses. */
const monthsAgoStart = (monthsBack: number) => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`;
};

describe('Reports page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTransactions.mockResolvedValue(listResponse(5000, 2200));
    getSpendingByCategory.mockResolvedValue(categoryRows);
    getMonthlyTrends.mockResolvedValue(trends);
    getInsights.mockResolvedValue({ insights: [] });
    getMerchants.mockResolvedValue({ merchants: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws each section of the report as its own card under the page title', async () => {
    const { container } = renderPage();
    await screen.findByTestId('category-ledger');

    const sheets = container.querySelectorAll('section.sheet');
    expect(sheets).toHaveLength(6);
    expect(screen.getByRole('heading', { name: 'Spending by category' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Income and spending' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cash flow' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Changes this month' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Top merchants' })).toBeInTheDocument();

    // One title only, and it comes from the layout.
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Reports');
  });

  it('renders income, spending, and net from the summary', async () => {
    renderPage();

    const figures = await screen.findByTestId('figures');
    expect(within(figures).getByText('Income')).toBeInTheDocument();
    expect(within(figures).getByText('$5,000')).toBeInTheDocument();
    expect(within(figures).getByText('Spending')).toBeInTheDocument();
    expect(within(figures).getByText('$2,200')).toBeInTheDocument();
    expect(within(figures).getByText('Net')).toBeInTheDocument();
    expect(within(figures).getByText('$2,800')).toBeInTheDocument();
    expect(screen.getByText('You kept 56% of your income.')).toBeInTheDocument();
  });

  it('shows a negative net with a real minus sign, never negative', async () => {
    getTransactions.mockResolvedValue(listResponse(1000, 1600));
    renderPage();

    const figures = await screen.findByTestId('figures');
    const net = within(figures).getByText('−$600');
    expect(net).toBeInTheDocument();
    expect(net.className).not.toContain('text-negative');
    expect(screen.getByText('Spending was 60% more than income.')).toBeInTheDocument();
  });

  it('ranks the category ledger from the largest category down', async () => {
    renderPage();

    const ledger = await screen.findByTestId('category-ledger');
    const names = Array.from(ledger.querySelectorAll('li')).map((row) =>
      row.querySelector('[data-role="category-name"]')?.textContent
    );
    expect(names).toEqual(['Housing', 'Groceries', 'Transportation']);

    // The largest category is 100% of the bar scale and 64% of spending.
    const first = ledger.querySelectorAll('li')[0];
    expect(within(first as HTMLElement).getByText('$1,400.00')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText('64%')).toBeInTheDocument();
  });

  it('draws the spending bars in ink, never positive', async () => {
    renderPage();

    const ledger = await screen.findByTestId('category-ledger');
    const bars = Array.from(ledger.querySelectorAll<HTMLElement>('[data-bar-fill="spending"]'));

    // Spending is ink everywhere; positive is only money in and money kept.
    expect(bars).toHaveLength(3);
    bars.forEach((bar) => {
      expect(bar.className).toContain('bg-ink');
      expect(bar.className).not.toContain('bg-positive');
    });
  });

  it('puts each category bar on its own full-width line under the name', async () => {
    renderPage();

    const ledger = await screen.findByTestId('category-ledger');
    const row = ledger.querySelectorAll('li')[0] as HTMLElement;
    const track = row.querySelector<HTMLElement>('[data-bar="spending"]');
    const fill = row.querySelector<HTMLElement>('[data-bar-fill="spending"]');

    expect(track?.className).toContain('w-full');
    expect(track?.className).toContain('basis-full');
    // The bar is as long as the percent beside it says.
    const percent = parseInt(within(row).getByText(/^\d+%$/).textContent ?? '', 10);
    expect(Math.round(parseFloat(fill?.style.width ?? ''))).toBe(percent);
    // The fill is spending, so it is ink.
    expect(fill?.className).toContain('bg-ink');
  });

  it('rolls categories past the eighth into Other', async () => {
    const rows = Array.from({ length: 9 }, (_, index) => ({
      category: `Category ${index + 1}`,
      amount: 100 - index,
    }));
    getSpendingByCategory.mockResolvedValue(rows);
    // The summary is the whole period, so the rows add up to it here.
    getTransactions.mockResolvedValue(listResponse(1000, rows.reduce((sum, row) => sum + row.amount, 0)));

    renderPage();

    const ledger = await screen.findByTestId('category-ledger');
    const names = Array.from(ledger.querySelectorAll('li')).map((row) =>
      row.querySelector('[data-role="category-name"]')?.textContent
    );
    expect(names).toHaveLength(9);
    expect(names[8]).toBe('Other');
    // The ninth category is folded into Other, so the rolled-up row is not a single-category link.
    const otherRow = ledger.querySelectorAll('li')[8] as HTMLElement;
    expect(within(otherRow).getByText('$92.00')).toBeInTheDocument();
    expect(within(otherRow).queryByRole('link')).not.toBeInTheDocument();
  });

  it('keeps the ledger honest when spending has no category', async () => {
    getSpendingByCategory.mockResolvedValue([{ category: 'Housing', amount: 1000 }]);
    getTransactions.mockResolvedValue(listResponse(2000, 1500));

    renderPage();

    const ledger = await screen.findByTestId('category-ledger');
    await waitFor(() => {
      expect(within(ledger).getByText('Not categorized')).toBeInTheDocument();
    });
    expect(within(ledger).getByText('$500.00')).toBeInTheDocument();
    const uncategorizedRow = ledger.querySelectorAll('li')[1] as HTMLElement;
    expect(within(uncategorizedRow).queryByRole('link')).not.toBeInTheDocument();
  });

  it('links real categories, changes, and merchants to filtered transactions', async () => {
    getInsights.mockResolvedValue({
      insights: [{ category: 'Groceries', change: 82, percentChange: 24.4 }],
    });
    getMerchants.mockResolvedValue({
      merchants: [
        { name: 'Maple Court Apartments', totalSpent: 4350, transactionCount: 1 },
        { name: 'Whole Foods', totalSpent: 600, transactionCount: 4 },
      ],
    });

    renderPage();

    const ledger = await screen.findByTestId('category-ledger');
    const housingLink = within(ledger).getByRole('link', { name: /Housing/ });
    expect(housingLink.getAttribute('href')).toContain('/transactions?');
    expect(housingLink.getAttribute('href')).toContain('category=Housing');
    expect(housingLink.getAttribute('href')).toContain(`from=${monthsAgoStart(2)}`);

    const changesSection = screen.getByRole('region', { name: 'Changes this month' });
    const changeLink = within(changesSection).getByRole('link', { name: /Groceries is up/ });
    expect(changeLink.getAttribute('href')).toContain('category=Groceries');
    expect(changeLink.getAttribute('href')).toContain(`from=${monthsAgoStart(0)}`);

    const merchantsSection = screen.getByRole('region', { name: 'Top merchants' });
    const merchantLink = within(merchantsSection).getByRole('link', {
      name: /Maple Court Apartments/,
    });
    expect(merchantLink.getAttribute('href')).toContain('search=Maple+Court+Apartments');
    expect(merchantLink.getAttribute('href')).toContain(`from=${monthsAgoStart(2)}`);
    expect(within(merchantsSection).getByText('1 payment')).toBeInTheDocument();
    expect(within(merchantsSection).getByText('4 payments')).toBeInTheDocument();
    expect(merchantsSection.textContent).not.toContain('purchase');
  });

  it('shows 5 merchants and a Show all 10 toggle on phone, and two 5-row columns on desktop', async () => {
    const tenMerchants = Array.from({ length: 10 }, (_, index) => ({
      name: `Merchant ${index + 1}`,
      totalSpent: 500 - index * 20,
      transactionCount: index + 1,
    }));
    getMerchants.mockResolvedValue({ merchants: tenMerchants });

    // Phone: 5 visible initially, expanding to all 10 on click.
    stubViewport(true);
    const { unmount } = renderPage();

    const phoneSection = await screen.findByRole('region', { name: 'Top merchants' });
    await waitFor(() => expect(within(phoneSection).getAllByRole('listitem')).toHaveLength(5));
    expect(within(phoneSection).queryByText('Merchant 6')).not.toBeInTheDocument();

    fireEvent.click(within(phoneSection).getByRole('button', { name: 'Show all 10' }));
    expect(within(phoneSection).getAllByRole('listitem')).toHaveLength(10);
    expect(within(phoneSection).getByText('Merchant 10')).toBeInTheDocument();

    unmount();

    // Desktop: two lists of 5 reading down each column.
    stubViewport(false);
    renderPage();

    const desktopSection = await screen.findByRole('region', { name: 'Top merchants' });
    await waitFor(() => expect(within(desktopSection).getAllByRole('list')).toHaveLength(2));
    const [leftCol, rightCol] = within(desktopSection).getAllByRole('list');
    expect(within(leftCol).getAllByRole('listitem')).toHaveLength(5);
    expect(within(leftCol).getByText('Merchant 1')).toBeInTheDocument();
    expect(within(leftCol).getByText('Merchant 5')).toBeInTheDocument();
    expect(within(rightCol).getAllByRole('listitem')).toHaveLength(5);
    expect(within(rightCol).getByText('Merchant 6')).toBeInTheDocument();
    expect(within(rightCol).getByText('Merchant 10')).toBeInTheDocument();
  });

  it('says a category is new when last month had no baseline to compare with', async () => {
    getInsights.mockResolvedValue({
      insights: [{ category: 'Food & Dining', change: 49, percentChange: null }],
    });
    renderPage();

    await screen.findByTestId('category-ledger');
    const sentence = await screen.findByText('Food & Dining is new this month ($49).');
    // No baseline means no percentage: "up 100%" would be invented.
    expect(sentence.textContent).not.toContain('100%');
    expect(sentence.textContent).not.toContain('up');
    expect(document.body.textContent).not.toContain('NaN');
    expect(document.body.textContent).not.toContain('Infinity');
  });

  it('does not print a dash for a category that has a real baseline', async () => {
    getInsights.mockResolvedValue({
      insights: [{ category: 'Groceries', change: 82, percentChange: 24.4 }],
    });
    renderPage();

    expect(
      await screen.findByText('Groceries is up $82 (24%) on last month.')
    ).toBeInTheDocument();
  });

  it('asks for the new date range when the period changes and keeps it in the URL', async () => {
    renderPage();
    await screen.findByTestId('category-ledger');

    expect(getTransactions.mock.calls[0][0]).toMatchObject({ dateFrom: monthsAgoStart(2) });

    fireEvent.click(screen.getByRole('button', { name: '1Y' }));

    await waitFor(() => {
      expect(getTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ dateFrom: monthsAgoStart(11) })
      );
    });
    expect(getSpendingByCategory).toHaveBeenLastCalledWith(
      expect.objectContaining({ dateFrom: monthsAgoStart(11) })
    );
    expect(getMerchants).toHaveBeenLastCalledWith(
      10,
      expect.objectContaining({ dateFrom: monthsAgoStart(11) })
    );
    expect(screen.getByRole('button', { name: '1Y' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reads a valid range from the address and ignores an invalid one', async () => {
    const { unmount } = renderPage('/insights?range=1y');
    await screen.findByTestId('category-ledger');

    expect(screen.getByRole('button', { name: '1Y' })).toHaveAttribute('aria-pressed', 'true');
    expect(getTransactions.mock.calls[0][0]).toMatchObject({ dateFrom: monthsAgoStart(11) });
    unmount();

    vi.clearAllMocks();
    getTransactions.mockResolvedValue(listResponse(5000, 2200));
    getSpendingByCategory.mockResolvedValue(categoryRows);
    getMonthlyTrends.mockResolvedValue(trends);
    getInsights.mockResolvedValue({ insights: [] });
    getMerchants.mockResolvedValue({ merchants: [] });

    renderPage('/insights?range=bogus');
    await screen.findByTestId('category-ledger');

    expect(screen.getByRole('button', { name: '3M' })).toHaveAttribute('aria-pressed', 'true');
    expect(getTransactions.mock.calls[0][0]).toMatchObject({ dateFrom: monthsAgoStart(2) });
  });

  it('says so when the period has no transactions', async () => {
    getTransactions.mockResolvedValue(listResponse(0, 0));
    getSpendingByCategory.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Nothing to report yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect a bank' })).toHaveAttribute('href', '/connections');
    expect(screen.getByRole('group', { name: 'Period' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Spending by category' })).not.toBeInTheDocument();
  });

  it('shows a stacked cash-flow bar instead of the diagram below 640 px', async () => {
    stubViewport(true);
    renderPage();

    const summary = await screen.findByTestId('cash-flow-summary');
    const rows = Array.from(summary.querySelectorAll('li')).map((row) => row.textContent ?? '');

    // Spent and saved as shares of income, with real amounts and percentages.
    expect(rows[0]).toContain('Spent');
    expect(rows[0]).toContain('$2,200.00');
    expect(rows[0]).toContain('44%');
    expect(rows[1]).toContain('Saved');
    expect(rows[1]).toContain('$2,800.00');
    expect(rows[1]).toContain('56%');

    // No diagram at all, and one 16px stacked bar in ink + positive.
    expect(screen.queryByTestId('cash-flow-diagram')).not.toBeInTheDocument();
    expect(document.querySelector('svg[role="img"]')).toBeNull();
    const spentBar = summary.querySelector<HTMLElement>('[data-bar-fill="spending"]');
    const savedBar = summary.querySelector<HTMLElement>('[data-bar-fill="saved"]');
    expect(spentBar?.className).toContain('bg-ink');
    expect(spentBar?.className).toContain('h-4');
    expect(savedBar?.className).toContain('bg-positive');
    expect(savedBar?.className).toContain('h-4');
  });

  it('draws an all-ink phone cash-flow bar when spending is ahead of income', async () => {
    stubViewport(true);
    getTransactions.mockResolvedValue(listResponse(1000, 1600));
    getSpendingByCategory.mockResolvedValue([{ category: 'Housing', amount: 1600 }]);
    renderPage();

    const summary = await screen.findByTestId('cash-flow-summary');
    const spentBar = summary.querySelector<HTMLElement>('[data-bar-fill="spending"]');
    expect(spentBar?.className).toContain('bg-ink');
    expect(spentBar?.style.width).toBe('100%');
    expect(summary.querySelector('[data-bar-fill="saved"]')).toBeNull();
    expect(
      screen.getByText('Spending was $600 more than income in this period.')
    ).toBeInTheDocument();
  });

  it('keeps the diagram on a wide screen', async () => {
    stubViewport(false);
    renderPage();

    expect(await screen.findByTestId('cash-flow-diagram')).toBeInTheDocument();
    expect(screen.queryByTestId('cash-flow-summary')).not.toBeInTheDocument();
  });

  it('puts every desktop label outside the bands, never on one', async () => {
    stubViewport(false);
    renderPage();

    const svg = await screen.findByTestId('cash-flow-diagram');
    await waitFor(() => {
      expect(svg.querySelectorAll('[data-role="label-name"]').length).toBeGreaterThan(0);
    });

    const nodes = Array.from(
      svg.querySelectorAll<SVGRectElement>('[data-layer="nodes"] rect')
    );
    // The node blocks are the only ink rectangles: the bands are paths.
    const blocks = nodes.map((rect) => ({
      x0: Number(rect.getAttribute('x')),
      x1: Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')),
    }));
    const leftBlock = Math.min(...blocks.map((b) => b.x0));
    const rightBlock = Math.max(...blocks.map((b) => b.x1));

    const names = Array.from(svg.querySelectorAll<SVGTextElement>('[data-role="label-name"]'));
    expect(names.length).toBeGreaterThan(1);

    names.forEach((label) => {
      const x = Number(label.getAttribute('x'));
      const anchor = label.getAttribute('text-anchor');
      // Every label sits in a gutter: left of the left-hand node, or right of the right-hand node.
      const inLeftGutter = anchor === 'end' && x <= leftBlock;
      const inRightGutter = anchor === 'start' && x >= rightBlock;
      expect(inLeftGutter || inRightGutter).toBe(true);
    });

    // The right-hand labels use the empty right side of the spread.
    const rightLabels = names.filter((label) => label.getAttribute('text-anchor') === 'start');
    expect(rightLabels.length).toBeGreaterThan(1);
    rightLabels.forEach((label) => {
      expect(Number(label.getAttribute('x'))).toBeGreaterThan(rightBlock);
    });
  });

  it('shows an inline error with a retry', async () => {
    getTransactions.mockRejectedValueOnce(new Error('offline'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the report.');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(getTransactions).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('figures')).toBeInTheDocument();
  });
});
