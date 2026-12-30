import { describe, expect, it } from 'vitest';
import { nextBudgetDates } from './planning';

describe('nextBudgetDates', () => {
  it('keeps calendar month budgets aligned across shorter months and leap years', () => {
    expect(nextBudgetDates('2026-10-01', '2026-10-31')).toEqual({
      start: '2026-11-01',
      end: '2026-11-30',
      cadence: 'custom',
    });
    expect(nextBudgetDates('2028-01-01', '2028-01-31')).toEqual({
      start: '2028-02-01',
      end: '2028-02-29',
      cadence: 'custom',
    });
  });
  it('keeps twice-monthly budgets on the 1–15 and 16–month-end boundaries', () => {
    const cases = [
      ['2026-12-01', '2026-12-15', '2026-12-16', '2026-12-31'],
      ['2026-12-16T00:00:00Z', '2026-12-31T00:00:00Z', '2027-01-01', '2027-01-15'],
      ['2027-02-16', '2027-02-28', '2027-03-01', '2027-03-15'],
      ['2028-02-01', '2028-02-15', '2028-02-16', '2028-02-29'],
    ];
    for (const [from, to, start, end] of cases) {
      expect(nextBudgetDates(from, to)).toEqual({ start, end, cadence: 'semimonthly' });
    }
  });
  it('preserves the inclusive length of pay-period budgets across daylight saving changes', () => {
    expect(nextBudgetDates('2026-10-20', '2026-11-02')).toEqual({
      start: '2026-11-03',
      end: '2026-11-16',
      cadence: 'custom',
    });
    expect(nextBudgetDates('2026-01-01', '2026-01-01')).toEqual({
      start: '2026-01-02',
      end: '2026-01-03',
      cadence: 'custom',
    });
  });
});
