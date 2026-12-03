import { statementCents, type StatementRow } from './statementCsv';

export type StatementMatchRow = {
  key: string;
  source: 'manual' | 'connected';
  accountKey: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  pending: boolean;
};

export type StatementAccount = { key: string; label: string; source: StatementMatchRow['source'] };

export type SavedStatement = {
  label: string;
  manual: string;
  connected: string;
  kind: string;
  from: string;
  to: string;
  opening: number;
  closing: number;
  rows: (Omit<StatementRow, 'cents'> & { cents: number })[];
  matches: {
    number: number;
    source: StatementMatchRow['source'];
    account: string;
    entry: string;
  }[];
};

export function checkStatementBalance(
  rows: StatementRow[],
  statement: { from: string; to: string; opening: bigint; closing: bigint; card: boolean }
) {
  let activity = 0n;
  let outsidePeriod = 0;
  for (const row of rows) {
    if (row.date < statement.from || row.date > statement.to) outsidePeriod++;
    else activity += row.cents;
  }
  if (outsidePeriod) return { outsidePeriod } as const;
  // CSV preview normalizes purchases to negative. A purchase increases the amount owed.
  const calculated = statement.opening + (statement.card ? -activity : activity);
  return { outsidePeriod: 0, calculated, difference: statement.closing - calculated };
}

const matchKey = (date: string, cents: bigint) => `${date}:${cents}`;

export function statementMatchCandidates(
  rows: StatementRow[],
  existing: StatementMatchRow[],
  selected: { manual: string; connected: string }
) {
  const index = new Map<string, { id: string; row: StatementMatchRow }[]>();
  for (const row of existing) {
    if (row.pending || row.currency !== 'USD' || row.accountKey !== selected[row.source]) continue;
    const cents = statementCents(String(row.amount));
    if (cents === null || cents === 0n) continue;
    const key = matchKey(row.date, cents);
    const id = JSON.stringify([row.source, row.accountKey, row.key, key, row.description]);
    const candidates = index.get(key) ?? [];
    candidates.push({ id, row });
    index.set(key, candidates);
  }
  return rows.flatMap((row) => {
    const candidates = index.get(matchKey(row.date, row.cents));
    return candidates ? [{ row, candidates }] : [];
  });
}
