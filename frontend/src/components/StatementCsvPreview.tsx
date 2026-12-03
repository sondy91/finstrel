import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import StatementReview, { type StatementSources } from './StatementReview';
import {
  MAX_STATEMENT_BYTES,
  formatStatementCents,
  parseStatementCsv,
  previewStatement,
  statementFields,
  type StatementColumns,
  type StatementCsv,
} from '@/lib/statementCsv';

const emptyColumns: StatementColumns = { date: '', description: '', amount: '' };
const labels = { date: 'Date column', description: 'Description column', amount: 'Amount column' };
const sampleSize = 25;

export default function StatementCsvPreview(sources: StatementSources) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Preview CSV</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Preview a statement CSV</DialogTitle>
          <DialogDescription>
            Review a local USD statement. Closing the preview discards your review.
          </DialogDescription>
        </DialogHeader>
        <StatementPreviewForm {...sources} />
      </DialogContent>
    </Dialog>
  );
}

function StatementPreviewForm(sources: StatementSources) {
  const [csv, setCsv] = useState<StatementCsv | null>(null);
  const [columns, setColumns] = useState(emptyColumns);
  const [dateFormat, setDateFormat] = useState<'iso' | 'us'>('iso');
  const [sign, setSign] = useState('');
  const [fileError, setFileError] = useState('');
  const [loading, setLoading] = useState(false);
  const readVersion = useRef(0);
  const selectedColumns = statementFields.map((field) => columns[field]);
  const mapped = selectedColumns.every(Boolean);
  const distinct = new Set(selectedColumns).size === statementFields.length;
  const preview = useMemo(
    () =>
      csv && mapped && distinct && sign
        ? previewStatement(csv, columns, dateFormat, sign === 'reverse')
        : null,
    [csv, mapped, distinct, sign, columns, dateFormat]
  );

  async function readFile(file?: File) {
    const version = ++readVersion.current;
    setCsv(null);
    setColumns(emptyColumns);
    setDateFormat('iso');
    setSign('');
    setFileError('');
    setLoading(Boolean(file));
    if (!file) return;
    try {
      if (file.size > MAX_STATEMENT_BYTES) throw new Error('Choose a CSV that is 1 MB or smaller.');
      const bytes = await file.arrayBuffer();
      if (version !== readVersion.current) return;
      let contents: string;
      try {
        contents = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        throw new Error('Save the statement as a UTF-8 CSV and try again.');
      }
      setCsv(parseStatementCsv(contents));
    } catch (error) {
      if (version === readVersion.current)
        setFileError(error instanceof Error ? error.message : 'Could not open the CSV.');
    } finally {
      if (version === readVersion.current) setLoading(false);
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-2">
        <Label htmlFor="statement-file">Statement file</Label>
        <Input
          id="statement-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => void readFile(event.target.files?.[0])}
        />
        <p className="text-sm text-muted-foreground">
          Use a UTF-8 CSV with headers and one signed USD amount column. Use plain amounts such as
          -42.50.
        </p>
        {loading && <p role="status">Reading statement…</p>}
        {fileError && (
          <p role="alert" className="text-sm text-destructive">
            {fileError}
          </p>
        )}
      </div>

      {csv && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {statementFields.map((field) => (
              <div key={field} className="min-w-0 space-y-1">
                <Label htmlFor={`statement-${field}`}>{labels[field]}</Label>
                <Select
                  id={`statement-${field}`}
                  value={columns[field]}
                  onChange={(event) => setColumns({ ...columns, [field]: event.target.value })}
                >
                  <option value="">Choose a column</option>
                  {csv.headers.map((header, index) => (
                    <option key={index} value={index}>
                      {index + 1}. {header || '(blank header)'}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
          {mapped && !distinct && (
            <p role="alert" className="text-sm text-destructive">
              Choose a different column for each field.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="statement-date-format">Date format</Label>
              <Select
                id="statement-date-format"
                value={dateFormat}
                onChange={(event) => setDateFormat(event.target.value === 'us' ? 'us' : 'iso')}
              >
                <option value="iso">YYYY-MM-DD</option>
                <option value="us">M/D/YYYY</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="statement-sign">Money out or card purchases</Label>
              <Select
                id="statement-sign"
                value={sign}
                onChange={(event) => setSign(event.target.value)}
              >
                <option value="">Choose their sign in the CSV</option>
                <option value="keep">Negative</option>
                <option value="reverse">Positive</option>
              </Select>
            </div>
          </div>
        </>
      )}

      {preview && (
        <>
          <p className="text-sm" role="status">
            {preview.rows.length} valid rows out of {csv?.records.length}.{' '}
            {preview.errors.length === 0 && (
              <>
                Net activity:{' '}
                <strong className="tabular-nums">{formatStatementCents(preview.net)}</strong>.
              </>
            )}
          </p>
          {preview.errors.length > 0 && (
            <div className="text-sm text-destructive" role="alert">
              <p>Correct {preview.errors.length} invalid rows to see the statement total.</p>
              <ul className="ml-5 list-disc">
                {preview.errors.slice(0, 5).map(({ number, message }) => (
                  <li key={number}>
                    Record {number}: {message}
                  </li>
                ))}
              </ul>
              {preview.errors.length > 5 && <p>Showing the first 5 errors.</p>}
            </div>
          )}
          {preview.rows.length > 0 && (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-left text-sm">
                <caption className="caption-bottom p-2 text-muted-foreground">
                  Showing {Math.min(sampleSize, preview.rows.length)} of {preview.rows.length} valid
                  rows.
                </caption>
                <thead className="border-b">
                  <tr>
                    <th className="p-2">Date</th>
                    <th className="p-2">Description</th>
                    <th className="p-2 text-right">USD</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, sampleSize).map((row) => (
                    <tr key={row.number} className="border-b last:border-b-0">
                      <td className="whitespace-nowrap p-2">{row.date}</td>
                      <td className="max-w-xs break-words p-2">{row.description}</td>
                      <td className="whitespace-nowrap p-2 text-right tabular-nums">
                        {formatStatementCents(row.cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {preview.errors.length === 0 && (
            <StatementReview
              key={JSON.stringify([columns, dateFormat, sign])}
              rows={preview.rows}
              {...sources}
            />
          )}
        </>
      )}
    </div>
  );
}
