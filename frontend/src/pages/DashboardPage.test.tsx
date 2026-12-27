import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { GetCashFlowSummary } from '@/wailsAdapter';
import DashboardPage from './DashboardPage';

vi.mock('@/wailsAdapter', () => ({
  GetPlanningCalendar: vi.fn(async () => []),
  GetTransactions: vi.fn(async () => []),
  GetBankFeedView: vi.fn(async () => ({ items: [], archivedItems: [] })),
  GetBudgetPeriods: vi.fn(async () => [
    { id: 1, name: 'Current', status: 'Open', startDate: '2020-01-01', endDate: '2099-12-31' },
  ]),
  GetBudgetAllocationsByBudgetPeriodID: vi.fn(async () => [
    { id: 1, categoryId: 1, allocatedAmount: 100 },
  ]),
  GetCashFlowSummary: vi.fn(async () => ({
    status: 'On track',
    cashAvailable: 1000,
    upcomingBills: 0,
    flexibleSpendingRemaining: 65,
    projectedBalance: 935,
    safeToSpend: 935,
    desiredCashBuffer: 0,
  })),
  GetCategories: vi.fn(async () => [{ id: 1, type: 'Expense', name: 'Food' }]),
  GetBudgetReview: vi.fn(async () => ({
    spentByCategory: { 1: 35 },
    uncategorizedCount: 2,
    unsupportedCurrencyCount: 1,
    manualCount: 1,
    importedCount: 2,
  })),
}));

it('shows combined spending and flags transactions needing review', async () => {
  render(<DashboardPage />);
  expect(await screen.findByText('$35.00 / $100.00')).toBeInTheDocument();
  expect(screen.getByText('2 bank transactions need a category')).toBeInTheDocument();
  expect(screen.getByText('1 unconverted transaction excluded')).toBeInTheDocument();
  expect(screen.getByText('Manual and bank transactions may overlap')).toBeInTheDocument();
});

it('shows available cash and a calendar action when payday is missing', async () => {
  const navigate = vi.fn();
  render(<DashboardPage onNavigate={navigate} />);
  expect(await screen.findByText('Add your next payday')).toBeInTheDocument();
  expect(GetCashFlowSummary).toHaveBeenLastCalledWith();
  expect(screen.queryByText('Estimated safe to spend')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Open Recurring' }));
  expect(navigate).toHaveBeenCalledWith('Recurring');
  await userEvent.click(screen.getByRole('button', { name: 'View reports' }));
  expect(navigate).toHaveBeenCalledWith('Reports');
});

it('shows the buffer gap and preserves the sign of a projected shortfall', async () => {
  vi.mocked(GetCashFlowSummary).mockResolvedValueOnce({
    status: 'Shortfall',
    nextPaycheckDate: '2026-11-30',
    cashAvailable: 50,
    upcomingBills: 80,
    flexibleSpendingRemaining: 0,
    projectedBalance: -30,
    safeToSpend: -55,
    desiredCashBuffer: 25,
  });
  render(<DashboardPage />);
  expect(await screen.findByText('Projected shortfall')).toBeInTheDocument();
  expect(screen.getByText('$55.00')).toBeInTheDocument();
  expect(screen.getByText('−$30.00')).toBeInTheDocument();
});

it('keeps the budget visible when the forecast fails', async () => {
  vi.mocked(GetCashFlowSummary).mockRejectedValueOnce(new Error('Unavailable'));
  render(<DashboardPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your forecast.');
  expect(await screen.findByText('$35.00 / $100.00')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Add your next payday')).toBeInTheDocument();
});

it('opens the current period unresolved transactions from its warning', async () => {
  const browse = vi.fn();
  render(<DashboardPage onBrowseTransactions={browse} />);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Review unresolved transactions' })
  );
  expect(browse).toHaveBeenCalledWith({
    source: 'connected',
    from: '2020-01-01',
    to: '2099-12-31',
    unresolvedOnly: true,
  });
});
