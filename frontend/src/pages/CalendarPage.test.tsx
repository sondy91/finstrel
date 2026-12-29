import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import CalendarPage from './CalendarPage';
import * as api from '@/wailsAdapter';
import { dayLabel, todayKey } from '@/lib/planning';
vi.mock('@/wailsAdapter', () => ({
  AddCategoryWithDefault: vi.fn(),
  DeleteBill: vi.fn(),
  DeleteIncomeSchedule: vi.fn(),
  GetBills: vi.fn(),
  GetCategories: vi.fn(),
  GetIncomeSchedules: vi.fn(),
  GetPlanningCalendar: vi.fn(),
  SaveBillSchedule: vi.fn(),
  SaveIncomeSchedule: vi.fn(),
  SetOccurrenceSettled: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.GetBills).mockResolvedValue([]);
  vi.mocked(api.GetIncomeSchedules).mockResolvedValue([]);
  vi.mocked(api.GetCategories).mockResolvedValue([
    { id: 7, name: 'Payment plans', type: 'Expense' },
    { id: 8, name: 'Utilities', type: 'Expense' },
    { id: 9, name: 'Salary', type: 'Income' },
  ]);
  vi.mocked(api.GetPlanningCalendar).mockResolvedValue([
    {
      date: todayKey(),
      kind: 'income',
      sourceId: 1,
      name: 'Weekly pay',
      amount: 400,
    },
  ]);
  vi.mocked(api.SaveBillSchedule).mockResolvedValue({});
  vi.mocked(api.SaveIncomeSchedule).mockResolvedValue({});
});

