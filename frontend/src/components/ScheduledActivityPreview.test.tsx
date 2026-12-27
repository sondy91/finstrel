import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ScheduledActivityPreview from './ScheduledActivityPreview';
vi.mock('@/wailsAdapter', () => ({
  GetPlanningCalendar: vi.fn(async () => [
    {
      date: '2026-12-26',
      kind: 'bill',
      sourceId: 1,
      name: 'Already paid',
      amount: -50,
      settled: true,
    },
    {
      date: '2026-12-27',
      kind: 'income',
      sourceId: 2,
      name: 'Still due',
      amount: 100,
      settled: false,
    },
  ]),
}));
it('only previews unsettled scheduled activity', async () => {
  render(
    <ScheduledActivityPreview
      from="2026-12-26"
      to="2027-01-25"
      title="Upcoming"
      onRecurring={() => {}}
    />
  );
  expect(await screen.findByText('Still due')).toBeInTheDocument();
  expect(screen.queryByText('Already paid')).not.toBeInTheDocument();
});
