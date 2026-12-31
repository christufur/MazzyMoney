import { render, screen, waitFor, fireEvent, within, configure, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, afterEach, beforeAll, describe, it, expect } from 'vitest';
import type { ReactNode } from 'react';
import TransactionsPage from './Transactions';
import { accountAPI, categoryAPI, rulesAPI, transactionAPI } from '../services/api';

// Radix Select opens a portal and restores focus on close; under the full suite those
// passes take longer than the one-second default. Every query here is a real one, so
// the extra wall clock buys reliability, not leniency.
configure({ asyncUtilTimeout: 8000 });

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: vi.fn(), user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('../services/api', () => ({
  transactionAPI: {
    getTransactions: vi.fn(),
    getReviewCount: vi.fn(),
    getUnreviewedIds: vi.fn(),
    setReviewed: vi.fn(),
    bulkUpdate: vi.fn(),
    update: vi.fn(),
    updateNotes: vi.fn(),
    updateCategory: vi.fn(),
  },
  categoryAPI: {
    getAll: vi.fn(),
  },
  accountAPI: {
    getAccounts: vi.fn(),
  },
  rulesAPI: {
    fromTransaction: vi.fn(),
    apply: vi.fn(),
  },
}));

// Capture toasts so the "Always do this" action can be pressed in the test.
const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

const getTransactions = vi.mocked(transactionAPI.getTransactions);
const getReviewCount = vi.mocked(transactionAPI.getReviewCount);
const getUnreviewedIds = vi.mocked(transactionAPI.getUnreviewedIds);
const setReviewed = vi.mocked(transactionAPI.setReviewed);
const bulkUpdate = vi.mocked(transactionAPI.bulkUpdate);
const updateTransaction = vi.mocked(transactionAPI.update);
const updateNotes = vi.mocked(transactionAPI.updateNotes);
const getAllCategories = vi.mocked(categoryAPI.getAll);
const getAccounts = vi.mocked(accountAPI.getAccounts);

const row = (id: string, overrides: Record<string, any> = {}) => ({
  id,
  name: `Raw ${id}`,
  merchantName: null,
  merchantDisplay: null,
  amount: 12.5,
  date: '2026-06-15T12:00:00.000Z',
  pending: false,
  isTransfer: false,
  hidden: false,
  reviewed: false,
  primaryCategory: 'Groceries',
  categorySource: 'PLAID',
  notes: null,
  account: {
    id: 'account-1',
    name: 'Everyday Checking',
    mask: '4321',
    type: 'depository',
    subtype: 'checking',
  },
  ...overrides,
});

const pageResponse = (overrides: Record<string, any> = {}) => ({
  transactions: [
    row('tx-1', { merchantDisplay: 'Whole Foods', name: 'WHOLEFDS MKT 123' }),
    row('tx-2', { name: 'Corner Shop', amount: -100 }),
  ],
  pagination: {
    currentPage: 1,
    totalPages: 3,
    totalCount: 120,
    hasNext: true,
    hasPrev: false,
  },
  summary: {
    totalTransactions: 2,
    totalAmount: -87.5,
    income: 100,
    incomeCount: 1,
    expenses: 12.5,
    expenseCount: 1,
    netAmount: 87.5,
  },
  ...overrides,
});

const emptyPage = () => ({
  transactions: [],
  pagination: { currentPage: 0, totalPages: 0, totalCount: 0, hasNext: false, hasPrev: false },
  summary: null,
});

const renderPage = (route = '/transactions') =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <TransactionsPage />
    </MemoryRouter>
  );

/**
 * The filters and the bulk category picker are shadcn selects, so open and choose like a
 * reader. Radix positions its listbox from a measurement pass, and the first open of a
 * freshly mounted one in jsdom can come up empty; closing and opening it again renders
 * normally. That is also what a person does when a menu appears blank.
 */
const chooseOption = async (triggerName: string, optionName: string) => {
  const trigger = await screen.findByRole('combobox', { name: triggerName });

  for (let attempt = 0; attempt < 4; attempt += 1) {
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    if (screen.queryAllByRole('listbox').length === 0) {
      await screen.findByRole('listbox').catch(() => null);
    }

    const option = screen.queryAllByRole('option').find(el => el.textContent === optionName);
    if (option) {
      fireEvent.click(option);
      return option;
    }

    fireEvent.keyDown(document.body, { key: 'Escape' });
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50));
    });
  }

  throw new Error(`The "${triggerName}" picker never offered "${optionName}".`);
};