it('shares the annual bill across upcoming, calendar and the schedule editor', async () => {
  const date = todayKey();
  vi.mocked(api.GetBills).mockResolvedValue([
    {
      id: 9,
      name: 'Annual insurance',
      amount: 600,
      active: true,
      categoryId: 7,
      schedule: {
        cadence: 'yearly',
        anchorDate: date,
        endDate: '',
        secondDay: 16,
        color: 'violet',
      },
    },
  ]);
  vi.mocked(api.GetPlanningCalendar).mockResolvedValue([
    { date, kind: 'bill', sourceId: 9, name: 'Annual insurance', amount: -600 },
    { date, kind: 'budget start', sourceId: 1, name: 'Pay period', amount: 0 },
  ]);
  const user = userEvent.setup();
  render(<CalendarPage />);
  expect(await screen.findByText('Annual insurance')).toBeInTheDocument();
  expect(screen.queryByText(/Starts: Pay period/)).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Calendar' }));
  expect(screen.getByRole('button', { name: dayLabel(date) })).toHaveTextContent(
    'Starts: Pay period'
  );
  expect(screen.getByText(/\$600\.00 Annual insurance/)).toHaveClass('bg-violet-500/15');
  await user.click(screen.getByRole('button', { name: 'All schedules' }));
  expect(screen.getByText(/Yearly.*Active/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Edit Annual insurance' }));
  expect(screen.getByLabelText('Frequency')).toHaveValue('yearly');
  expect(screen.getByLabelText('Name')).toHaveValue('Annual insurance');
  expect(screen.getByLabelText('Calendar color')).toHaveValue('violet');
  expect(screen.getByRole('combobox', { name: 'Expense category' })).toHaveValue('Payment plans');
});

it('pauses, resumes, and removes a bill from Upcoming', async () => {
  const date = todayKey();
  let bill = {
    id: 9,
    name: 'Sample utility bill',
    amount: 85,
    active: true,
    categoryId: 7,
    schedule: { cadence: 'monthly', anchorDate: date, endDate: '', secondDay: 16 },
  };
  let removed = false;
  vi.mocked(api.GetBills).mockImplementation(async () => (removed ? [] : [bill]));
  vi.mocked(api.GetPlanningCalendar).mockImplementation(async () =>
    !removed && bill.active
      ? [{ date, kind: 'bill', sourceId: 9, name: bill.name, amount: -85 }]
      : []
  );
  vi.mocked(api.SaveBillSchedule).mockImplementation(async (updated) => {
    bill = updated;
    return bill;
  });
  vi.mocked(api.DeleteBill).mockImplementation(async () => {
    removed = true;
  });
  const user = userEvent.setup();
  render(<CalendarPage />);
  await user.click(await screen.findByRole('button', { name: /^Pause Sample utility bill on/ }));
  expect(await screen.findByRole('region', { name: 'Paused schedules' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Bills due $0.00');
  await user.click(screen.getByRole('button', { name: 'Resume Sample utility bill' }));
  await user.click(await screen.findByRole('button', { name: /^Remove Sample utility bill on/ }));
  expect(api.DeleteBill).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Remove schedule' }));
  await waitFor(() => expect(api.DeleteBill).toHaveBeenCalledWith(9));
  expect(
    await screen.findByText('No paychecks or bills scheduled this month.')
  ).toBeInTheDocument();
});
it('saves a weekly earner independently of the household budget', async () => {
  const user = userEvent.setup();
  render(<CalendarPage />);
  await screen.findByRole('button', { name: 'Income schedule' });
  await user.click(screen.getByRole('button', { name: 'Income schedule' }));
  await user.type(screen.getByLabelText('Name'), 'Weekly paycheck');
  await user.clear(screen.getByLabelText('Take-home amount per paycheck'));
  await user.type(screen.getByLabelText('Take-home amount per paycheck'), '450.25');
  await user.selectOptions(screen.getByLabelText('Frequency'), 'weekly');
  await user.click(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() =>
    expect(api.SaveIncomeSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Weekly paycheck',
        amount: 450.25,
        schedule: expect.objectContaining({ cadence: 'weekly' }),
      })
    )
  );
  expect(api.SaveBillSchedule).not.toHaveBeenCalled();
});
it('saves a finite two-week payment plan and preserves the final date', async () => {
  const user = userEvent.setup();
  render(<CalendarPage />);
  await screen.findByRole('button', { name: 'Bill or payment plan' });
  await user.click(screen.getByRole('button', { name: 'Bill or payment plan' }));
  await user.type(screen.getByLabelText('Name'), 'Affirm');
  await user.type(screen.getByRole('combobox', { name: 'Expense category' }), 'pay');
  expect(screen.queryByRole('option', { name: 'Utilities' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Salary' })).not.toBeInTheDocument();
  await user.keyboard('{ArrowDown}{Enter}');
  expect(api.SaveBillSchedule).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('First occurrence date'));
  await user.type(screen.getByLabelText('First occurrence date'), '2026-10-02');
  await user.type(screen.getByLabelText('Last occurrence date (optional)'), '2026-11-13');
  await user.click(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() =>
    expect(api.SaveBillSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Affirm',
        categoryId: 7,
        schedule: {
          cadence: 'biweekly',
          anchorDate: '2026-10-02',
          secondDay: 16,
          endDate: '2026-11-13',
        },
      })
    )
  );
});

it('creates and selects an expense category without losing the payment plan draft', async () => {
  vi.mocked(api.AddCategoryWithDefault).mockResolvedValue({
    id: 10,
    name: 'Dental',
    type: 'Expense',
  });
  const user = userEvent.setup();
  render(<CalendarPage />);
  await user.click(await screen.findByRole('button', { name: 'Bill or payment plan' }));
  await user.type(screen.getByLabelText('Name'), 'Dental installments');
  await user.clear(screen.getByLabelText('Amount per payment'));
  await user.type(screen.getByLabelText('Amount per payment'), '125.50');
  await user.selectOptions(screen.getByLabelText('Frequency'), 'monthly');
  await user.type(screen.getByLabelText('Last occurrence date (optional)'), '2027-12-01');
  await user.type(screen.getByRole('combobox', { name: 'Expense category' }), '  Dental  ');
  await user.click(screen.getByRole('option', { name: 'Create “Dental”' }));
  await waitFor(() => expect(screen.getByLabelText('Expense category')).toHaveValue('Dental'));
  expect(api.AddCategoryWithDefault).toHaveBeenCalledTimes(1);
  expect(api.AddCategoryWithDefault).toHaveBeenCalledWith('Dental', 'Expense', null, 0);
  expect(api.SaveBillSchedule).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() =>
    expect(api.SaveBillSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Dental installments',
        categoryId: 10,
        amount: 125.5,
        schedule: expect.objectContaining({ cadence: 'monthly', endDate: '2027-12-01' }),
      })
    )
  );
});

