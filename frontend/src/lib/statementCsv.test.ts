import { describe, expect, it } from 'vitest';
import { formatStatementCents, parseStatementCsv, previewStatement } from './statementCsv';

const columns = { date: '0', description: '1', amount: '2' };

describe('statement CSV preview', () => {
  it('keeps separate identical charges and totals a card statement in exact cents', () => {
    const csv = parseStatementCsv(
      'Date,Description,Amount\r\n' +
        '11/1/2026,"Market, ""North""",60.01\r\n' +
        '11/2/2026,Market,10.10\r\n' +
        '11/2/2026,Market,10.10\r\n' +
        '11/3/2026,Refund,-5.06\r\n' +
        '11/4/2026,Payment,-60.00'
    );
    const preview = previewStatement(csv, columns, 'us', true);

    expect(preview.errors).toEqual([]);
    expect(preview.rows[0]).toMatchObject({ date: '2026-11-01', description: 'Market, "North"' });
    expect(preview.rows.map((row) => row.cents)).toEqual([-6001n, -1010n, -1010n, 506n, 6000n]);
    expect(formatStatementCents(preview.net)).toBe('-$15.15');
  });

  it('preserves multiline descriptions and diagnoses invalid dates, amounts and column counts', () => {
    const csv = parseStatementCsv(
      'Date,Description,Amount\n2024-02-29,"First\nsecond",0.01\n' +
        '2025-02-29,Invalid date,3\n2025-03-01,Bad amount,0.001\n2025-03-02,Missing amount,' +
        '\n2025-03-03,Short row'
    );
    const preview = previewStatement(csv, columns, 'iso', false);

    expect(preview.rows).toEqual([
      { number: 2, date: '2024-02-29', description: 'First\nsecond', cents: 1n },
    ]);
    expect(preview.errors).toEqual([
      { number: 3, message: 'Check date.' },
      { number: 4, message: 'Check amount.' },
      { number: 5, message: 'Check amount.' },
      { number: 6, message: 'Column count differs from the header.' },
    ]);
  });

  it('rejects malformed quotes instead of silently shifting columns', () => {
    expect(() => parseStatementCsv('Date,Description,Amount\n2026-11-01,"Unclosed,10')).toThrow(
      'record 2'
    );
  });
});
