import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import CalendarPage from './CalendarPage';
import * as api from '@/wailsAdapter';
import { dayLabel, todayKey } from '@/lib/planning';
vi.mock('@/wailsAdapter', () => ({
  DeleteBill: vi.fn(),
  DeleteIncomeSchedule: vi.fn(),
  GetBills: vi.fn(),
  GetCategories: vi.fn(),
  GetIncomeSchedules: vi.fn(),
  GetPlanningCalendar: vi.fn(),
  SaveBillSchedule: vi.fn(),
  SaveIncomeSchedule: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.GetBills).mockResolvedValue([]);
  vi.mocked(api.GetIncomeSchedules).mockResolvedValue([]);
  vi.mocked(api.GetCategories).mockResolvedValue([
    { id: 7, name: 'Payment plans', type: 'Expense' },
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
  await user.selectOptions(screen.getByLabelText('Expense category'), '7');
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
