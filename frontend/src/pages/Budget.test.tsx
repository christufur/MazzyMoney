import type { ReactNode } from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, describe, it, expect } from 'vitest';
import BudgetPage from './Budgets';
import { budgetAPI } from '../services/api';
import type { Budget, BudgetMonthResponse } from '../services/api';
import { rangeFor } from '@/lib/money';
import { transactionsLink } from '@/lib/transactionsLink';

// Radix's Checkbox measures itself with a ResizeObserver; jsdom has none.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver = ResizeObserverStub;
}
// Radix's Select scrolls the highlighted option into view; jsdom has no layout.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: vi.fn(), user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));

// jsdom has no layout, so ResponsiveContainer would measure 0x0 and draw nothing.
// A fixed size lets the real BarChart render.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <actual.ResponsiveContainer width={400} height={128}>
        {children}
      </actual.ResponsiveContainer>
    ),
  };
});

vi.mock('../services/api', () => {
  return {
    budgetAPI: {
      getBudgets: vi.fn(),
      getSuggestions: vi.fn(),
      createBudget: vi.fn(),
      updateBudget: vi.fn(),
      deleteBudget: vi.fn(),
      getAlerts: vi.fn(),
      createAlert: vi.fn(),
      updateAlert: vi.fn(),
      deleteAlert: vi.fn().mockResolvedValue({}),
    },
    categoryAPI: {
      getAll: vi.fn().mockResolvedValue({
        categories: ['Food & Dining', 'Groceries', 'Shopping', 'Transportation', 'Entertainment', 'Bills & Utilities', 'Other'],
      }),
    },
    transactionAPI: {
      getReviewCount: vi.fn().mockResolvedValue({ count: 0 }),
      getSpendingByCategory: vi.fn().mockResolvedValue({ categories: [] }),
    },
  };
});

const getBudgets = vi.mocked(budgetAPI.getBudgets);
const getSuggestions = vi.mocked(budgetAPI.getSuggestions);
const createBudget = vi.mocked(budgetAPI.createBudget);
const updateAlert = vi.mocked(budgetAPI.updateAlert);
const createAlert = vi.mocked(budgetAPI.createAlert);
const deleteAlert = vi.mocked(budgetAPI.deleteAlert);
const deleteBudget = vi.mocked(budgetAPI.deleteBudget);

const MONTH = '2026-11';

const monthOffset = (offset: number) => {
  const now = new Date();
  return `${new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
    .toISOString()
    .slice(0, 7)}`;
};

/** The month the page opens on, which is the current UTC month. */
const currentMonth = monthOffset(0);
const previousMonth = monthOffset(-1);

const history = (month: string, budgeted = 400) =>
  Array.from({ length: 6 }, (_, index) => {
    const [year, monthNumber] = month.split('-').map(Number);
    return {
      month: new Date(Date.UTC(year, monthNumber - 6 + index, 1)).toISOString().slice(0, 7),
      budgeted,
      spent: index === 5 ? 200 : 100 + index,
    };
  });

