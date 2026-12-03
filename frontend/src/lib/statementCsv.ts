export const MAX_STATEMENT_BYTES = 1024 * 1024;
export const statementFields = ['date', 'description', 'amount'] as const;
export type StatementField = (typeof statementFields)[number];
export type StatementColumns = Record<StatementField, string>;

export function parseStatementCsv(text: string) {
  const field = /("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n?|\n|$)/y;
  const records: { number: number; cells: string[] }[] = [];
  let position = 0;
  let number = 1;
  while (position < text.length) {
    const cells: string[] = [];
    let delimiter: string;
    do {
      field.lastIndex = position;
      const match = field.exec(text);
      if (!match) throw new Error(`Invalid CSV quoting in record ${number}.`);
      const value = match[1];
      cells.push(value.startsWith('"') ? value.slice(1, -1).replace(/""/g, '"') : value);
      if (cells.length > 100) throw new Error('Use a CSV with at most 100 columns.');
      delimiter = match[2];
      position = field.lastIndex;
    } while (delimiter === ',');
    if (cells.length > 1 || cells[0].trim()) records.push({ number, cells });
    number++;
  }
  const header = records.shift();
  if (!header || !records.length)
    throw new Error('The CSV needs a header and at least one transaction.');
  return { headers: header.cells.map((cell) => cell.trim()), records };
}

export type StatementCsv = ReturnType<typeof parseStatementCsv>;

function statementDate(value: string, format: 'iso' | 'us') {
  const match = value
    .trim()
    .match(format === 'iso' ? /^(\d{4})-(\d{2})-(\d{2})$/ : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [year, month, day] = format === 'iso' ? match.slice(1) : [match[3], match[1], match[2]];
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return year !== '0000' &&
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

export function statementCents(value: string) {
  const match = value.trim().match(/^([+-]?)(\d{1,12})(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const cents = BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] === '-' ? -cents : cents;
}

export function formatStatementCents(cents: bigint, showPlus = true) {
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : showPlus ? '+' : ''}$${(absolute / 100n).toLocaleString('en-US')}.${String(absolute % 100n).padStart(2, '0')}`;
}

export type StatementRow = ReturnType<typeof previewStatement>['rows'][number];

export function previewStatement(
  csv: StatementCsv,
  columns: StatementColumns,
  format: 'iso' | 'us',
  reverse: boolean
) {
  const [dateColumn, descriptionColumn, amountColumn] = statementFields.map((key) =>
    Number(columns[key])
  );
  const rows = [];
  const errors = [];
  let net = 0n;
  for (const { number, cells } of csv.records) {
    if (cells.length !== csv.headers.length) {
      errors.push({ number, message: 'Column count differs from the header.' });
      continue;
    }
    const date = statementDate(cells[dateColumn], format);
    const description = cells[descriptionColumn].trim();
    const amount = statementCents(cells[amountColumn]);
    if (!date || !description || amount === null) {
      const fields = [
        !date && 'date',
        !description && 'description',
        amount === null && 'amount',
      ].filter(Boolean);
      errors.push({ number, message: `Check ${fields.join(', ')}.` });
      continue;
    }
    const cents = reverse ? -amount : amount;
    net += cents;
    rows.push({ number, date, description, cents });
  }
  return { rows, errors, net };
}
