import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { SaveStatementReview } from '@/wailsAdapter';
import { getPracticeSession } from '@/lib/practice';
import { errorText } from '@/lib/planning';
import { formatStatementCents, statementCents, type StatementRow } from '@/lib/statementCsv';
import {
  checkStatementBalance,
  statementMatchCandidates,
  type StatementAccount,
  type StatementMatchRow,
  type SavedStatement,
} from '@/lib/statementReview';

export type StatementSources = {
  accounts: StatementAccount[];
  existing: StatementMatchRow[];
};

export default function StatementReview({
  rows,
  accounts,
  existing,
}: StatementSources & { rows: StatementRow[] }) {
  const [manual, setManual] = useState('');
  const [connected, setConnected] = useState('');
  const [kind, setKind] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [opening, setOpening] = useState('');
  const [closing, setClosing] = useState('');
  const [page, setPage] = useState(0);
  const [matches, setMatches] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const selectedManual = accounts.some(
    (account) => account.source === 'manual' && account.key === manual
  )
    ? manual
    : '';
  const selectedConnected = accounts.some(
    (account) => account.source === 'connected' && account.key === connected
  )
    ? connected
    : '';
  const accountSelected = Boolean(selectedManual || selectedConnected);
  const start = statementCents(opening);
  const end = statementCents(closing);
  const validDates =
    /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
  const balance =
    accountSelected && kind && validDates && start !== null && end !== null
      ? checkStatementBalance(rows, {
          from,
          to,
          opening: start,
          closing: end,
          card: kind === 'card',
        })
      : null;

  const groups = useMemo(
    () =>
      statementMatchCandidates(rows, existing, {
        manual: selectedManual,
        connected: selectedConnected,
      }),
    [rows, existing, selectedManual, selectedConnected]
  );
  const confirmed = new Map<string, number>();
  for (const { row, candidates } of groups) {
    const id = matches[row.number];
    if (id && candidates.some((candidate) => candidate.id === id)) confirmed.set(id, row.number);
  }
  const activePage = Math.min(page, Math.max(0, groups.length - 1));
  const group = groups[activePage];

  async function saveReview() {
    if (!balance || balance.outsidePeriod !== 0 || start === null || end === null || saving) return;
    const primarySource = selectedManual ? 'manual' : 'connected';
    const primaryAccount = selectedManual || selectedConnected;
    const label = accounts.find(
      (account) => account.source === primarySource && account.key === primaryAccount
    )?.label;
    if (!label) return;
    const payload: SavedStatement = {
      label,
      manual: selectedManual,
      connected: selectedConnected,
      kind,
      from,
      to,
      opening: Number(start),
      closing: Number(end),
      rows: rows.map((row) => ({ ...row, cents: Number(row.cents) })),
      matches: groups.flatMap(({ row, candidates }) => {
        const id = matches[row.number];
        const candidate = candidates.find((candidate) => candidate.id === id);
        return candidate && confirmed.get(id) === row.number
          ? [
              {
                number: row.number,
                source: candidate.row.source,
                account: candidate.row.accountKey,
                entry: candidate.row.key,
              },
            ]
          : [];
      }),
    };
    setSaving(true);
    setSaveMessage('');
    setSaveError('');
    try {
      const result = await SaveStatementReview(JSON.stringify(payload));
      setSaveMessage(
        result.created
          ? 'Review saved. Open Saved statement reviews to see it.'
          : 'This activity is already saved for the account. The original review is in Saved statement reviews.'
      );
    } catch (error) {
      setSaveError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 rounded-md border p-4" aria-labelledby="statement-review-title">
      <div>
        <h3 id="statement-review-title" className="font-semibold">
          Review statement
        </h3>
        <p className="text-sm text-muted-foreground">
          Choose where this statement’s account appears in Finstrel. Select both sources only if
          they represent the same account.
        </p>
      </div>
      {accounts.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Add a USD account in Accounts to review matches and balances.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {(['manual', 'connected'] as const).map((source) => {
          const options = accounts.filter((account) => account.source === source);
          if (!options.length) return null;
          return (
            <div key={source} className="min-w-0 space-y-1">
              <Label htmlFor={`statement-account-${source}`}>
                {source === 'manual' ? 'Manual account' : 'Connected account'}
              </Label>
              <Select
                id={`statement-account-${source}`}
                value={source === 'manual' ? selectedManual : selectedConnected}
                onChange={(event) => {
                  (source === 'manual' ? setManual : setConnected)(event.target.value);
                  setMatches({});
                  setPage(0);
                  setOpening('');
                  setClosing('');
                }}
              >
                <option value="">Choose an account</option>
                {options.map((account) => (
                  <option key={account.key} value={account.key}>
                    {account.label}
                  </option>
                ))}
              </Select>
            </div>
          );
        })}
      </div>
      {accountSelected && (
        <>
          <div className="space-y-2">
            <Label htmlFor="statement-balance-kind">Statement balance type</Label>
            <Select
              id="statement-balance-kind"
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
                setOpening('');
                setClosing('');
              }}
            >
              <option value="">Choose a balance type</option>
              <option value="cash">Cash held (checking or savings)</option>
              <option value="card">Amount owed (credit card)</option>
            </Select>
            {kind && (
              <>
                <p className="text-sm text-muted-foreground">
                  Use the first and last dates covered, the balance before the first day, and the
                  balance after the last day.{' '}
                  {kind === 'card' &&
                    'Enter amounts owed as positive and card credits as negative.'}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="statement-from">First statement day</Label>
                    <Input
                      id="statement-from"
                      type="date"
                      value={from}
                      onChange={(event) => setFrom(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="statement-to">Last statement day</Label>
                    <Input
                      id="statement-to"
                      type="date"
                      value={to}
                      onChange={(event) => setTo(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="statement-opening">Opening balance (USD)</Label>
                    <Input
                      id="statement-opening"
                      inputMode="decimal"
                      value={opening}
                      onChange={(event) => setOpening(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="statement-closing">Statement closing balance (USD)</Label>
                    <Input
                      id="statement-closing"
                      inputMode="decimal"
                      value={closing}
                      onChange={(event) => setClosing(event.target.value)}
                    />
                  </div>
                </div>
                {from && to && !validDates && (
                  <p role="alert" className="text-sm text-destructive">
                    Enter a valid date range with the first day on or before the last day.
                  </p>
                )}
                {((opening.trim() && start === null) || (closing.trim() && end === null)) && (
                  <p role="alert" className="text-sm text-destructive">
                    Use plain balances such as 125.40 or -15.00.
                  </p>
                )}
                {balance &&
                  ('calculated' in balance && balance.calculated !== undefined ? (
                    <p role="status" className="text-sm tabular-nums">
                      Calculated closing balance{' '}
                      <strong>{formatStatementCents(balance.calculated, false)}</strong>.{' '}
                      {balance.difference === 0n ? (
                        'The balances agree.'
                      ) : (
                        <>
                          Statement minus calculated balance:{' '}
                          <strong>{formatStatementCents(balance.difference)}</strong>. Check the
                          dates, sign convention, and missing or extra rows.
                        </>
                      )}
                    </p>
                  ) : (
                    <p role="alert" className="text-sm text-destructive">
                      {balance.outsidePeriod} CSV rows fall outside those dates. Use the statement’s
                      date range or a CSV for that period.
                    </p>
                  ))}
              </>
            )}
          </div>
          <div className="space-y-2 border-t pt-3">
            <h4 className="font-medium">Possible matches</h4>
            <p className="text-sm text-muted-foreground">
              Compare posted entries with the same date and signed amount. Confirm a match only when
              both rows describe the same activity. Each existing entry can be used once in this
              preview.
            </p>
            <p className="text-sm" role="status">
              {confirmed.size} confirmed · {groups.length - confirmed.size} rows to review ·{' '}
              {rows.length - groups.length} rows without an exact match
            </p>
            {group && (
              <div className="space-y-2">
                <p className="break-words text-sm tabular-nums">
                  {group.row.date} · {group.row.description} ·{' '}
                  {formatStatementCents(group.row.cents)}
                </p>
                <Label htmlFor="statement-match">Match for CSV record {group.row.number}</Label>
                <Select
                  id="statement-match"
                  value={
                    confirmed.get(matches[group.row.number]) === group.row.number
                      ? matches[group.row.number]
                      : ''
                  }
                  onChange={(event) =>
                    setMatches({ ...matches, [group.row.number]: event.target.value })
                  }
                >
                  <option value="">Leave unmatched</option>
                  {group.candidates.map(({ id, row }, index) => (
                    <option
                      key={id}
                      value={id}
                      disabled={confirmed.has(id) && confirmed.get(id) !== group.row.number}
                    >
                      {index + 1}. {row.source === 'manual' ? 'Manual' : 'Connected'} ·{' '}
                      {row.description}
                    </option>
                  ))}
                </Select>
                <div className="flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={activePage === 0}
                    onClick={() => setPage(activePage - 1)}
                  >
                    Previous match
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {activePage + 1} of {groups.length}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={activePage + 1 >= groups.length}
                    onClick={() => setPage(activePage + 1)}
                  >
                    Next match
                  </Button>
                </div>
              </div>
            )}
          </div>
          {!getPracticeSession() && (
            <div className="space-y-2 border-t pt-3">
              <Button
                disabled={saving || balance?.outsidePeriod !== 0}
                onClick={() => void saveReview()}
              >
                {saving ? 'Saving review…' : 'Save statement review'}
              </Button>
              <p className="text-sm text-muted-foreground">
                Saves the statement rows, balances, and selected matches in the household’s local,
                unencrypted ledger.
              </p>
              {saveMessage && (
                <p role="status" className="text-sm">
                  {saveMessage}
                </p>
              )}
              {saveError && (
                <p role="alert" className="text-sm text-destructive">
                  {saveError}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