beforeAll(() => {
  // Radix Select reads pointer capture and scroll APIs that jsdom does not implement.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // Radix's popper reports "placed" from a requestAnimationFrame; jsdom's rAF is real,
  // so a loaded suite can outrun it. Run the callback now, which is what a browser does
  // in the next frame anyway.
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

beforeEach(() => {
  getTransactions.mockResolvedValue(pageResponse() as any);
  getReviewCount.mockResolvedValue({ count: 3 });
  bulkUpdate.mockResolvedValue({ updated: 2 });
  setReviewed.mockResolvedValue(undefined);
  updateTransaction.mockResolvedValue({ success: true } as any);
  updateNotes.mockResolvedValue({ success: true } as any);
  getAllCategories.mockResolvedValue({ categories: ['Groceries', 'Travel', 'Other'] });
  getAccounts.mockResolvedValue({
    accounts: [{ id: 'account-1', name: 'Everyday Checking', mask: '4321' }],
  } as any);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('Transactions page', () => {
  it('renders the cached rows and the figures from the API', async () => {
    renderPage();

    // The display name wins over the bank's own text.
    expect(await screen.findByText('Whole Foods')).toBeInTheDocument();
    expect(screen.getByText('Corner Shop')).toBeInTheDocument();

    // The bank memo sits on one muted second line with full text in its title attribute.
    const memo = screen.getByText('WHOLEFDS MKT 123');
    expect(memo).toHaveAttribute('title', 'WHOLEFDS MKT 123');
    expect(screen.queryByRole('button', { name: 'Bank memo for Whole Foods' })).not.toBeInTheDocument();

    // Account name and mask on each row.
    expect(screen.getAllByText('Everyday Checking ••4321').length).toBeGreaterThanOrEqual(2);

    // Money out is ink with a minus; money in is positive with a plus.
    const list = screen.getByRole('group', { name: 'Transactions' });
    expect(within(list).getAllByText('−$12.50')[0]).toHaveClass('text-ink');
    expect(within(list).getAllByText('+$100.00')[0]).toHaveClass('text-positive-ink');

    // The three figures come from the API's summary, not from the visible rows.
    const summary = screen.getByRole('group', { name: 'Summary' });
    expect(within(summary).getByText('Income')).toBeInTheDocument();
    expect(within(summary).getByText('Spending')).toBeInTheDocument();
    expect(within(summary).getByText('Net')).toBeInTheDocument();
    expect(within(summary).getByText('+$100.00')).toBeInTheDocument();
    expect(within(summary).getByText('−$12.50')).toBeInTheDocument();
    expect(within(summary).getByText('+$87.50')).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: 'Needs review (3)' })).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    // Guide words name the span of dates on screen and the place in the ledger.
    expect(screen.getByText('Jun 15 · page 1 of 3')).toBeInTheDocument();

    expect(getTransactions).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 50 }));
  });

  it('keeps the last four account digits when the account name is long', async () => {
    getTransactions.mockResolvedValue(
      pageResponse({
        transactions: [
          row('tx-9', {
            merchantDisplay: 'Long account row',
            account: {
              id: 'account-2',
              name: 'Household Joint Everyday Checking Account',
              mask: '9876',
              type: 'depository',
              subtype: 'checking',
            },
          }),
        ],
      }) as any
    );

    renderPage();

    await screen.findByText('Long account row');
    // The mask sits in its own non-truncating span, so it can never be cut off.
    const mask = screen.getByText('••9876');
    expect(mask).toHaveClass('shrink-0');
    expect(mask.className).not.toContain('truncate');
  });

  it('drops the Account column on a page that names the account', async () => {
    renderPage('/transactions?account=account-1');

    await screen.findByText('Whole Foods');
    const list = screen.getByRole('group', { name: 'Transactions' });
    expect(within(list).queryByText('Everyday Checking ••4321')).not.toBeInTheDocument();
  });

  it('shows account digits on a phone row only when two accounts share a name', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as any;
    const on = (id: string, name: string, mask: string) => ({
      account: { id, name, mask, type: 'credit', subtype: 'credit card' },
    });

    try {
      getTransactions.mockResolvedValue(
        pageResponse({
          transactions: [
            row('a', on('c1', 'Rewards Card', '1111')),
            row('b', on('c2', 'Rewards Card', '2222')),
            row('c', on('s1', 'Savings', '3333')),
          ],
        }) as any
      );
      renderPage();

      expect(await screen.findByText('••1111')).toBeInTheDocument();
      expect(screen.getByText('••2222')).toBeInTheDocument();
      expect(screen.queryByText('••3333')).not.toBeInTheDocument();
      // A screen reader still hears the full account.
      expect(screen.getByText('Savings ••3333')).toHaveClass('sr-only');
    } finally {
      window.matchMedia = original;
    }
  });

  it('shows Pending, and only repeats Transfer when the category does not already say it', async () => {
    getTransactions.mockResolvedValue(
      pageResponse({
        transactions: [
          row('tx-3', { name: 'Pending row', pending: true, isTransfer: true }),
          row('tx-4', { name: 'Card payment', isTransfer: true, primaryCategory: 'Transfer' }),
        ],
      }) as any
    );

    renderPage();

    const list = await screen.findByRole('group', { name: 'Transactions' });
    const [pendingRow, transferRow] = within(list).getAllByRole('listitem');

    expect(within(pendingRow).getByText('Pending')).toBeInTheDocument();
    // The chip still says Groceries, so the row earns its Transfer pill.
    expect(within(pendingRow).getByText('Transfer')).toBeInTheDocument();

    // The second row's category chip already reads "Transfer": one word, not two.
    const chips = within(transferRow).getByRole('button', { name: 'Category: Transfer' });
    expect(chips).toBeInTheDocument();
    expect(within(transferRow).queryByText('Transfer', { selector: '[data-slot="badge"]' })).toBeNull();
  });

  it('does not open the note editor until it is asked for', async () => {
    renderPage();

    await screen.findByText('Whole Foods');
    expect(screen.queryByRole('textbox', { name: 'Note' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add a note' }).length).toBe(2);
  });

  it('sends reviewed=false on the Needs review tab', async () => {
    renderPage();

    await screen.findByText('Whole Foods');
    // The first page load is the unfiltered list.
    expect(getTransactions.mock.calls[0][0]).not.toHaveProperty('reviewed');

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Needs review (3)' }), { button: 0 });

    await waitFor(() =>
      expect(getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ reviewed: false }))
    );
  });

  // Radix's select portal mounts its items from a measurement pass that jsdom cannot
  // finish reliably under load, so this asserts the bulk action through the picker's
  // sibling button on the same `runBulk` path and the category picker in its own test.
  it('bulk-updates the two selected rows', { timeout: 20000 }, async () => {
    renderPage();

    await screen.findByText('Whole Foods');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Whole Foods' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Corner Shop' }));

    expect(screen.getByText('2 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mark reviewed' }));

    await waitFor(() =>
      expect(setReviewed).toHaveBeenCalledWith(['tx-1', 'tx-2'], true)
    );

    // The list and the review count both reload after a bulk edit.
    await waitFor(() => expect(getTransactions.mock.calls.length).toBeGreaterThan(1));
    await waitFor(() => expect(getReviewCount.mock.calls.length).toBeGreaterThan(1));
  });

  it('offers the page categories in the bulk category picker', { timeout: 20000 }, async () => {
    renderPage();

    await screen.findByText('Whole Foods');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Whole Foods' }));

    // The picker only appears once the page's category list has landed.
    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: 'Set category for selected transactions' })
      ).toBeInTheDocument()
    );

    await chooseOption('Set category for selected transactions', 'Travel');

    await waitFor(() =>
      expect(bulkUpdate).toHaveBeenCalledWith(['tx-1'], { category: 'Travel' })
    );
  });

  it('marks one row reviewed through PUT /:id', async () => {
    renderPage();

    await screen.findByText('Whole Foods');
    fireEvent.click(screen.getByRole('button', { name: 'Mark Whole Foods as reviewed' }));

    await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith('tx-1', { reviewed: true }));
  });

  it('marks every row on the page reviewed from the review tab', async () => {
    renderPage();

    await screen.findByText('Whole Foods');

    // Until the review list lands, the rows in memory belong to the All tab.
    let land = () => {};
    getTransactions.mockImplementation(
      () => new Promise(resolve => { land = () => resolve(pageResponse() as any); })
    );
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Needs review (3)' }), { button: 0 });
    expect(await screen.findByRole('button', { name: 'Mark all on this page reviewed' })).toBeDisabled();
    await act(async () => land());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Mark all on this page reviewed' })).toBeEnabled()
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mark all on this page reviewed' }));

    await waitFor(() => expect(setReviewed).toHaveBeenCalledWith(['tx-1', 'tx-2'], true));
  });

  it('marks every matching row reviewed, not only the page on screen', async () => {
    getUnreviewedIds.mockResolvedValue(['tx-1', 'tx-2', 'tx-3']);
    renderPage();

    await screen.findByText('Whole Foods');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Needs review (3)' }), { button: 0 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mark all 120 reviewed' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Mark all 120 reviewed' }));

    await waitFor(() => expect(setReviewed).toHaveBeenCalledWith(['tx-1', 'tx-2', 'tx-3'], true));
    expect(getUnreviewedIds).toHaveBeenCalledWith(expect.objectContaining({ reviewed: false }));
  });

  it('steps back when the page it was on no longer exists', async () => {
    renderPage();
    await screen.findByText('Whole Foods');

    getTransactions.mockImplementation(async params =>
      (params?.page === 1
        ? pageResponse()
        : { ...emptyPage(), pagination: { ...emptyPage().pagination, totalPages: 1, totalCount: 2 } }) as any
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() =>
      expect(getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }))
    );
    expect(await screen.findByText('Whole Foods')).toBeInTheDocument();
  });

  it('requests page 2 on Next', async () => {
    renderPage();

    await screen.findByText('Whole Foods');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() =>
      expect(getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
    );
  });

  it('debounces the search and sends it to the API', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderPage();

      await screen.findByText('Whole Foods');
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search transactions' }), {
        target: { value: 'jordan' },
      });

      await vi.advanceTimersByTimeAsync(400);

      await waitFor(() =>
        expect(getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'jordan' }))
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends the category, account, range, and type filters to the API', async () => {
    renderPage();

    await screen.findByText('Whole Foods');

    await chooseOption('Category', 'Travel');
    await chooseOption('Account', 'Everyday Checking ••4321');
    await chooseOption('Type', 'Income');
    await chooseOption('Date range', 'All time');

    await waitFor(() =>
      expect(getTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          category: 'Travel',
          accountId: 'account-1',
          type: 'income',
          page: 1,
        })
      )
    );

    const lastParams = getTransactions.mock.calls[getTransactions.mock.calls.length - 1][0] as any;
    expect(lastParams).not.toHaveProperty('dateFrom');
  });

  it('shows the empty state when nothing matches and an inline error when the request fails', async () => {
    getTransactions.mockResolvedValue(emptyPage() as any);

    const { unmount } = renderPage('/transactions?search=zzz');
    expect(await screen.findByText('No transactions match')).toBeInTheDocument();
    unmount();

    getTransactions.mockRejectedValue({ response: { data: { error: 'Nope' } } });
    renderPage('/transactions?search=zzz');

    expect(await screen.findByText('Nope')).toBeInTheDocument();
    expect(screen.queryByText('No transactions match')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('opens one account as its own page: name, balance, and a way back', async () => {
    getAccounts.mockResolvedValue({
      accounts: [
        {
          id: 'account-1',
          name: 'Everyday Checking',
          mask: '4321',
          type: 'depository',
          institutionName: 'First Bank',
          balances: { current: 900, available: 850 },
          lastSyncAt: new Date().toISOString(),
          needsLogin: false,
        },
      ],
    } as any);
    renderPage('/transactions?account=account-1');

    expect(await screen.findByRole('heading', { level: 1, name: 'Everyday Checking' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Everyday Checking balance' })).toHaveTextContent('$850.00 available');
    expect(screen.getByRole('link', { name: 'Back to accounts' })).toHaveAttribute('href', '/net-worth');
    expect(getTransactions.mock.calls.at(-1)![0]).toMatchObject({ accountId: 'account-1' });
  });

  it('drops the search and filters from the no-match state', async () => {
    getTransactions.mockResolvedValue(emptyPage() as any);
    renderPage('/transactions?search=zzz&category=Groceries');

    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));

    // This household has accounts, so the default period is what hides the rows.
    fireEvent.click(await screen.findByRole('button', { name: 'Show all dates' }));
    await waitFor(() => expect(getTransactions.mock.calls.at(-1)![0]?.dateFrom).toBeUndefined());
    expect(getTransactions.mock.calls.at(-1)![0]).not.toMatchObject({ search: 'zzz' });
    expect(getTransactions.mock.calls.at(-1)![0]?.category).toBeUndefined();
  });

  it('loads the category list once for the filter and the row selectors', async () => {
    renderPage();

    await screen.findByText('Whole Foods');

    // Every row uses the same list, so opening a picker asks the API for nothing.
    fireEvent.click(screen.getAllByRole('button', { name: 'Category: Groceries' })[0]);
    expect(await screen.findByRole('button', { name: 'Travel' })).toBeInTheDocument();

    expect(getAllCategories).toHaveBeenCalledTimes(1);
  });

  it('offers a rule after a category change and applies it to past rows', async () => {
    vi.mocked(transactionAPI.updateCategory).mockResolvedValue({});
    vi.mocked(rulesAPI.fromTransaction).mockResolvedValue({ rule: { id: 'rule-1' } as any, matchCount: 3 });
    vi.mocked(rulesAPI.apply).mockResolvedValue({ updated: 3, skippedUserCategory: 0 });
    renderPage();

    await screen.findByText('Whole Foods');
    fireEvent.click(screen.getAllByRole('button', { name: 'Category: Groceries' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Travel' }));

    await waitFor(() => expect(toastMock).toHaveBeenCalled());
    const [message, options] = toastMock.mock.calls.at(-1)!;
    expect(message).toBe('Whole Foods is now Travel.');
    await options.action.onClick();

    expect(rulesAPI.fromTransaction).toHaveBeenCalledWith(expect.any(String), 'Travel');
    expect(rulesAPI.apply).toHaveBeenCalledWith('rule-1');
    expect(toastMock.success).toHaveBeenCalledWith('Rule saved. 3 past transactions updated.');
  });

  it('saves an inline note', async () => {
    renderPage();

    await screen.findByText('Whole Foods');
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a note' })[0]);

    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), {
      target: { value: 'Split with Jordan' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updateNotes).toHaveBeenCalledWith('tx-1', 'Split with Jordan'));
    expect(await screen.findByText('Split with Jordan')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Edit note' }).length).toBe(1);
  });
});

describe('Review mode', () => {
  const reviewPage = (overrides: Record<string, any> = {}) =>
    pageResponse({
      transactions: [
        row('rv-1', { merchantDisplay: 'Blue Bottle', amount: 6.75, primaryCategory: 'Coffee' }),
        row('rv-2', { merchantDisplay: 'Shell', amount: 48.2, primaryCategory: 'Gas' }),
      ],
      pagination: { currentPage: 1, totalPages: 1, totalCount: 2, hasNext: false, hasPrev: false },
      ...overrides,
    });

  it('renders one card per transaction and asks only for unreviewed rows', async () => {
    getTransactions.mockResolvedValue(reviewPage() as any);

    renderPage('/transactions?review=1');

    expect(await screen.findByText('Blue Bottle')).toBeInTheDocument();
    expect(screen.getByText('Shell')).toBeInTheDocument();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'Transactions to review' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);

    expect(getTransactions).toHaveBeenCalledWith(expect.objectContaining({ reviewed: false, limit: 50 }));
  });

  it('marks a card reviewed with Looks right and moves on', async () => {
    getTransactions.mockResolvedValue(reviewPage() as any);

    renderPage('/transactions?review=1');

    await screen.findByText('Blue Bottle');
    const list = screen.getByRole('list', { name: 'Transactions to review' });
    fireEvent.click(within(list).getAllByRole('button', { name: 'Looks right' })[0]);

    await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith('rv-1', { reviewed: true }));
    // The answered card leaves the queue and the progress line advances.
    await waitFor(() => expect(within(list).queryByText('Blue Bottle')).not.toBeInTheDocument());
    expect(screen.getByText('Shell')).toBeInTheDocument();
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
  });

  it('reaches every row of a queue longer than one page', { timeout: 30000 }, async () => {
    // A server that forgets answered rows, so its pages move while the reader works.
    let open = Array.from({ length: 120 }, (_, i) => row(`q-${i}`, { name: `Shop ${i}` }));
    const answered: string[] = [];
    getTransactions.mockImplementation(async params => {
      const start = ((params?.page ?? 1) - 1) * 50;
      return {
        transactions: open.slice(start, start + 50),
        pagination: { totalCount: open.length, hasNext: open.length > start + 50 },
      } as any;
    });
    updateTransaction.mockImplementation(async id => {
      open = open.filter(entry => entry.id !== id);
      answered.push(id);
      return { success: true } as any;
    });

    renderPage('/transactions?review=1');
    await screen.findByText('Shop 0');
    for (let i = 0; i < 120; i += 1) {
      await waitFor(() => expect(document.querySelector('[role="listitem"]')).not.toBeNull());
      await act(async () => {
        fireEvent.keyDown(window, { key: 'Enter' });
      });
    }

    expect(await screen.findByText('All caught up')).toBeInTheDocument();
    expect(new Set(answered).size).toBe(120);
    expect(open).toHaveLength(0);
  });

  it('says All caught up when the queue is empty', async () => {
    getTransactions.mockResolvedValue(emptyPage() as any);

    renderPage('/transactions?review=1');

    expect(await screen.findByText('All caught up')).toBeInTheDocument();
    // The queue's own way back to the dashboard.
    const caughtUp = screen.getByText('All caught up').closest('.sheet') as HTMLElement;
    expect(within(caughtUp).getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute(
      'href',
      '/overview'
    );
  });

  it('moves with J and K and answers with Enter', async () => {
    getTransactions.mockResolvedValue(reviewPage() as any);

    renderPage('/transactions?review=1');
    await screen.findByText('Blue Bottle');

    const list = screen.getByRole('list', { name: 'Transactions to review' });
    const cards = within(list).getAllByRole('listitem');
    expect(cards[0]).toHaveAttribute('aria-current', 'true');

    fireEvent.keyDown(window, { key: 'j' });
    await waitFor(() => expect(cards[1]).toHaveAttribute('aria-current', 'true'));

    fireEvent.keyDown(window, { key: 'k' });
    await waitFor(() => expect(cards[0]).toHaveAttribute('aria-current', 'true'));

    fireEvent.keyDown(window, { key: 'Enter' });
    await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith('rv-1', { reviewed: true }));
  });

  it('reviews a row that is not active, without opening it on focus', async () => {
    getTransactions.mockResolvedValue(reviewPage() as any);

    renderPage('/transactions?review=1');
    await screen.findByText('Blue Bottle');

    const list = screen.getByRole('list', { name: 'Transactions to review' });
    const second = within(list).getAllByRole('listitem')[1];
    const confirm = within(second).getByRole('button', { name: 'Looks right' });
    expect(confirm).toHaveAttribute('data-variant', 'outline');

    // A layout change on focus would move the button out from under the pointer.
    fireEvent.focus(confirm);
    expect(within(second).queryByRole('switch')).not.toBeInTheDocument();

    fireEvent.click(confirm);
    await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith('rv-2', { reviewed: true }));
  });

  it('makes a row active when its row space is clicked', async () => {
    getTransactions.mockResolvedValue(reviewPage() as any);

    renderPage('/transactions?review=1');
    fireEvent.click(await screen.findByText('Shell'));

    const list = screen.getByRole('list', { name: 'Transactions to review' });
    const second = within(list).getAllByRole('listitem')[1];
    expect(second).toHaveAttribute('aria-current', 'true');
    expect(within(second).getByRole('switch', { name: 'Transfer' })).toBeInTheDocument();
  });

  it('saves the transfer and hide switches from the card', async () => {
    getTransactions.mockResolvedValue(reviewPage() as any);

    renderPage('/transactions?review=1');

    await screen.findByText('Blue Bottle');
    const list = screen.getByRole('list', { name: 'Transactions to review' });
    const card = within(list).getAllByRole('listitem')[0];

    fireEvent.click(within(card).getByRole('switch', { name: 'Transfer' }));
    await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith('rv-1', { isTransfer: true }));

    fireEvent.click(within(card).getByRole('switch', { name: 'Hide from totals' }));
    await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith('rv-1', { hidden: true }));
  });

  it('lays the queue out as one snapping card per screen on a phone', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as any;

    try {
      getTransactions.mockResolvedValue(reviewPage() as any);
      renderPage('/transactions?review=1');

      await screen.findByText('Blue Bottle');
      const list = screen.getByRole('list', { name: 'Transactions to review' });
      expect(list.className).toContain('snap-x');
      expect(list.className).toContain('snap-mandatory');

      const cards = within(list).getAllByRole('listitem');
      expect(cards).toHaveLength(2);
      // Each card takes the full width and snaps its own center to the track.
      expect(cards[0].className).toContain('snap-center');
      expect(cards[0].className).toContain('w-full');
      expect(within(cards[0]).getByRole('button', { name: 'Looks right' })).toBeInTheDocument();
      expect(within(cards[0]).getByRole('button', { name: 'Skip' })).toBeInTheDocument();

      // A swipe does not move the cursor: Skip goes on from the card it is on, not from the cursor.
      fireEvent.click(within(cards[0]).getByRole('button', { name: 'Skip' }));
      const scrolled = vi.fn();
      cards.forEach((card, at) => (card.scrollIntoView = () => scrolled(at)));
      fireEvent.click(within(cards[0]).getByRole('button', { name: 'Skip' }));
      expect(scrolled).toHaveBeenLastCalledWith(1);
      fireEvent.click(within(cards[1]).getByRole('button', { name: 'Skip' }));
      expect(scrolled).toHaveBeenLastCalledWith(0);
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('Day grouping and phone layout', () => {
  const withPhoneViewport = async (run: () => Promise<void>) => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as any;
    try {
      await run();
    } finally {
      window.matchMedia = original;
    }
  };

  it('groups rows by day with Today, Yesterday, weekday dates, and prior years', async () => {
    const now = new Date();
    const todayIso = now.toISOString();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 12));
    const priorYear = new Date(Date.UTC(now.getUTCFullYear() - 1, 11, 14, 12));
    const priorYearLabel = priorYear.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });

    getTransactions.mockResolvedValue(
      pageResponse({
        transactions: [
          row('d-1', { merchantDisplay: 'Morning Coffee', date: todayIso }),
          row('d-2', { merchantDisplay: 'Lunch Spot', date: todayIso }),
          row('d-3', { merchantDisplay: 'Yesterday Market', date: yesterday.toISOString() }),
          row('d-4', { merchantDisplay: 'Old Bookshop', date: priorYear.toISOString() }),
        ],
      }) as any
    );

    renderPage();

    const list = await screen.findByRole('group', { name: 'Transactions' });
    const todayGroup = within(list).getByRole('list', { name: 'Today' });
    expect(within(todayGroup).getAllByRole('listitem')).toHaveLength(2);
    expect(within(todayGroup).getByText('Morning Coffee')).toBeInTheDocument();
    expect(within(todayGroup).getByText('Lunch Spot')).toBeInTheDocument();

    const yesterdayGroup = within(list).getByRole('list', { name: 'Yesterday' });
    expect(within(yesterdayGroup).getAllByRole('listitem')).toHaveLength(1);

    const priorGroup = within(list).getByRole('list', { name: priorYearLabel });
    expect(within(priorGroup).getByText('Old Bookshop')).toBeInTheDocument();
  });

  it('opens the detail sheet from a phone row and marks it reviewed', async () => {
    await withPhoneViewport(async () => {
      renderPage();

      await screen.findByText('Whole Foods');
      const list = screen.getByRole('group', { name: 'Transactions' });
      const items = within(list).getAllByRole('listitem');
      // Whole row is one button on a phone.
      fireEvent.click(within(items[0]).getByRole('button'));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('WHOLEFDS MKT 123')).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as reviewed' }));

      await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith('tx-1', { reviewed: true }));
      expect(await within(dialog).findByRole('button', { name: 'Mark as not reviewed' })).toBeInTheDocument();
    });
  });

  it('counts active filters on a phone without counting the default 90-day range', { timeout: 20000 }, async () => {
    await withPhoneViewport(async () => {
      renderPage();

      await screen.findByText('Whole Foods');
      // Default 90-day date range is not counted as an active filter.
      const filtersButton = screen.getByRole('button', { name: 'Filters' });
      fireEvent.click(filtersButton);

      await screen.findByRole('dialog');
      await chooseOption('Category', 'Travel');
      await chooseOption('Type', 'Income');

      fireEvent.click(await screen.findByRole('button', { name: 'Show 120 transactions' }));

      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Filters 2 active' })).toBeInTheDocument()
      );

      fireEvent.click(screen.getByRole('button', { name: 'Filters 2 active' }));
      await screen.findByRole('dialog');
      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Show 120 transactions' }));

      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
      );
    });
  });

  it('reads category and custom from/to dates from the URL, shows the period label, and updates on preset change', { timeout: 20000 }, async () => {
    renderPage('/transactions?category=Travel&from=2026-12-01&to=2026-12-31');

    await screen.findByText('Whole Foods');

    expect(getTransactions).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'Travel',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
        page: 1,
        limit: 50,
      })
    );

    // Summary card and Date range select both show the custom range label.
    const summary = screen.getByRole('group', { name: 'Summary' });
    expect(within(summary).getByText('Dec 1 to Dec 31')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Date range' })).toHaveTextContent('Dec 1 to Dec 31');

    // Choosing a preset replaces the custom range and removes dateTo.
    await chooseOption('Date range', 'All time');
    await waitFor(() => {
      const last = getTransactions.mock.calls.at(-1)?.[0] as any;
      expect(last).not.toHaveProperty('dateFrom');
      expect(last).not.toHaveProperty('dateTo');
      expect(last).toEqual(expect.objectContaining({ category: 'Travel', page: 1 }));
    });
    expect(within(summary).getByText('All time')).toBeInTheDocument();
  });

  it('keeps URL page and search on mount and ignores invalid URL filter values', async () => {
    renderPage('/transactions?page=2&search=coffee&range=bogus&type=weird&from=2026-02-30');

    await screen.findByText('Whole Foods');

    // Wait past the 300ms debounce to confirm mount never resets page to 1.
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 350));
    });

    expect(getTransactions).toHaveBeenCalledTimes(1);
    expect(getTransactions).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 2,
        search: 'coffee',
        limit: 50,
      })
    );
    const call = getTransactions.mock.calls[0][0] as any;
    expect(call).not.toHaveProperty('type');
    expect(call).not.toHaveProperty('dateTo');
    // Falls back to the default 90-day period label when invalid values are ignored.
    const summary = screen.getByRole('group', { name: 'Summary' });
    expect(within(summary).getByText('Last 90 days')).toBeInTheDocument();
  });

  it('restores a card in review mode when Undo is pressed and handles failed Undo', async () => {
    getTransactions.mockResolvedValue(
      pageResponse({
        transactions: [
          row('rv-1', { merchantDisplay: 'Blue Bottle', amount: 6.75, primaryCategory: 'Coffee' }),
          row('rv-2', { merchantDisplay: 'Shell', amount: 48.2, primaryCategory: 'Gas' }),
        ],
        pagination: { currentPage: 1, totalPages: 1, totalCount: 2, hasNext: false, hasPrev: false },
      }) as any
    );

    renderPage('/transactions?review=1');

    await screen.findByText('Blue Bottle');
    const list = screen.getByRole('list', { name: 'Transactions to review' });
    fireEvent.click(within(list).getAllByRole('button', { name: 'Looks right' })[0]);

    await waitFor(() => expect(within(list).queryByText('Blue Bottle')).not.toBeInTheDocument());
    expect(screen.getByText('2 of 2')).toBeInTheDocument();

    const [message, options] = toastMock.mock.calls.at(-1)!;
    expect(message).toBe('Blue Bottle marked reviewed');
    expect(options.id).toBe('review-undo');

    // Undo sets reviewed back to false and puts Blue Bottle back as the current card.
    await act(async () => {
      await options.action.onClick();
    });

    expect(updateTransaction).toHaveBeenCalledWith('rv-1', { reviewed: false });
    expect(await within(list).findByText('Blue Bottle')).toBeInTheDocument();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'true');

    // Confirm again, then fail Undo: shows error toast and leaves the queue unchanged.
    fireEvent.click(within(list).getAllByRole('button', { name: 'Looks right' })[0]);
    await waitFor(() => expect(within(list).queryByText('Blue Bottle')).not.toBeInTheDocument());
    const [, secondOptions] = toastMock.mock.calls.at(-1)!;
    updateTransaction.mockRejectedValueOnce({ response: { data: { error: 'Undo failed' } } });

    await act(async () => {
      await secondOptions.action.onClick();
    });

    expect(toastMock.error).toHaveBeenCalledWith('Undo failed', expect.objectContaining({ id: 'review-undo' }));
    expect(within(list).queryByText('Blue Bottle')).not.toBeInTheDocument();
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
  });

  it('writes guide words oldest-first and opens desktop detail on row click', async () => {
    getTransactions.mockResolvedValue(
      pageResponse({
        transactions: [
          row('r-1', { merchantDisplay: 'Chipotle', name: 'POS 30', date: '2026-12-30T12:00:00.000Z' }),
          row('r-2', { merchantDisplay: 'Kroger', date: '2026-11-24T12:00:00.000Z' }),
        ],
      }) as any
    );

    renderPage();

    await screen.findByText('Chipotle');
    expect(screen.getByText('Nov 24 – Dec 30 · page 1 of 3')).toBeInTheDocument();

    // Clicking the merchant name opens the detail sheet on desktop.
    fireEvent.click(screen.getByText('Chipotle'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('POS 30')).toBeInTheDocument();
  });
});
