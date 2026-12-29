import { render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import ReportsPage from './ReportsPage';
import * as api from '@/wailsAdapter';

vi.mock('@/wailsAdapter', () => ({
  GetTransactions: vi.fn(),
  GetCategories: vi.fn(),
  GetBankFeedView: vi.fn(),
  GetBudgetPeriods: vi.fn(),
  GetBudgetAllocationsByBudgetPeriodID: vi.fn(),
  GetBudgetReview: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(api.GetTransactions).mockResolvedValue([]);
  vi.mocked(api.GetCategories).mockResolvedValue([]);
  vi.mocked(api.GetBankFeedView).mockResolvedValue({ items: [], archivedItems: [] });
});
it('shows clear empty states instead of empty charts', async () => {
  render(<ReportsPage />);
  expect(await screen.findByText('No transactions yet.')).toBeInTheDocument();
  expect(screen.getByText('No categorized spending yet.')).toBeInTheDocument();
});
it('shows an error when a source cannot be read', async () => {
  vi.mocked(api.GetBankFeedView).mockRejectedValue(new Error('unavailable'));
  render(<ReportsPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load report data.');
});
it('shows complete category names and percentages alongside the chart', async () => {
  vi.mocked(api.GetCategories).mockResolvedValue([
    { id: 1, name: 'Bills and payment plans', type: 'Expense' },
    { id: 2, name: 'Groceries', type: 'Expense' },
  ]);
  vi.mocked(api.GetTransactions).mockResolvedValue([
    { date: '2026-11-01', categoryId: 1, type: 'Expense', amount: -75 },
    { date: '2026-11-02', categoryId: 2, type: 'Expense', amount: -25 },
  ]);
  render(<ReportsPage />);
  expect((await screen.findByText('Bills and payment plans')).closest('li')).toHaveTextContent(
    '75%'
  );
  expect(screen.getByText('Groceries').closest('li')).toHaveTextContent('25%');
});

it('filters the breakdown by recorded month while keeping the historical totals accessible', async () => {
  vi.mocked(api.GetCategories).mockResolvedValue([
    { id: 1, name: 'Groceries', type: 'Expense' },
    { id: 2, name: 'Household', type: 'Expense' },
  ]);
  vi.mocked(api.GetTransactions).mockResolvedValue([
    { date: '2026-10-01', categoryId: 1, type: 'Expense', amount: -50 },
    { date: '2026-11-01', categoryId: 2, type: 'Expense', amount: -25 },
  ]);
  render(<ReportsPage />);
  const user = userEvent.setup();
  await user.selectOptions(await screen.findByLabelText('Spending breakdown period'), '2026-11');
  expect(screen.queryByText(/Groceries/)).not.toBeInTheDocument();
  expect(screen.getByText('Household').closest('li')).toHaveTextContent('100%');
  await user.click(screen.getByText('View monthly amounts'));
  const history = screen.getByRole('table');
  expect(history).toHaveTextContent('$50.00');
  expect(history).toHaveTextContent('$25.00');
});

it('compares saved allocations with period activity, including unallocated spending and net refunds', async () => {
  vi.mocked(api.GetBudgetPeriods).mockResolvedValue([
    {
      id: 1,
      name: 'First cycle',
      status: 'Closed',
      startDate: '2025-10-01',
      endDate: '2025-10-14',
    },
    {
      id: 2,
      name: 'Second cycle',
      status: 'Closed',
      startDate: '2025-10-15',
      endDate: '2025-10-28',
    },
  ]);
  vi.mocked(api.GetCategories).mockResolvedValue([
    { id: 1, name: 'Groceries', type: 'Expense' },
    { id: 2, name: 'Travel', type: 'Expense' },
    { id: 3, name: 'Paychecks', type: 'Income' },
  ]);
  vi.mocked(api.GetBudgetAllocationsByBudgetPeriodID).mockImplementation(async (id) => [
    { categoryId: 1, allocatedAmount: id === 2 ? 50 : 100 },
  ]);
  vi.mocked(api.GetBudgetReview).mockImplementation(async (id) =>
    id === 2 ? { spentByCategory: { 1: 70, 2: 12, 3: 10 } } : { spentByCategory: { 1: -5 } }
  );

  render(<ReportsPage />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Budget vs. actual' }));
  expect(await screen.findByText('$20.00 over plan')).toBeInTheDocument();
  const travel = screen.getByRole('heading', { name: 'Travel' }).closest('li')!;
  expect(within(travel).getByText('No allocation')).toBeInTheDocument();
  expect(travel).toHaveTextContent('$12.00');
  expect(screen.queryByText('Paychecks')).not.toBeInTheDocument();

  await user.selectOptions(screen.getByLabelText('Budget period'), '1');
  expect(await screen.findByText('net refund')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Groceries' }).closest('li')).toHaveTextContent(
    '-$5.00'
  );
  expect(screen.queryByText('Travel')).not.toBeInTheDocument();
});

it('keeps report caveats and their distinct time scopes', async () => {
  vi.mocked(api.GetBankFeedView).mockResolvedValue({
    environment: 'sandbox',
    items: [
      {
        id: 'bank',
        transactions: [{ date: '2026-11-01', currency: 'EUR', amount: -1, budgetCategoryId: 0 }],
      },
    ],
    archivedItems: [],
  });
  vi.mocked(api.GetBudgetPeriods).mockResolvedValue([
    { id: 1, name: 'Plan', status: 'Open', startDate: '2020-01-01', endDate: '2099-12-31' },
  ]);
  vi.mocked(api.GetBudgetAllocationsByBudgetPeriodID).mockResolvedValue([]);
  vi.mocked(api.GetBudgetReview).mockResolvedValue({
    spentByCategory: {},
    uncategorizedCount: 2,
    importedCount: 1,
    environment: 'sandbox',
  });
  const user = userEvent.setup();
  render(<ReportsPage />);
  expect(
    await screen.findByText(
      /1 uncategorized or unconverted bank transaction is excluded across recorded history/
    )
  ).toBeInTheDocument();
  expect(screen.getByText(/Figures may include pending entries and transfers/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Budget vs. actual' }));
  expect(await screen.findByText(/2 bank transactions need a category/)).toBeInTheDocument();
  expect(screen.getByText(/this period’s latest saved allocations/)).toHaveTextContent(
    'categorized transfers'
  );
  expect(screen.queryByText(/excluded across recorded history/)).not.toBeInTheDocument();
});
