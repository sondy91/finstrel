import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import BudgetDefaultsDialog from './BudgetDefaultsDialog';
import * as api from '@/wailsAdapter';

vi.mock('@/wailsAdapter', () => ({
  GetBudgetDefaultAmountsFromPeriod: vi.fn(),
  GetScheduledIncomeForBudget: vi.fn(),
  GetRecurringFundingPlan: vi.fn(),
  GetBudgetFundingRoundUp: vi.fn(),
  SaveBudgetTemplate: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.GetBudgetFundingRoundUp).mockResolvedValue(false);
  vi.mocked(api.GetRecurringFundingPlan).mockResolvedValue([
    {
      billId: 1,
      categoryId: 7,
      name: 'Costco membership',
      cadence: 'yearly',
      paymentAmount: 130,
      amount: 10.84,
      preciseAmount: 130 / 12,
    },
  ]);
  vi.mocked(api.SaveBudgetTemplate).mockResolvedValue(undefined);
});

it('shows automatic recurring reserves separately from editable extra spending and previews rounding', async () => {
  const user = userEvent.setup();
  const saved = vi.fn();
  render(
    <BudgetDefaultsDialog
      categories={[{ id: 7, name: 'Memberships', type: 'Expense', defaultAmount: 0 }]}
      period={null}
      disabled={false}
      onSaved={saved}
    />
  );
  await user.click(screen.getByRole('button', { name: 'Budget defaults' }));
  expect(await screen.findByText('Costco membership')).toBeInTheDocument();
  expect(screen.getAllByText('$10.84')).toHaveLength(2);
  expect(screen.getByLabelText(/Memberships/)).toHaveValue(0);
  await user.click(
    screen.getByRole('checkbox', { name: 'Round each bill’s reserve up to a whole dollar' })
  );
  expect(screen.getAllByText('$11.00')).toHaveLength(2);
  await user.clear(screen.getByLabelText(/Memberships/));
  await user.type(screen.getByLabelText(/Memberships/), '5');
  expect(screen.getByText('$16.00')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));
  await waitFor(() => expect(api.SaveBudgetTemplate).toHaveBeenCalledWith({ 7: 5 }, 0, true));
  expect(saved).toHaveBeenCalledTimes(1);
});

it('does not save rounding or extra spending when cancelled', async () => {
  const user = userEvent.setup();
  render(
    <BudgetDefaultsDialog
      categories={[{ id: 7, name: 'Memberships', type: 'Expense', defaultAmount: 0 }]}
      period={null}
      disabled={false}
      onSaved={vi.fn()}
    />
  );
  await user.click(screen.getByRole('button', { name: 'Budget defaults' }));
  await screen.findByText('Costco membership');
  await user.click(
    screen.getByRole('checkbox', { name: 'Round each bill’s reserve up to a whole dollar' })
  );
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(api.SaveBudgetTemplate).not.toHaveBeenCalled();
});

it('blocks saving when recurring funding cannot be loaded', async () => {
  vi.mocked(api.GetRecurringFundingPlan).mockRejectedValueOnce(
    new Error('Funding unavailable. Reopen to try again.')
  );
  const user = userEvent.setup();
  render(
    <BudgetDefaultsDialog
      categories={[{ id: 7, name: 'Memberships', type: 'Expense', defaultAmount: 0 }]}
      period={null}
      disabled={false}
      onSaved={vi.fn()}
    />
  );
  await user.click(screen.getByRole('button', { name: 'Budget defaults' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Funding unavailable.');
  expect(screen.getByRole('button', { name: 'Save defaults' })).toBeDisabled();
});

it('groups shared input guidance without losing category labels', async () => {
  const user = userEvent.setup();
  render(
    <BudgetDefaultsDialog
      categories={[
        { id: 7, name: 'Memberships', type: 'Expense', defaultAmount: 5 },
        { id: 8, name: 'Pay', type: 'Income', defaultAmount: 100 },
      ]}
      period={null}
      disabled={false}
      onSaved={vi.fn()}
    />
  );
  await user.click(screen.getByRole('button', { name: 'Budget defaults' }));
  expect(screen.getByRole('heading', { name: 'Extra spending per budget' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Planned income per budget' })).toBeInTheDocument();
  expect(screen.getByLabelText('Memberships')).toHaveValue(5);
  expect(screen.getByLabelText('Pay')).toHaveValue(100);
  expect(screen.getByText(/Annual bills are spread across budgets/)).toHaveTextContent(
    'Finite plans and one-time payments'
  );
});
