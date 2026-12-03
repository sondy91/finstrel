import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { errorText } from '@/lib/planning';
import { formatStatementCents } from '@/lib/statementCsv';
import { checkStatementBalance, type SavedStatement } from '@/lib/statementReview';
import { GetStatementReview, ListStatementReviews } from '@/wailsAdapter';

export default function SavedStatementReviews() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Saved statement reviews</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Saved statement reviews</DialogTitle>
          <DialogDescription>
            Saved reviews record your statement and matches for reference. They are separate from
            posted transactions.
          </DialogDescription>
        </DialogHeader>
        <ReviewBrowser />
      </DialogContent>
    </Dialog>
  );
}

function ReviewBrowser() {
  const [reviews, setReviews] = useState<Awaited<ReturnType<typeof ListStatementReviews>>>(null);
  const [review, setReview] = useState<SavedStatement | null>(null);
  const [loadingReview, setLoadingReview] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    ListStatementReviews()
      .then((items) => {
        if (active) setReviews(items ?? []);
      })
      .catch((reason) => {
        if (active) setError(errorText(reason));
      });
    return () => {
      active = false;
    };
  }, []);

  async function open(id: number) {
    setLoadingReview(true);
    setError('');
    try {
      const contents = await GetStatementReview(id);
      setReview(JSON.parse(contents) as SavedStatement);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoadingReview(false);
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {((!reviews && !error) || loadingReview) && (
        <p role="status" className="text-sm">
          Loading saved reviews…
        </p>
      )}
      {review ? (
        <>
          <Button variant="outline" size="sm" onClick={() => setReview(null)}>
            Back to saved reviews
          </Button>
          <SavedReviewDetails review={review} />
        </>
      ) : (
        reviews &&
        (reviews.length ? (
          <ul className="space-y-2">
            {reviews.map(({ id, label, from, to }) => (
              <li key={id}>
                <Button
                  variant="outline"
                  className="h-auto w-full justify-start whitespace-normal text-left"
                  disabled={loadingReview}
                  onClick={() => void open(id)}
                >
                  {label} · {from} to {to}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No statement reviews saved yet.</p>
        ))
      )}
    </div>
  );
}

const pageSize = 25;

function SavedReviewDetails({ review }: { review: SavedStatement }) {
  const [page, setPage] = useState(0);
  const rows = review.rows.map((row) => ({ ...row, cents: BigInt(row.cents) }));
  const matches = new Map((review.matches ?? []).map((match) => [match.number, match.source]));
  const opening = BigInt(review.opening);
  const closing = BigInt(review.closing);
  const balance = checkStatementBalance(rows, {
    from: review.from,
    to: review.to,
    opening,
    closing,
    card: review.kind === 'card',
  });
  const first = page * pageSize;

  return (
    <div className="space-y-3 text-sm">
      <h3 className="text-base font-semibold break-words">{review.label}</h3>
      <p>
        {review.from} to {review.to} · {review.kind === 'card' ? 'Amount owed' : 'Cash held'}
      </p>
      <p>
        Opening balance {formatStatementCents(opening, false)} · Statement closing balance{' '}
        {formatStatementCents(closing, false)}
      </p>
      {balance.calculated !== undefined && (
        <p>
          Calculated closing balance {formatStatementCents(balance.calculated, false)}.{' '}
          {balance.difference === 0n
            ? 'The balances agree.'
            : `Statement minus calculated balance: ${formatStatementCents(balance.difference)}.`}
        </p>
      )}
      <p>
        {rows.length} rows · {matches.size} confirmed matches
      </p>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-left text-sm">
          <thead className="border-b">
            <tr>
              <th className="p-2">Date</th>
              <th className="p-2">Description</th>
              <th className="p-2 text-right">USD</th>
              <th className="p-2">Saved match</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(first, first + pageSize).map((row) => (
              <tr className="border-b last:border-b-0" key={row.number}>
                <td className="whitespace-nowrap p-2">{row.date}</td>
                <td className="max-w-xs break-words p-2">{row.description}</td>
                <td className="whitespace-nowrap p-2 text-right tabular-nums">
                  {formatStatementCents(row.cents)}
                </td>
                <td className="p-2">
                  {matches.get(row.number) === 'manual'
                    ? 'Manual entry'
                    : matches.has(row.number)
                      ? 'Connected entry'
                      : 'Unmatched'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > pageSize && (
        <div className="flex items-center justify-between gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            Previous rows
          </Button>
          <span>
            {first + 1}–{Math.min(first + pageSize, rows.length)} of {rows.length}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={first + pageSize >= rows.length}
            onClick={() => setPage(page + 1)}
          >
            Next rows
          </Button>
        </div>
      )}
    </div>
  );
}
