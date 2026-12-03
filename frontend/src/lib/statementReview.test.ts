import { describe, expect, it } from 'vitest';
import {
  checkStatementBalance,
  statementMatchCandidates,
  type StatementMatchRow,
} from './statementReview';

describe('statement review', () => {
  const rows = [
    { number: 2, date: '2026-11-01', description: 'Purchase', cents: -7500n },
    { number: 3, date: '2026-11-30', description: 'Payment', cents: 6000n },
  ];
  const period = { from: '2026-11-01', to: '2026-11-30', opening: 0n, closing: 1500n, card: true };

  it('adds purchases to debt and subtracts payments across inclusive statement dates', () => {
    expect(checkStatementBalance(rows, period)).toEqual({
      outsidePeriod: 0,
      calculated: 1500n,
      difference: 0n,
    });
    expect(
      checkStatementBalance(rows, { ...period, card: false, opening: 50000n, closing: 48600n })
    ).toEqual({ outsidePeriod: 0, calculated: 48500n, difference: 100n });
    expect(checkStatementBalance(rows, { ...period, to: '2026-11-29' })).toEqual({
      outsidePeriod: 1,
    });
  });

  it('offers only exact posted USD candidates from the chosen accounts', () => {
    const posted: StatementMatchRow = {
      key: 'keep',
      accountKey: 'card',
      amount: -75,
      currency: 'USD',
      source: 'connected',
      pending: false,
      date: '2026-11-01',
      description: 'Purchase',
    };
    const candidates = statementMatchCandidates(
      rows,
      [
        posted,
        { ...posted, key: 'pending', pending: true },
        { ...posted, key: 'other account', accountKey: 'another' },
        { ...posted, key: 'other currency', currency: 'CAD' },
        { ...posted, key: 'other date', date: '2026-11-02' },
        { ...posted, key: 'opposite sign', amount: 75 },
      ],
      { manual: '', connected: 'card' }
    );
    expect(
      candidates.map(({ row, candidates }) => [row.number, candidates.map(({ row }) => row.key)])
    ).toEqual([[2, ['keep']]]);
  });
});