it('retains the draft when category creation fails and allows retry with Enter', async () => {
  vi.mocked(api.AddCategoryWithDefault)
    .mockRejectedValueOnce(new Error('Category could not be saved.'))
    .mockResolvedValueOnce({ id: 10, name: 'Dental', type: 'Expense' });
  const user = userEvent.setup();
  render(<CalendarPage />);
  await user.click(await screen.findByRole('button', { name: 'Bill or payment plan' }));
  await user.type(screen.getByLabelText('Name'), 'Dental installments');
  const category = screen.getByRole('combobox', { name: 'Expense category' });
  await user.type(category, 'Dental');
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('Category could not be saved.');
  expect(screen.getByLabelText('Name')).toHaveValue('Dental installments');
  expect(category).toHaveValue('Dental');
  expect(api.SaveBillSchedule).not.toHaveBeenCalled();
  await user.click(category);
  await user.keyboard('{Enter}');
  await waitFor(() => expect(category).toBeValid());
  expect(api.AddCategoryWithDefault).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('uses an existing expense for an exact name and rejects unselected or income category names', async () => {
  const user = userEvent.setup();
  render(<CalendarPage />);
  await user.click(await screen.findByRole('button', { name: 'Bill or payment plan' }));
  await user.type(screen.getByLabelText('Name'), 'Electricity');
  const category = screen.getByRole('combobox', { name: 'Expense category' });
  await user.type(category, 'Salary');
  expect(screen.queryByRole('option', { name: /Salary/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save schedule' }));
  expect(category).toBeInvalid();
  expect(api.SaveBillSchedule).not.toHaveBeenCalled();
  await user.clear(category);
  await user.type(category, '  uTILITIES  ');
  expect(screen.queryByRole('option', { name: /Create/ })).not.toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(category).toHaveValue('Utilities');
  await user.click(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() =>
    expect(api.SaveBillSchedule).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 8 }))
  );
  expect(api.AddCategoryWithDefault).not.toHaveBeenCalled();
});

it('closes category suggestions with Escape while keeping the schedule editor open', async () => {
  const user = userEvent.setup();
  render(<CalendarPage />);
  await user.click(await screen.findByRole('button', { name: 'Bill or payment plan' }));
  await user.click(screen.getByRole('combobox', { name: 'Expense category' }));
  expect(screen.getByRole('listbox', { name: 'Expense categories' })).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

it('blocks saving the schedule while its new category is being created', async () => {
  let finishCreation!: (category: { id: number; name: string; type: string }) => void;
  vi.mocked(api.AddCategoryWithDefault).mockReturnValue(
    new Promise((resolve) => {
      finishCreation = resolve;
    })
  );
  const user = userEvent.setup();
  render(<CalendarPage />);
  await user.click(await screen.findByRole('button', { name: 'Bill or payment plan' }));
  await user.type(screen.getByLabelText('Name'), 'Dental installments');
  const category = screen.getByRole('combobox', { name: 'Expense category' });
  await user.type(category, 'Dental');
  await user.keyboard('{Enter}');
  expect(category).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(api.SaveBillSchedule).not.toHaveBeenCalled();
  finishCreation({ id: 10, name: 'Dental', type: 'Expense' });
  await waitFor(() => expect(category).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() =>
    expect(api.SaveBillSchedule).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 10 }))
  );
});

it('marks a bill occurrence paid and can undo it without changing the schedule', async () => {
  const date = todayKey();
  let settled = false;
  vi.mocked(api.GetBills).mockResolvedValue([
    {
      id: 9,
      name: 'Utility',
      amount: 50,
      active: true,
      categoryId: 7,
      schedule: { cadence: 'weekly', anchorDate: date, endDate: '', secondDay: 16 },
    },
  ]);
  vi.mocked(api.GetPlanningCalendar).mockImplementation(async () => [
    { date, kind: 'bill', sourceId: 9, name: 'Utility', amount: -50, settled },
  ]);
  vi.mocked(api.SetOccurrenceSettled).mockImplementation(async (_kind, _id, _date, value) => {
    settled = value;
  });
  const user = userEvent.setup();
  render(<CalendarPage />);
  await user.click(await screen.findByRole('button', { name: /^Mark paid Utility on/ }));
  expect(api.SetOccurrenceSettled).toHaveBeenCalledWith('bill', 9, date, true);
  await user.click(await screen.findByRole('button', { name: /^Undo Utility on/ }));
  expect(api.SetOccurrenceSettled).toHaveBeenCalledWith('bill', 9, date, false);
  expect(api.SaveBillSchedule).not.toHaveBeenCalled();
});
