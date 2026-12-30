import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import BudgetPage from '../../pages/BudgetPage';
import * as Adapter from '../../wailsAdapter';
// Mock adapter BEFORE importing the component under test
vi.mock('../../wailsAdapter', () => ({
  GetBudgetPeriods: vi.fn(),
  GetBudgetReview: vi.fn(),
  GetCarryStatus: vi.fn(),
  StartNextBudget: vi.fn(),
  PreviewBudgetWindow: vi.fn(),
  ReconcileBudgetCarry: vi.fn(),
  GetBudgetAllocationsByBudgetPeriodID: vi.fn(),
  GetCategories: vi.fn(),
  GetCategoryGroups: vi.fn(),
  GetBudgetRecurringFunding: vi.fn(),
  ApplyRecurringFunding: vi.fn(),
  UpdateBudgetAllocation: vi.fn(),
  DeleteBudgetAllocation: vi.fn(),
}));

// Wails API mocked via vi.mock; implementations set in beforeEach

describe('BudgetPage', () => {
  const mockBudgetPeriods = [
    {
      id: 1,
      name: 'August 2025',
      startDate: '2025-08-01T00:00:00Z',
      endDate: '2025-08-31T23:59:59Z',
      status: 'Open',
    },
  ];

  const mockCategories = [
    { id: 1, name: 'Groceries', type: 'Expense' },
    { id: 2, name: 'Rent', type: 'Expense' },
  ];

  const mockAllocations = [
    {
      id: 1,
      budgetPeriodId: 1,
      categoryId: 1,
      allocatedAmount: 500.0,
    },
  ];

  beforeEach(() => {
    // Reset all mocks before each test
    vi.resetAllMocks();

    // Set up default mock implementations on mocked adapter API
    (Adapter.GetBudgetPeriods as unknown as Mock).mockResolvedValue(mockBudgetPeriods as any);
    (Adapter.GetCategories as unknown as Mock).mockResolvedValue(mockCategories as any);
    vi.mocked(Adapter.GetCategoryGroups).mockResolvedValue([]);
    vi.mocked(Adapter.GetBudgetRecurringFunding).mockResolvedValue([]);
    (Adapter.GetBudgetAllocationsByBudgetPeriodID as unknown as Mock).mockResolvedValue(
      mockAllocations as any
    );
    (Adapter.GetCarryStatus as unknown as Mock).mockResolvedValue(null);

    (Adapter.GetBudgetReview as unknown as Mock).mockResolvedValue({
      manualCount: 0,
      manualPending: 0,
      manualExpenses: 0,
      plannedExpenses: 500,
      importedCount: 0,
      importedPending: 0,
      importedExpensesUSD: 0,
      environment: 'sandbox',
      bankNotice: 'History may be incomplete.',
      imported: [],
    });
    // No need to stub window.go when mocking the adapter directly
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders loading state initially', async () => {
    render(<BudgetPage />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
    });
  });

  it('displays budget periods after loading', async () => {
    render(<BudgetPage />);
    // should render the period name once data resolves
    const period = await screen.findByText('August 2025');
    expect(period).toBeInTheDocument();
    expect(screen.queryByText(/No budget periods found/i)).not.toBeInTheDocument();
  });

  it('proposes a valid next period for a two-week budget', async () => {
    vi.mocked(Adapter.GetBudgetPeriods).mockResolvedValue([
      {
        id: 1,
        name: 'Two weeks',
        startDate: '2026-12-12',
        endDate: '2026-12-25',
        status: 'Closed',
      },
    ] as any);
    const user = userEvent.setup();
    render(<BudgetPage />);
    await user.click(await screen.findByText('Two weeks'));
    await user.click(await screen.findByRole('button', { name: 'Start next period' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Budget period length')).toHaveValue('custom');
    expect(within(dialog).getByLabelText('Start Date')).toHaveValue('2026-12-26');
    expect(within(dialog).getByLabelText('End Date')).toHaveValue('2027-01-08');
  });

  it('proposes the next twice-monthly period', async () => {
    vi.mocked(Adapter.GetBudgetPeriods).mockResolvedValue([
      {
        id: 1,
        name: 'First half',
        startDate: '2026-12-01',
        endDate: '2026-12-15',
        status: 'Closed',
      },
    ] as any);
    vi.mocked(Adapter.PreviewBudgetWindow).mockResolvedValue({
      start: '2026-12-16',
      end: '2026-12-31',
    });
    const user = userEvent.setup();
    render(<BudgetPage />);
    await user.click(await screen.findByText('First half'));
    await user.click(await screen.findByRole('button', { name: 'Start next period' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Budget period length')).toHaveValue('semimonthly');
    expect(within(dialog).getByLabelText('Start Date')).toHaveValue('2026-12-16');
    await waitFor(() =>
      expect(within(dialog).getByLabelText('End Date')).toHaveValue('2026-12-31')
    );
    expect(Adapter.PreviewBudgetWindow).toHaveBeenCalledWith('2026-12-16', 'semimonthly');
  });

  it('opens the current budget by default', async () => {
    vi.mocked(Adapter.GetBudgetPeriods).mockResolvedValue([
      {
        id: 9,
        name: 'Current plan',
        startDate: '2000-01-01',
        endDate: '2099-12-31',
        status: 'Open',
      },
    ] as any);
    render(<BudgetPage />);
    expect(await screen.findByText('Groceries')).toBeInTheDocument();
    expect(Adapter.GetBudgetAllocationsByBudgetPeriodID).toHaveBeenCalledWith(9);
  });

  it('links a blocked rollover to the source period unresolved transactions', async () => {
    vi.mocked(Adapter.StartNextBudget).mockRejectedValue(
      'categorize or exclude unbudgeted bank transactions before carrying balances: 2 uncategorized; 1 unconverted. Counts may overlap'
    );
    const browse = vi.fn();
    const user = userEvent.setup();
    render(<BudgetPage onBrowseTransactions={browse} />);
    await user.click(await screen.findByText('August 2025'));
    await user.click(await screen.findByRole('button', { name: 'Start next period' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('New period name'), 'September');
    await user.click(
      within(dialog).getByRole('button', { name: 'Close current and start next period' })
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '2 uncategorized; 1 unconverted'
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Review unresolved transactions' })
    );
    expect(browse).toHaveBeenCalledWith({
      source: 'connected',
      from: '2025-08-01',
      to: '2025-08-31',
      unresolvedOnly: true,
    });
  });

  it('shows allocations when a budget period is selected', async () => {
    render(<BudgetPage />);

    // Wait for budget periods to load
    const periodButton = await screen.findByText('August 2025');
    await userEvent.click(periodButton);

    // Check if allocations are displayed
    await waitFor(() => {
      expect(screen.getByText('Groceries')).toBeInTheDocument();
      expect(screen.getAllByText('$500.00').length).toBeGreaterThan(0);
      expect(Adapter.GetBudgetAllocationsByBudgetPeriodID).toHaveBeenCalledWith(1);
    });
  });

  it('includes only carry present in the selected expense envelopes', async () => {
    vi.mocked(Adapter.GetBudgetReview).mockResolvedValue({
      spentByCategory: {},
      incomeByCategory: {},
      expectedScheduledIncome: 1000,
    });
    vi.mocked(Adapter.GetCarryStatus).mockResolvedValue({
      sourceId: 2,
      sourceName: 'Previous',
      sourceStatus: 'Closed',
      amounts: { 1: 100, 99: 900 },
      changes: {},
      reviewError: '',
    });
    render(<BudgetPage />);
    await userEvent.click(await screen.findByText('August 2025'));
    const summary = await screen.findByRole('complementary', { name: 'Budget summary' });
    await waitFor(() =>
      expect(within(summary).getByText('Carried balance included').parentElement).toHaveTextContent(
        '$100.00'
      )
    );
    expect(within(summary).getByText('$600.00')).toBeInTheDocument();
  });

  it('shows categorized spending and income against each envelope', async () => {
    (Adapter.GetCategories as unknown as Mock).mockResolvedValue([
      ...mockCategories,
      { id: 3, name: 'Pay', type: 'Income' },
    ]);
    (Adapter.GetBudgetAllocationsByBudgetPeriodID as unknown as Mock).mockResolvedValue([
      ...mockAllocations,
      { id: 2, budgetPeriodId: 1, categoryId: 3, allocatedAmount: 1000 },
    ]);
    (Adapter.GetBudgetReview as unknown as Mock).mockResolvedValue({
      spentByCategory: { 1: 125 },
      incomeByCategory: { 3: 700 },
      activeIncomeSchedules: 2,
      expectedScheduledIncome: 2100,
    });
    render(<BudgetPage />);
    await userEvent.click(await screen.findByText('August 2025'));
    const groceries = (await screen.findByText('Groceries')).closest('tr')!;
    expect(within(groceries).getByText('$125.00')).toBeInTheDocument();
    expect(within(groceries).getByText('$375.00')).toBeInTheDocument();
    const pay = screen.getByText('Pay').closest('tr')!;
    expect(screen.getByText('Expected scheduled income: $2,100.00')).toBeInTheDocument();
    expect(within(pay).getByText('$700.00')).toBeInTheDocument();
    expect(within(pay).getByText('$300.00')).toBeInTheDocument();
  });

  it('does not show incomplete totals when bank history cannot be opened', async () => {
    (Adapter.GetBudgetReview as unknown as Mock).mockResolvedValue({
      bankNotice: 'Imported bank history could not be opened.',
    });
    render(<BudgetPage />);
    await userEvent.click(await screen.findByText('August 2025'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Imported bank history could not be opened.'
    );
    const groceries = (await screen.findByText('Groceries')).closest('tr')!;
    expect(within(groceries).getAllByText('—')).toHaveLength(2);
  });

  it('shows named bill reserves inside grouped envelopes and edits only extra spending', async () => {
    vi.mocked(Adapter.GetCategories).mockResolvedValue([
      { id: 7, name: 'Memberships', type: 'Expense', defaultAmount: 0 },
    ]);
    vi.mocked(Adapter.GetCategoryGroups).mockResolvedValue([
      { id: 1, name: 'Lifestyle', type: 'Expense', categoryIds: [7] },
    ]);
    vi.mocked(Adapter.GetBudgetAllocationsByBudgetPeriodID).mockResolvedValue([
      { id: 4, categoryId: 7, budgetPeriodId: 1, allocatedAmount: 10.84 },
    ]);
    vi.mocked(Adapter.GetBudgetRecurringFunding).mockResolvedValue([
      {
        billId: 1,
        categoryId: 7,
        name: 'Costco membership',
        cadence: 'yearly',
        paymentAmount: 130,
        amount: 10.84,
      },
    ]);
    vi.mocked(Adapter.ApplyRecurringFunding).mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<BudgetPage />);
    await user.click(await screen.findByText('August 2025'));
    const row = (await screen.findByText('Memberships')).closest('tr')!;
    expect(within(row).getByText('Costco membership · $10.84 reserved')).toBeInTheDocument();
    expect(within(row).getByRole('meter', { name: 'Memberships spending' })).toHaveAttribute(
      'aria-valuenow',
      '0'
    );
    expect(screen.getByRole('columnheader', { name: 'Planned' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actual' })).toBeInTheDocument();
    await user.click(
      within(row).getByRole('button', { name: 'Edit planned amount for Memberships' })
    );
    expect(screen.getByLabelText('Extra spending for Memberships')).toHaveValue(0);
    await user.clear(screen.getByLabelText('Extra spending for Memberships'));
    await user.type(screen.getByLabelText('Extra spending for Memberships'), '5');
    await user.click(screen.getByRole('button', { name: 'Save planned amount' }));
    await waitFor(() => expect(Adapter.UpdateBudgetAllocation).toHaveBeenCalledWith(4, 15.84));
    await user.click(screen.getByRole('button', { name: 'Lifestyle 1 envelope' }));
    expect(screen.queryByText('Memberships')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Update recurring funding' }));
    await waitFor(() => expect(Adapter.ApplyRecurringFunding).toHaveBeenCalledWith(1));
  });

  it('shows empty states when there are no budget periods', async () => {
    (Adapter.GetBudgetPeriods as unknown as Mock).mockResolvedValueOnce([] as any);
    render(<BudgetPage />);
    const emptyMsg = await screen.findByText(/No budget periods found/i);
    expect(emptyMsg).toBeInTheDocument();
  });

  it('shows empty envelopes message and allows toggling Add form', async () => {
    (Adapter.GetBudgetAllocationsByBudgetPeriodID as unknown as Mock).mockResolvedValueOnce(
      [] as any
    );
    render(<BudgetPage />);

    const periodButton = await screen.findByText('August 2025');
    await userEvent.click(periodButton);

    // Empty state for envelopes
    await screen.findByText(/No envelopes found for this period\./i);

    // The prompt with link button to add one
    const addOneLink = await screen.findByRole('button', { name: /Create your first envelope/i });
    await userEvent.click(addOneLink);

    // AddBudgetAllocationForm rendered (category label present)
    await screen.findByLabelText(/^Category$/i);
    expect(screen.getByRole('button', { name: /^Add envelope$/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByLabelText(/^Category$/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create your first envelope/i })).toBeInTheDocument();
  });

  it('deletes an envelope only after confirmation and refreshes allocations', async () => {
    render(<BudgetPage />);

    const periodButton = await screen.findByText('August 2025');
    await userEvent.click(periodButton);

    await screen.findByText('Groceries');
    (Adapter.DeleteBudgetAllocation as unknown as Mock).mockResolvedValueOnce(undefined);
    (Adapter.GetBudgetAllocationsByBudgetPeriodID as unknown as Mock).mockResolvedValueOnce([]);

    const delBtn = screen.getByRole('button', { name: /^Delete Groceries envelope$/i });
    await userEvent.click(delBtn);

    const dialog = await screen.findByRole('alertdialog', { name: /Are you sure/i });
    expect(Adapter.DeleteBudgetAllocation).not.toHaveBeenCalled();
    const confirmBtn = within(dialog).getByRole('button', { name: /^Delete$/i });
    await userEvent.click(confirmBtn);

    await waitFor(() => expect(Adapter.DeleteBudgetAllocation).toHaveBeenCalledWith(1));
    await screen.findByText(/No envelopes found for this period/i);
    expect(Adapter.GetBudgetAllocationsByBudgetPeriodID).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Groceries')).not.toBeInTheDocument();
  });

  it('shows error when allocations fetch fails', async () => {
    (Adapter.GetBudgetAllocationsByBudgetPeriodID as unknown as Mock).mockRejectedValueOnce(
      new Error('boom')
    );
    render(<BudgetPage />);

    const periodButton = await screen.findByText('August 2025');
    await userEvent.click(periodButton);

    await screen.findByText('Error: boom');
    expect(screen.queryByText(/No envelopes found for this period/i)).not.toBeInTheDocument();
  });

  it('shows categories error inside Add form when categories fetch fails', async () => {
    (Adapter.GetCategories as unknown as Mock).mockRejectedValueOnce(new Error('no cats'));
    (Adapter.GetBudgetAllocationsByBudgetPeriodID as unknown as Mock).mockResolvedValueOnce(
      [] as any
    );
    render(<BudgetPage />);

    const periodButton = await screen.findByText('August 2025');
    await userEvent.click(periodButton);

    // Show add form
    const addOneLink = await screen.findByRole('button', { name: /Create your first envelope/i });
    await userEvent.click(addOneLink);

    await screen.findByText('no cats');
    expect(screen.queryByLabelText(/^Category$/i)).not.toBeInTheDocument();
  });
});
