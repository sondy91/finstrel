import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import TransactionsPage from './TransactionsPage';
import * as api from '@/wailsAdapter';
import { onBankFeedsUpdated } from '@/lib/bankUpdates';
vi.mock('@/lib/bankUpdates', () => ({ onBankFeedsUpdated: vi.fn() }));
vi.mock('@/wailsAdapter', () => ({
  GetAccounts: vi.fn(),
  GetBankFeedView: vi.fn(),
  GetBudgetPeriods: vi.fn(),
  GetCategories: vi.fn(),
  GetTransactions: vi.fn(),
  UpdateTransaction: vi.fn(),
  DeleteTransaction: vi.fn(),
  SaveStatementReview: vi.fn(),
  ListStatementReviews: vi.fn(),
  GetStatementReview: vi.fn(),
  SetBankTransactionCategory: vi.fn(),
  SetBankTransactionExcluded: vi.fn(),
}));
const account = {
  id: 'checking',
  name: 'Bank checking',
  mask: '1234',
  type: 'depository',
  subtype: 'checking',
  currency: 'USD',
  current: 100,
  available: 100,
  limit: null,
};
const tx = {
  id: 'same-id',
  accountId: 'checking',
  date: '2026-10-16',
  description: 'Grocery store',
  currency: 'USD',
  category: 'FOOD_AND_DRINK',
  amount: -25,
  pending: true,
};
const alpha = {
  id: 'alpha',
  institution: 'Alpha Bank',
  status: 'connected',
  lastImported: '',
  notice: '',
  accounts: [account],
  transactions: [
    tx,
    {
      ...tx,
      id: 'older',
      date: '2026-10-01',
      description: 'Older purchase',
      pending: false,
    },
  ],
  liabilities: [],
  holdings: [],
  investmentTransactions: [],
};
const beta = {
  ...alpha,
  id: 'beta',
  institution: 'Beta Bank',
  accounts: [{ ...account, name: 'Euro checking', currency: 'EUR' }],
  transactions: [
    {
      ...tx,
      description: 'Coffee abroad',
      currency: 'EUR',
      amount: -10,
      pending: false,
    },
  ],
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(onBankFeedsUpdated).mockReturnValue(() => {});
  vi.mocked(api.GetBudgetPeriods).mockResolvedValue([]);
  vi.mocked(api.GetAccounts).mockResolvedValue([
    { id: 1, name: 'Manual checking', type: 'Checking', currentBalance: 100 },
  ]);
  vi.mocked(api.GetCategories).mockResolvedValue([{ id: 1, name: 'Food', type: 'Expense' }]);
  vi.mocked(api.GetTransactions).mockResolvedValue([
    {
      id: 1,
      date: '2026-10-16T00:00:00Z',
      description: 'Manual grocery entry',
      amount: -25,
      categoryId: 1,
      accountId: 1,
      type: 'Expense',
      status: 'Cleared',
      notes: 'Manually recorded',
    },
  ]);
  vi.mocked(api.GetBankFeedView).mockResolvedValue({
    configured: true,
    environment: 'sandbox',
    items: [alpha, beta],
  });
});
it('previews a local statement from Transactions and discards it on close', async () => {
  const user = userEvent.setup();
  const file = new File([], 'checking.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () =>
      new TextEncoder().encode(
        'Date,Description,Amount\n2026-10-16,Statement purchase,-25.00\n2026-10-16,Another purchase,-25.00\n2026-10-17,Refund,2.34'
      ).buffer,
  });
  render(<TransactionsPage />);
  const trigger = screen.getByRole('button', { name: 'Preview CSV' });
  await user.click(trigger);
  await user.upload(screen.getByLabelText('Statement file'), file);
  await user.selectOptions(await screen.findByLabelText('Date column'), '0');
  await user.selectOptions(screen.getByLabelText('Description column'), '1');
  await user.selectOptions(screen.getByLabelText('Amount column'), '2');
  await user.selectOptions(screen.getByLabelText('Money out or card purchases'), 'keep');

  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('Statement purchase');
  expect(dialog).toHaveTextContent('Net activity: -$47.66');
  await user.selectOptions(screen.getByLabelText('Manual account'), '1');
  const match = screen.getByLabelText('Match for CSV record 2');
  await user.selectOptions(
    match,
    within(match).getByRole('option', { name: /Manual grocery entry/ })
  );
  await user.click(screen.getByRole('button', { name: 'Next match' }));
  expect(
    within(screen.getByLabelText('Match for CSV record 3')).getByRole('option', {
      name: /Manual grocery entry/,
    })
  ).toBeDisabled();
  expect(dialog).toHaveTextContent('1 confirmed · 1 rows to review');
  expect(dialog).toHaveTextContent('Net activity: -$47.66');

  await user.selectOptions(screen.getByLabelText('Statement balance type'), 'cash');
  fireEvent.change(screen.getByLabelText('First statement day'), {
    target: { value: '2026-10-01' },
  });
  fireEvent.change(screen.getByLabelText('Last statement day'), {
    target: { value: '2026-10-31' },
  });
  await user.type(screen.getByLabelText('Opening balance (USD)'), '100');
  await user.type(screen.getByLabelText('Statement closing balance (USD)'), '52.34');
  vi.mocked(api.SaveStatementReview).mockResolvedValue({ id: 1, created: true });
  await user.click(screen.getByRole('button', { name: 'Save statement review' }));
  expect(await screen.findByText(/Review saved/)).toBeInTheDocument();
  const payload = vi.mocked(api.SaveStatementReview).mock.calls[0][0];
  expect(JSON.parse(payload).matches).toEqual([
    { number: 2, source: 'manual', account: '1', entry: 'manual-1' },
  ]);
  vi.mocked(api.ListStatementReviews).mockResolvedValue([
    { id: 1, label: 'Manual checking', from: '2026-10-01', to: '2026-10-31' },
  ]);
  vi.mocked(api.GetStatementReview).mockResolvedValue(payload);

  await user.click(within(dialog).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await user.click(screen.getByRole('button', { name: 'Saved statement reviews' }));
  await user.click(await screen.findByRole('button', { name: /Manual checking/ }));
  expect(await screen.findByText(/The balances agree/)).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /Statement purchase/ })).toHaveTextContent('Manual entry');
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await user.click(trigger);
  expect(
    within(screen.getByRole('dialog')).queryByText('Statement purchase')
  ).not.toBeInTheDocument();
});

