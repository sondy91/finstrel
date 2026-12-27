import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AddTransactionForm from './AddTransactionForm';

vi.mock('@/wailsAdapter', () => ({
  AddTransaction: vi.fn(),
  UpdateTransaction: vi.fn(),
  GetAccounts: vi.fn(),
  GetCategories: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('defaults to the local calendar date when UTC has advanced to tomorrow', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-27T01:53:00Z'));
  vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
  vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(11);
  vi.spyOn(Date.prototype, 'getDate').mockReturnValue(26);
  render(<AddTransactionForm onTransactionAdded={() => {}} accounts={[]} categories={[]} />);
  expect(screen.getByLabelText('Date')).toHaveValue('2026-12-26');
});

it('blocks future cleared entries and explains that pending changes cash immediately', async () => {
  const { fireEvent } = await import('@testing-library/react');
  const { AddTransaction } = await import('@/wailsAdapter');
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const key = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  render(
    <AddTransactionForm
      onTransactionAdded={() => {}}
      accounts={[{ id: 1, name: 'Checking', currentBalance: 100 } as any]}
      categories={[{ id: 1, name: 'Food', type: 'Expense' } as any]}
    />
  );
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: key } });
  expect(
    screen.getByText(/Pending entries change your account balance and budget immediately/)
  ).toBeInTheDocument();
  fireEvent.submit(screen.getByRole('button', { name: 'Add Transaction' }).closest('form')!);
  expect(
    screen.getByText('Future-dated manual entries must remain pending until their date.')
  ).toBeInTheDocument();
  expect(AddTransaction).not.toHaveBeenCalled();
});

it('allows editing a legacy future-cleared entry without changing its date or status', async () => {
  const { fireEvent, waitFor } = await import('@testing-library/react');
  const { UpdateTransaction } = await import('@/wailsAdapter');
  vi.mocked(UpdateTransaction).mockResolvedValueOnce(undefined);
  const future = new Date();
  future.setDate(future.getDate() + 1);
  const key = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  render(
    <AddTransactionForm
      onTransactionAdded={() => {}}
      transaction={
        {
          id: 4,
          date: key,
          amount: -10,
          type: 'Expense',
          description: 'Legacy',
          categoryId: 1,
          accountId: 1,
          notes: '',
          status: 'Cleared',
        } as any
      }
      accounts={[{ id: 1, name: 'Checking', currentBalance: 90 } as any]}
      categories={[{ id: 1, name: 'Food', type: 'Expense' } as any]}
    />
  );
  expect(screen.getByText(/existing future entry is cleared/)).toBeInTheDocument();
  fireEvent.submit(screen.getByRole('button', { name: 'Save changes' }).closest('form')!);
  await waitFor(() =>
    expect(UpdateTransaction).toHaveBeenCalledWith(
      4,
      key,
      -10,
      'Expense',
      'Legacy',
      1,
      1,
      '',
      'Cleared'
    )
  );
});
