import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import BudgetDateFields from './BudgetDateFields';
import { PreviewBudgetWindow } from '@/wailsAdapter';
vi.mock('@/wailsAdapter', () => ({ PreviewBudgetWindow: vi.fn() }));
function Form() {
  const [start, setStart] = useState('2026-10-01');
  const [end, setEnd] = useState('');
  return (
    <BudgetDateFields prefix="test" start={start} end={end} onStart={setStart} onEnd={setEnd} />
  );
}
it('defaults to a monthly budget and supports shorter or custom budgets', async () => {
  vi.mocked(PreviewBudgetWindow).mockImplementation(async (start, cadence) => ({
    start,
    end: cadence === 'monthly' ? '2026-10-31' : '2026-10-14',
  }));
  const user = userEvent.setup();
  render(<Form />);
  const length = screen.getByLabelText('Budget period length');
  expect(length).toHaveValue('monthly');
  await waitFor(() => expect(screen.getByLabelText('End Date')).toHaveValue('2026-10-31'));
  expect(PreviewBudgetWindow).toHaveBeenCalledWith('2026-10-01', 'monthly');
  await user.selectOptions(length, 'biweekly');
  await waitFor(() => expect(screen.getByLabelText('End Date')).toHaveValue('2026-10-14'));
  expect(PreviewBudgetWindow).toHaveBeenCalledWith('2026-10-01', 'biweekly');
  await user.selectOptions(length, 'custom');
  await user.clear(screen.getByLabelText('End Date'));
  await user.type(screen.getByLabelText('End Date'), '2026-11-12');
  expect(screen.getByLabelText('End Date')).toHaveValue('2026-11-12');
});