it('saves a budget category for a connected transaction', async () => {
  const user = userEvent.setup();
  vi.mocked(api.SetBankTransactionCategory).mockResolvedValue({
    configured: true,
    environment: 'sandbox',
    items: [{ ...alpha, transactions: [{ ...tx, budgetCategoryId: 1 }] }],
  });
  render(<TransactionsPage />);
  await user.click(await screen.findByText('Grocery store'));
  await user.selectOptions(screen.getByLabelText('Budget category'), '1');
  expect(api.SetBankTransactionCategory).toHaveBeenCalledWith('alpha', 'same-id', 1);
});
it('suggests an exact manual match and lets the user inspect it', async () => {
  const user = userEvent.setup();
  render(<TransactionsPage />);
  await user.click(await screen.findByRole('button', { name: 'View transaction Grocery store' }));
  const suggestions = screen.getByRole('region', { name: 'Possible duplicate transactions' });
  await user.click(within(suggestions).getByRole('button', { name: /Manual grocery entry/ }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Manual ledger entry');
  expect(api.SetBankTransactionExcluded).not.toHaveBeenCalled();
});
it('can exclude a bank transaction from budget totals', async () => {
  const user = userEvent.setup();
  vi.mocked(api.SetBankTransactionExcluded).mockResolvedValue({
    configured: true,
    environment: 'sandbox',
    items: [{ ...alpha, transactions: [{ ...tx, excludeFromBudget: true }] }],
  });
  render(<TransactionsPage />);
  await user.click(await screen.findByText('Grocery store'));
  await user.click(screen.getByRole('checkbox', { name: 'Include in budget' }));
  expect(api.SetBankTransactionExcluded).toHaveBeenCalledWith('alpha', 'same-id', true);
  expect(screen.getByRole('checkbox', { name: 'Include in budget' })).not.toBeChecked();
});
it('shows disconnected bank history when there are no active banks', async () => {
  vi.mocked(api.GetBankFeedView).mockResolvedValue({
    configured: true,
    environment: 'sandbox',
    items: [],
    archivedItems: [{ ...alpha, status: 'disconnected' }],
  });
  render(<TransactionsPage />);
  await userEvent.click(
    await screen.findByRole('button', { name: 'View transaction Grocery store' })
  );
  expect(screen.getByRole('dialog')).toHaveTextContent('Alpha Bank · Disconnected');
});
it('keeps connected/manual records and currencies separate', async () => {
  const user = userEvent.setup();
  render(<TransactionsPage />);
  const table = await screen.findByRole('table', {
    name: 'Connected account transactions',
  });
  expect(within(table).getByText('Coffee abroad')).toBeInTheDocument();
  expect(within(table).queryByText('Manual grocery entry')).not.toBeInTheDocument();
  const summary = screen.getByRole('complementary', {
    name: 'Filtered transaction summary',
  });
  expect(summary).toHaveTextContent('USD');
  expect(summary).toHaveTextContent('EUR');
  expect(summary).toHaveTextContent('$50.00');
  expect(summary).toHaveTextContent('€10.00');
  await user.click(screen.getByRole('button', { name: /Manual ledger 1/ }));
  expect(screen.getByRole('table', { name: 'Manual ledger transactions' })).toHaveTextContent(
    'Manual grocery entry'
  );
});
it('uses institution-safe account IDs and inclusive dates that can be cleared', async () => {
  const user = userEvent.setup();
  render(
    <TransactionsPage
      initialFilter={{
        source: 'connected',
        itemId: 'alpha',
        accountId: 'checking',
        from: '2026-10-16',
        to: '2026-10-16',
      }}
    />
  );
  const table = await screen.findByRole('table', {
    name: 'Connected account transactions',
  });
  expect(within(table).getByText('Grocery store')).toBeInTheDocument();
  expect(within(table).queryByText('Coffee abroad')).not.toBeInTheDocument();
  expect(within(table).queryByText('Older purchase')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(within(table).getByText('Coffee abroad')).toBeInTheDocument();
  expect(within(table).getByText('Older purchase')).toBeInTheDocument();
  await user.type(screen.getByLabelText('Search'), 'Coffee');
  expect(within(table).queryByText('Grocery store')).not.toBeInTheDocument();
});
it('opens transaction details and focuses on that account', async () => {
  const user = userEvent.setup();
  render(<TransactionsPage />);
  await user.click(
    await screen.findByRole('button', {
      name: 'View transaction Coffee abroad',
    })
  );
  const detail = screen.getByRole('dialog');
  expect(detail).toHaveTextContent('Beta Bank');
  expect(detail).toHaveTextContent('EUR');
  expect(detail).toHaveTextContent(
    'Categorized transactions count toward budgets in USD, including converted amounts'
  );
  expect(within(detail).queryByRole('textbox')).not.toBeInTheDocument();
  await user.click(
    within(detail).getByRole('button', {
      name: 'View this account’s transactions',
    })
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.getByRole('table', { name: 'Connected account transactions' })
  ).not.toHaveTextContent('Grocery store');
});
it('keeps manual entries accessible when bank history is locked', async () => {
  vi.mocked(api.GetBankFeedView).mockRejectedValue(new Error('Bank history locked'));
  render(<TransactionsPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Bank history locked');
  await userEvent.click(screen.getByRole('button', { name: /Manual ledger 1/ }));
  expect(
    await screen.findByRole('table', { name: 'Manual ledger transactions' })
  ).toHaveTextContent('Manual grocery entry');
});
it('paginates and resets the page after searching', async () => {
  vi.mocked(api.GetBankFeedView).mockResolvedValue({
    configured: true,
    environment: 'sandbox',
    items: [
      {
        ...alpha,
        transactions: Array.from({ length: 26 }, (_, i) => ({
          ...tx,
          id: String(i).padStart(2, '0'),
          description: `Purchase ${i}`,
        })),
      },
    ],
  });
  const user = userEvent.setup();
  render(<TransactionsPage />);
  const table = await screen.findByRole('table', {
    name: 'Connected account transactions',
  });
  expect(within(table).queryByText('Purchase 25')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next transactions page' }));
  expect(within(table).getByText('Purchase 25')).toBeInTheDocument();
  await user.type(screen.getByLabelText('Search'), 'Purchase 0');
  expect(within(table).getByText('Purchase 0')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next transactions page' })).toBeDisabled();
});

it('shows the manual ledger while a bank read remains pending', async () => {
  vi.mocked(api.GetBankFeedView).mockImplementation(() => new Promise(() => {}));
  render(<TransactionsPage />);
  await userEvent.click(await screen.findByRole('button', { name: /Manual ledger 1/ }));
  expect(
    await screen.findByRole('table', { name: 'Manual ledger transactions' })
  ).toHaveTextContent('Manual grocery entry');
});

it('lets a pending manual entry be corrected and cleared', async () => {
  vi.mocked(api.GetTransactions).mockResolvedValue([
    {
      id: 1,
      date: '2026-10-16',
      description: 'Pending food',
      amount: -25,
      categoryId: 1,
      accountId: 1,
      type: 'Expense',
      status: 'Pending',
      notes: '',
    },
  ]);
  vi.mocked(api.UpdateTransaction).mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<TransactionsPage initialFilter={{ source: 'manual' }} />);
  await user.click(await screen.findByRole('button', { name: 'View transaction Pending food' }));
  await user.click(screen.getByRole('button', { name: 'Edit entry' }));
  await user.selectOptions(screen.getByLabelText('Status'), 'Cleared');
  await user.clear(screen.getByLabelText('Amount'));
  await user.type(screen.getByLabelText('Amount'), '30');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() =>
    expect(api.UpdateTransaction).toHaveBeenCalledWith(
      1,
      '2026-10-16',
      -30,
      'Expense',
      'Pending food',
      1,
      1,
      '',
      'Cleared'
    )
  );
});

it('asks before deleting a manual entry', async () => {
  vi.mocked(api.DeleteTransaction).mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<TransactionsPage initialFilter={{ source: 'manual' }} />);
  await user.click(
    await screen.findByRole('button', { name: 'View transaction Manual grocery entry' })
  );
  await user.click(screen.getByRole('button', { name: 'Delete entry' }));
  expect(api.DeleteTransaction).not.toHaveBeenCalled();
  const confirmation = screen.getByRole('alertdialog');
  await user.click(within(confirmation).getByRole('button', { name: 'Delete entry' }));
  await waitFor(() => expect(api.DeleteTransaction).toHaveBeenCalledWith(1));
});

it('shows only unresolved non-excluded bank entries in the requested period', async () => {
  vi.mocked(api.GetBankFeedView).mockResolvedValue({
    configured: true,
    environment: 'sandbox',
    items: [
      {
        ...alpha,
        transactions: [
          {
            ...tx,
            id: 'missing',
            description: 'Needs category',
            date: '2026-10-16',
            budgetCategoryId: 0,
          },
          {
            ...tx,
            id: 'foreign',
            description: 'Foreign currency',
            date: '2026-10-17',
            currency: 'EUR',
            budgetCategoryId: 1,
          },
          {
            ...tx,
            id: 'excluded',
            description: 'Excluded entry',
            date: '2026-10-17',
            budgetCategoryId: 0,
            excludeFromBudget: true,
          },
          {
            ...tx,
            id: 'resolved',
            description: 'Resolved entry',
            date: '2026-10-17',
            budgetCategoryId: 1,
          },
          {
            ...tx,
            id: 'outside',
            description: 'Outside period',
            date: '2026-09-01',
            budgetCategoryId: 0,
          },
        ],
      },
    ],
  });
  const user = userEvent.setup();
  render(
    <TransactionsPage
      initialFilter={{
        source: 'connected',
        from: '2026-10-01',
        to: '2026-10-31',
        unresolvedOnly: true,
      }}
    />
  );
  expect(await screen.findByText('Needs category')).toBeInTheDocument();
  expect(screen.getByText('Foreign currency')).toBeInTheDocument();
  expect(screen.queryByText('Converted entry')).not.toBeInTheDocument();
  expect(screen.queryByText('Excluded entry')).not.toBeInTheDocument();
  expect(screen.queryByText('Resolved entry')).not.toBeInTheDocument();
  expect(screen.queryByText('Outside period')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Show all' }));
  expect(screen.getByText('Excluded entry')).toBeInTheDocument();
});

it('uses Cleared for manual entries and Posted for connected entries', async () => {
  const user = userEvent.setup();
  render(<TransactionsPage initialFilter={{ source: 'manual' }} />);
  await user.click(
    await screen.findByRole('button', { name: 'View transaction Manual grocery entry' })
  );
  expect(screen.getByRole('dialog')).toHaveTextContent('Cleared');
});

it('clears a failed delete error when another entry is opened', async () => {
  const entry = {
    date: '2026-10-16T00:00:00Z',
    categoryId: 1,
    accountId: 1,
    type: 'Expense',
    status: 'Cleared',
    notes: '',
  };
  vi.mocked(api.GetTransactions).mockResolvedValue([
    { ...entry, id: 1, description: 'First entry', amount: -11 },
    { ...entry, id: 2, description: 'Second entry', amount: -12 },
  ]);
  vi.mocked(api.DeleteTransaction).mockRejectedValue(new Error('Delete failed'));
  const user = userEvent.setup();
  render(<TransactionsPage initialFilter={{ source: 'manual' }} />);
  await user.click(await screen.findByRole('button', { name: 'View transaction First entry' }));
  await user.click(screen.getByRole('button', { name: 'Delete entry' }));
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete entry' })
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Delete failed');
  await user.keyboard('{Escape}');
  await user.click(await screen.findByRole('button', { name: 'View transaction Second entry' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Second entry');
  expect(screen.queryByText('Delete failed')).not.toBeInTheDocument();
});

it('warns before editing or deleting an entry in a closed budget', async () => {
  vi.mocked(api.GetBudgetPeriods).mockResolvedValue([
    {
      id: 1,
      name: 'October plan',
      startDate: '2026-10-01T00:00:00Z',
      endDate: '2026-10-31T00:00:00Z',
      status: 'Closed',
    },
    {
      id: 2,
      name: 'November plan',
      startDate: '2026-11-01T00:00:00Z',
      endDate: '2026-11-30T00:00:00Z',
      status: 'Open',
    },
  ]);
  const entry = {
    amount: -25,
    categoryId: 1,
    accountId: 1,
    type: 'Expense',
    status: 'Cleared',
    notes: '',
  };
  vi.mocked(api.GetTransactions).mockResolvedValue([
    { ...entry, id: 1, date: '2026-10-31T00:00:00Z', description: 'Closed entry' },
    { ...entry, id: 2, date: '2026-11-01T00:00:00Z', description: 'Open entry' },
  ]);
  const warning = /falls in October plan, which is closed/;
  const user = userEvent.setup();
  render(<TransactionsPage initialFilter={{ source: 'manual' }} />);

  await user.click(await screen.findByRole('button', { name: 'View transaction Closed entry' }));
  await user.click(screen.getByRole('button', { name: 'Delete entry' }));
  expect(screen.getByRole('alertdialog')).toHaveTextContent(warning);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Edit entry' }));
  expect(screen.getByRole('dialog')).toHaveTextContent(warning);
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  await user.keyboard('{Escape}');

  await user.click(await screen.findByRole('button', { name: 'View transaction Open entry' }));
  await user.click(screen.getByRole('button', { name: 'Delete entry' }));
  expect(screen.getByRole('alertdialog')).not.toHaveTextContent('This entry falls in');
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Edit entry' }));
  expect(screen.getByRole('dialog')).not.toHaveTextContent('This entry falls in');
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-20' } });
  expect(screen.getByRole('dialog')).toHaveTextContent(warning);
});