const budget = (overrides: Partial<Budget> = {}): Budget => ({
  id: 'budget-1',
  name: 'Groceries',
  category: 'Food & Dining',
  amount: 400,
  rollover: false,
  startDate: new Date(Date.UTC(2026, 10, 1)).toISOString(),
  isActive: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  budgetAlerts: [
    {
      id: 'alert-1',
      thresholdPercent: 80,
      alertType: 'BUDGET_APPROACHING',
      isEnabled: true,
      emailEnabled: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
  month: MONTH,
  budgeted: 400,
  spent: 200,
  rolloverIn: 0,
  available: 400,
  remaining: 200,
  percentUsed: 50,
  history: history(MONTH),
  ...overrides,
});

const payload = (overrides: Partial<BudgetMonthResponse> = {}): BudgetMonthResponse => ({
  month: currentMonth,
  budgets: [budget({ month: currentMonth, history: history(currentMonth) })],
  totals: { budgeted: 400, spent: 200, available: 400, remaining: 200 },
  ...overrides,
});

const renderPage = (address = '/budgets') =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <BudgetPage />
    </MemoryRouter>
  );

/** A budget's ledger row, whose header toggles its history and actions. */
const expandRow = (id = 'budget-1') => fireEvent.click(screen.getByTestId(`budget-row-${id}`));

/**
 * Radix's Select opens from the keyboard without pointer capture, which jsdom
 * lacks. Open it, then click the option in the listbox.
 */
const pickCategory = async (dialog: HTMLElement, value: string) => {
  const trigger = within(dialog).getByRole('combobox', { name: 'Category' });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const listbox = await screen.findByRole('listbox');
  fireEvent.click(within(listbox).getByRole('option', { name: value }));
};

describe('Budgets page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getBudgets.mockResolvedValue(payload());
    createAlert.mockResolvedValue({
      alert: {
        id: 'alert-2',
        thresholdPercent: 90,
        alertType: 'SPENDING_THRESHOLD',
        isEnabled: true,
        emailEnabled: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    updateAlert.mockResolvedValue({
      alert: {
        id: 'alert-1',
        thresholdPercent: 80,
        alertType: 'BUDGET_APPROACHING',
        isEnabled: false,
        emailEnabled: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    deleteAlert.mockResolvedValue(undefined);
    deleteBudget.mockResolvedValue(undefined);
    createBudget.mockResolvedValue({ budget: budget() });
    getSuggestions.mockResolvedValue({ months: [], suggestions: [] });
  });

  it('renders the month, the three totals, and one ledger row per budget', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Groceries')).toBeInTheDocument();
    });

    expect(screen.getByTestId('budget-month')).toHaveTextContent(
      new Date(`${currentMonth}-01T00:00:00Z`).toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'long',
        year: 'numeric',
      })
    );
    expect(screen.getByTestId('budget-month-position')).toHaveTextContent('This month');

    const totals = screen.getByTestId('budget-totals');
    expect(within(totals).getByText('Budgeted')).toBeInTheDocument();
    expect(within(totals).getByTestId('budgeted-total')).toHaveTextContent('$400');
    expect(within(totals).getByText('Spent')).toBeInTheDocument();
    expect(within(totals).getByTestId('spent-total')).toHaveTextContent('$200');
    expect(within(totals).getByText('left')).toBeInTheDocument();
    expect(within(totals).getByTestId('remaining-total')).toHaveTextContent('$200');

    // One row, and its actions stay folded away until the row is opened.
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();

    expect(getBudgets).toHaveBeenCalledWith(currentMonth);
  });

  it('requests the previous month when the previous arrow is pressed', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

    getBudgets.mockResolvedValue(
      payload({
        month: previousMonth,
        budgets: [budget({ month: previousMonth, history: history(previousMonth) })],
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));

    await waitFor(() => {
      expect(getBudgets).toHaveBeenLastCalledWith(previousMonth);
    });
  });

  it('cannot go past next month', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

    const next = screen.getByRole('button', { name: 'Next month' });
    expect(next).not.toBeDisabled();

    fireEvent.click(next);

    await waitFor(() => {
      expect(getBudgets).toHaveBeenLastCalledWith(monthOffset(1));
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    });
  });

  it('marks a line that went past its amount, and says what happens next', async () => {
    getBudgets.mockResolvedValue(
      payload({
        budgets: [
          budget({
            spent: 450,
            remaining: -50,
            percentUsed: 112.5,
            history: history(currentMonth),
          }),
        ],
        totals: { budgeted: 400, spent: 450, available: 400, remaining: -50 },
      })
    );

    renderPage();

    const totals = await screen.findByTestId('budget-totals');
    expect(within(totals).getByTestId('remaining-total')).toHaveTextContent('$50');
    expect(within(totals).getByTestId('remaining-total')).toHaveClass('text-negative');
    expect(within(totals).getByText('over')).toBeInTheDocument();

    // The row says how far past it is, and the footnote says what happens next.
    expect(screen.getByText('$50 over')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Groceries went past the amount in ${new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}. It starts fresh next month.`
      )
    ).toBeInTheDocument();
  });

  it('shows the rollover amount when money carried in', async () => {
    getBudgets.mockResolvedValue(
      payload({
        budgets: [
          budget({
            rollover: true,
            rolloverIn: 75,
            available: 475,
            remaining: 275,
            history: history(currentMonth),
          }),
        ],
        totals: { budgeted: 400, spent: 200, available: 475, remaining: 275 },
      })
    );

    renderPage();

    const row = await screen.findByTestId('budget-card-budget-1');
    expect(within(row).getByTestId('rollover-budget-1')).toHaveTextContent(
      'includes $75.00 rolled over'
    );
  });

  it('hides the rollover line when nothing carried in', async () => {
    renderPage();

    await screen.findByTestId('budget-card-budget-1');
    expect(screen.queryByTestId('rollover-budget-1')).toBeNull();
  });

  it('opens a budget to show its six-month history chart', async () => {
    renderPage();

    await screen.findByTestId('budget-row-budget-1');
    expect(screen.queryByTestId('history-budget-1')).toBeNull();

    expandRow();

    const chart = await screen.findByTestId('history-budget-1');
    // Six months of spending bars, plus the dashed line where the budget sits.
    await waitFor(() => {
      expect(chart.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(6);
    });
    expect(chart.querySelector('line[stroke-dasharray]')).not.toBeNull();
    // Month labels on the axis.
    expect(chart.textContent).toContain('Nov');
  });

  it('puts every history chart on one fixed scale', async () => {
    getBudgets.mockResolvedValue(
      payload({
        budgets: [
          budget({ month: currentMonth, history: history(currentMonth) }),
          budget({
            id: 'budget-2',
            name: 'Rent',
            category: 'Housing',
            amount: 1000,
            budgeted: 1000,
            available: 1000,
            spent: 1000,
            remaining: 0,
            percentUsed: 100,
            history: history(currentMonth, 1000),
          }),
        ],
        totals: { budgeted: 1400, spent: 1200, available: 1400, remaining: 200 },
      })
    );

    renderPage();
    await screen.findByTestId('budget-row-budget-2');

    expandRow('budget-1');
    const small = await screen.findByTestId('history-budget-1');
    // The small budget's axis reaches the same top as the large one, not just its own $400.
    await waitFor(() => expect(small.textContent).toContain('$1,100'));
  });

  it('creates a budget with a rollover flag and a start month', async () => {
    vi.mocked(budgetAPI.createBudget).mockResolvedValue({ budget: budget() });

    renderPage();
    await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'New budget' }));

    const dialog = screen.getByRole('dialog', { name: 'New budget' });

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Dining out' } });
    await pickCategory(dialog, 'Food & Dining');
    fireEvent.change(within(dialog).getByLabelText('Monthly amount'), { target: { value: '250' } });
    fireEvent.click(within(dialog).getByLabelText('Roll over unused money to next month'));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save budget' }));

    await waitFor(() => {
      expect(budgetAPI.createBudget).toHaveBeenCalledWith({
        name: 'Dining out',
        category: 'Food & Dining',
        amount: 250,
        rollover: true,
        startMonth: currentMonth,
      });
    });
  });

  it('shows validation errors under the fields', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'New budget' }));
    const dialog = screen.getByRole('dialog', { name: 'New budget' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save budget' }));

    expect(await within(dialog).findByText('Give this budget a name.')).toBeInTheDocument();
    expect(within(dialog).getByText('Pick a category.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter an amount above $0.')).toBeInTheDocument();
    expect(budgetAPI.createBudget).not.toHaveBeenCalled();
  });

  it('shows a duplicate category error inline', async () => {
    vi.mocked(budgetAPI.createBudget).mockRejectedValue({
      response: { data: { error: 'You already have a budget for Food & Dining' } },
    });

    renderPage();
    await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'New budget' }));
    const dialog = screen.getByRole('dialog', { name: 'New budget' });

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Dining out' } });
    fireEvent.change(within(dialog).getByLabelText('Monthly amount'), { target: { value: '250' } });
    await pickCategory(dialog, 'Food & Dining');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save budget' }));

    await waitFor(() => {
      expect(
        within(screen.getByRole('dialog', { name: 'New budget' })).getByText(
          'You already have a budget for Food & Dining'
        )
      ).toBeInTheDocument();
    });
  });

  it('edits a budget from its expanded row', async () => {
    vi.mocked(budgetAPI.updateBudget).mockResolvedValue({ budget: budget({ name: 'Food' }) });

    renderPage();
    await screen.findByTestId('budget-row-budget-1');
    expandRow();

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit budget' });

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Food' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(budgetAPI.updateBudget).toHaveBeenCalledWith('budget-1', {
        name: 'Food',
        category: 'Food & Dining',
        amount: 400,
        rollover: false,
      });
    });
  });

  it('asks before deleting a budget', async () => {
    renderPage();
    await screen.findByTestId('budget-row-budget-1');
    expandRow();

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    const confirm = screen.getByRole('alertdialog');
    expect(within(confirm).getByText(/Groceries/)).toBeInTheDocument();
    expect(deleteBudget).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete budget' }));

    await waitFor(() => expect(deleteBudget).toHaveBeenCalledWith('budget-1'));
  });

  it('renders existing alerts and allows management', async () => {
    renderPage();

    await screen.findByTestId('budget-row-budget-1');
    expandRow();

    fireEvent.click(await screen.findByRole('button', { name: 'Alerts, 1 active' }));

    const alertsDialog = await screen.findByRole('dialog', { name: 'Alerts for Groceries' });
    expect(within(alertsDialog).getByText('Approaching budget · 80%')).toBeInTheDocument();

    fireEvent.click(within(alertsDialog).getByLabelText('On'));
    await waitFor(() => {
      expect(updateAlert).toHaveBeenCalledWith('budget-1', 'alert-1', { isEnabled: false });
    });

    fireEvent.change(within(alertsDialog).getByLabelText('At this percent'), { target: { value: '90' } });
    fireEvent.click(within(alertsDialog).getByRole('button', { name: 'Add alert' }));
    await waitFor(() => {
      expect(createAlert).toHaveBeenCalled();
    });

    // The new alert was added to the list, so there are now two Remove buttons.
    await waitFor(() => {
      expect(within(alertsDialog).getAllByRole('button', { name: 'Remove' })).toHaveLength(2);
    });
    fireEvent.click(within(alertsDialog).getAllByRole('button', { name: 'Remove' })[0]);
    await waitFor(() => {
      expect(deleteAlert).toHaveBeenCalledWith('budget-1', 'alert-1');
    });
  });

  it('offers the empty state with one sentence and one button', async () => {
    getBudgets.mockResolvedValue({
      month: currentMonth,
      budgets: [],
      totals: { budgeted: 0, spent: 0, available: 0, remaining: 0 },
    });

    renderPage();

    expect(
      await screen.findByRole('heading', {
        name: `No budgets in ${new Date(`${currentMonth}-01T00:00:00Z`).toLocaleDateString('en-US', {
          timeZone: 'UTC',
          month: 'long',
          year: 'numeric',
        })}`,
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/^A budget is a monthly amount for one category/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plan a budget' })).toBeInTheDocument();
    // The same two ways in from an empty ledger: the header row and one beside the sentence.
    expect(screen.getAllByRole('button', { name: 'Suggest budgets' })).toHaveLength(2);
  });

  it('draws the month as a normal-size control, not a second page title', async () => {
    renderPage();
    await screen.findByTestId('budget-month');

    const heading = screen.getByTestId('budget-month');
    expect(heading.tagName).toBe('H2');
    expect(heading.className).toContain('text-lg');
    expect(heading.className).not.toContain('text-title');
    // Only the layout's own title is title-size.
    expect(document.querySelectorAll('.text-title')).toHaveLength(1);
  });

  it('orders budgets with over-budget items first, then highest percent used', async () => {
    getBudgets.mockResolvedValue(
      payload({
        budgets: [
          budget({ id: 'low', name: 'Healthcare', category: 'Healthcare', spent: 40, available: 400, remaining: 360 }),
          budget({ id: 'high', name: 'Bills', category: 'Bills & Utilities', spent: 190, available: 200, remaining: 10 }),
          budget({ id: 'over', name: 'Dining', category: 'Food & Dining', spent: 256, available: 220, remaining: -36 }),
        ],
        totals: { budgeted: 820, spent: 486, available: 820, remaining: 334 },
      })
    );

    renderPage();

    await screen.findByTestId('budget-card-over');
    const items = screen.getAllByRole('listitem');
    expect(items.map((el) => el.getAttribute('data-testid'))).toEqual([
      'budget-card-over',
      'budget-card-high',
      'budget-card-low',
    ]);
  });

  it('explains rollover money in the summary when available differs from budgeted', async () => {
    getBudgets.mockResolvedValueOnce(
      payload({
        budgets: [budget({ rollover: true, rolloverIn: 890, available: 1290, remaining: 1090 })],
        totals: { budgeted: 400, spent: 200, available: 1290, remaining: 1090 },
      })
    );

    const { unmount } = renderPage();
    expect(await screen.findByTestId('rollover-total')).toHaveTextContent('+$890');
    // 400 + 890 - 200: the figures under it add up to the large one.
    expect(screen.getByTestId('remaining-total')).toHaveTextContent('$1,090');
    unmount();

    getBudgets.mockResolvedValueOnce(
      payload({
        budgets: [budget({ rollover: true, rolloverIn: -40, available: 360, remaining: 160 })],
        totals: { budgeted: 400, spent: 200, available: 360, remaining: 160 },
      })
    );

    renderPage();
    expect(await screen.findByTestId('rollover-total')).toHaveTextContent('−$40');
    expect(screen.getByText('Overspent before')).toBeInTheDocument();
  });

  it('uses "budgets" wording in the closing summary sentence', async () => {
    getBudgets.mockResolvedValue(
      payload({
        budgets: [
          budget({ id: 'over-1', name: 'Dining', category: 'Food & Dining', spent: 260, available: 220, remaining: -40 }),
          budget({ id: 'over-2', name: 'Shopping', category: 'Shopping', spent: 310, available: 300, remaining: -10 }),
        ],
        totals: { budgeted: 520, spent: 570, available: 520, remaining: -50 },
      })
    );

    renderPage();

    expect(
      await screen.findByText(/2 budgets went past the amount in .+\. What is over comes out of next month when a budget rolls over\./)
    ).toBeInTheDocument();
  });

  it('opens the month and the budget named in the address, so Back returns to them', async () => {
    renderPage('/budgets?month=2026-01&open=budget-1');

    expect(await screen.findByText('January 2026')).toBeInTheDocument();
    expect(await screen.findByTestId('budget-row-budget-1')).toHaveAttribute('aria-expanded', 'true');
    expect(budgetAPI.getBudgets).toHaveBeenCalledWith('2026-01');
  });

  it('links an expanded budget to its transactions for the month on view', async () => {
    renderPage();

    await screen.findByTestId('budget-row-budget-1');
    expandRow();

    const { dateFrom, dateTo } = rangeFor(currentMonth);
    const link = await screen.findByRole('link', { name: 'See transactions' });
    expect(link).toHaveAttribute(
      'href',
      transactionsLink({ category: 'Food & Dining', from: dateFrom, to: dateTo })
    );
  });

  describe('suggestions', () => {
    const suggestions = (
      rows: Array<{ category: string; average: number; suggested: number; monthsWithSpending?: number }>
    ) => ({
      months: ['2026-08', '2026-09', '2026-10'],
      suggestions: rows.map((row) => ({ monthsWithSpending: 3, ...row })),
    });

    it('creates the checked rows with the amounts that were typed', async () => {
      getSuggestions.mockResolvedValue(
        suggestions([
          { category: 'Groceries', average: 512.4, suggested: 520 },
          { category: 'Food & Dining', average: 233.33, suggested: 240 },
          { category: 'Transportation', average: 84, suggested: 90 },
        ])
      );

      renderPage();
      await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Suggest budgets' }));

      const dialog = await screen.findByRole('dialog', { name: 'Suggest budgets' });
      await waitFor(() => expect(within(dialog).getByText('Food & Dining')).toBeInTheDocument());

      // Each row says what the last three months cost and starts from the suggestion.
      expect(within(dialog).getByText('about $512 a month over the last 3 months')).toBeInTheDocument();
      expect(within(dialog).getByLabelText('Groceries monthly amount')).toHaveValue('520');

      // Untick one, edit another's amount, and turn on rollover for all of them.
      fireEvent.click(within(dialog).getByLabelText('Transportation'));
      fireEvent.change(within(dialog).getByLabelText('Food & Dining monthly amount'), {
        target: { value: '275' },
      });
      fireEvent.click(within(dialog).getByLabelText('Roll over unused money'));

      expect(within(dialog).getByRole('button', { name: 'Create 2 budgets' })).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Create 2 budgets' }));

      await waitFor(() => expect(createBudget).toHaveBeenCalledTimes(2));

      expect(createBudget).toHaveBeenCalledWith({
        name: 'Groceries',
        category: 'Groceries',
        amount: 520,
        rollover: true,
        startMonth: currentMonth,
      });
      expect(createBudget).toHaveBeenCalledWith({
        name: 'Food & Dining',
        category: 'Food & Dining',
        amount: 275,
        rollover: true,
        startMonth: currentMonth,
      });
      // The unchecked row was never created.
      expect(createBudget).not.toHaveBeenCalledWith(
        expect.objectContaining({ category: 'Transportation' })
      );

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Suggest budgets' })).not.toBeInTheDocument();
      });
      // The page reloads so the new budgets appear.
      expect(getBudgets).toHaveBeenCalledTimes(2);
    });

    it('shows a duplicate as an error on its own row and keeps the others', async () => {
      getSuggestions.mockResolvedValue(
        suggestions([
          { category: 'Groceries', average: 300, suggested: 300 },
          { category: 'Shopping', average: 200, suggested: 200 },
        ])
      );
      createBudget
        .mockRejectedValueOnce({ response: { data: { error: 'You already have a budget for Groceries' } } })
        .mockResolvedValueOnce({ budget: budget({ id: 'budget-2', name: 'Shopping', category: 'Shopping' }) });

      renderPage();
      await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Suggest budgets' }));
      const dialog = await screen.findByRole('dialog', { name: 'Suggest budgets' });
      await waitFor(() => expect(within(dialog).getByText('Shopping')).toBeInTheDocument());

      fireEvent.click(within(dialog).getByRole('button', { name: 'Create 2 budgets' }));

      expect(
        await within(dialog).findByText('You already have a budget for Groceries')
      ).toBeInTheDocument();
      // The row that failed stays so it can be fixed or unticked.
      expect(within(dialog).getByTestId('suggestion-Groceries')).toBeInTheDocument();
      expect(createBudget).toHaveBeenCalledTimes(2);
    });

    it('says so when every regular category already has a budget', async () => {
      getSuggestions.mockResolvedValue({ months: ['2026-08', '2026-09', '2026-10'], suggestions: [] });

      renderPage();
      await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Suggest budgets' }));
      const dialog = await screen.findByRole('dialog', { name: 'Suggest budgets' });

      expect(
        await within(dialog).findByText(
          'No suggestions: every category with regular spending already has a budget.'
        )
      ).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Create 0 budgets' })).toBeDisabled();
    });

    it('rejects an emptied amount before it creates anything', async () => {
      getSuggestions.mockResolvedValue(suggestions([{ category: 'Groceries', average: 300, suggested: 300 }]));

      renderPage();
      await waitFor(() => expect(screen.getByText('Groceries')).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Suggest budgets' }));
      const dialog = await screen.findByRole('dialog', { name: 'Suggest budgets' });
      await waitFor(() => expect(within(dialog).getByLabelText('Groceries monthly amount')).toHaveValue('300'));

      fireEvent.change(within(dialog).getByLabelText('Groceries monthly amount'), { target: { value: '' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Create 1 budget' }));

      expect(await within(dialog).findByText('Enter an amount above $0.')).toBeInTheDocument();
      expect(createBudget).not.toHaveBeenCalled();
    });
  });
});
