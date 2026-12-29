import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  GetBudgetReview,
  GetBudgetAllocationsByBudgetPeriodID,
  GetCategories,
  UpdateBudgetPeriodStatus,
} from '@/wailsAdapter';
import { dayLabel, errorText, todayKey } from '@/lib/planning';
import { bankMoney, type TransactionFilter } from '@/lib/transactionBrowser';
import { models } from '../../wailsjs/go/models';

type Review = {
  manualCount: number;
  manualPending: number;
  manualExpenses: number;
  spentByCategory: Record<string, number>;
  uncategorizedCount: number;
  unsupportedCurrencyCount: number;
  convertedCurrencyCount: number;
  possibleBankOverlap: boolean;
  plannedExpenses: number;
  importedCount: number;
  importedPending: number;
  importedExpensesUSD: number;
  environment: string;
  bankNotice: string;
  imported: {
    date: string;
    institution: string;
    description: string;
    category: string;
    currency: string;
    amount: number;
    amountUsd?: number | null;
    pending: boolean;
  }[];
};
export default function BudgetCloseoutPanel({
  periods,
  selected,
  onSelect,
  onClosed,
  onStartNext,
  revision = 0,
  onBrowseTransactions,
}: {
  periods: models.BudgetPeriod[];
  selected: models.BudgetPeriod | null;
  onSelect: (p: models.BudgetPeriod) => void;
  onClosed: () => void;
  onStartNext?: (p: models.BudgetPeriod) => void;
  revision?: number;
  onBrowseTransactions?: (filter: TransactionFilter) => void;
}) {
  const queue = periods
    .filter((p) => p.status === 'Open' && String(p.endDate).slice(0, 10) < todayKey())
    .sort((a, b) => String(a.endDate).localeCompare(String(b.endDate)));
  const [reviewId, setReviewId] = useState<number | null>(null);
  const reviewPeriod = queue.find((p) => p.id === reviewId);
  const [review, setReview] = useState<Review | null>(null);
  const [envelopes, setEnvelopes] = useState<
    { id: number; name: string; planned: number; next: number }[]
  >([]);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setReview(null);
    setEnvelopes([]);
    setChecked(false);
    setError('');
    if (reviewPeriod)
      Promise.all([
        GetBudgetReview(reviewPeriod.id),
        GetBudgetAllocationsByBudgetPeriodID(reviewPeriod.id),
        GetCategories(),
      ])
        .then(
          ([v, allocations, categories]: [
            Review,
            models.BudgetAllocation[],
            models.Category[],
          ]) => {
            if (!active) return;
            const categoryMap = new Map(
              (categories || []).filter((c) => c.type === 'Expense').map((c) => [c.id, c])
            );
            const amounts = new Map(
              (allocations || []).map((a) => [a.categoryId, a.allocatedAmount])
            );
            setEnvelopes(
              [...categoryMap.values()]
                .filter((c) => amounts.has(c.id) || (v.spentByCategory?.[c.id] || 0) !== 0)
                .map((c) => ({
                  id: c.id,
                  name: c.name,
                  planned: amounts.get(c.id) || 0,
                  next: c.defaultAmount || 0,
                }))
            );
            setReview(v);
          }
        )
        .catch((e: unknown) => {
          if (active) setError(errorText(e));
        });
    return () => {
      active = false;
    };
  }, [reviewPeriod?.id, reviewPeriod?.startDate, reviewPeriod?.endDate, revision]);
  const close = async () => {
    if (!reviewPeriod || !checked || busy) return;
    setBusy(true);
    try {
      await UpdateBudgetPeriodStatus(reviewPeriod.id, 'Closed');
      setReviewId(null);
      onClosed();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const browse = (unresolvedOnly = false) => {
    if (!reviewPeriod || !onBrowseTransactions) return;
    const filter: TransactionFilter = {
      source: 'connected',
      from: String(reviewPeriod.startDate).slice(0, 10),
      to: String(reviewPeriod.endDate).slice(0, 10),
      ...(unresolvedOnly ? { unresolvedOnly: true } : {}),
    };
    setReviewId(null);
    onBrowseTransactions(filter);
  };
  if (!queue.length) return null;
  const spent = review
    ? Object.values(review.spentByCategory || {}).reduce((sum, amount) => sum + amount, 0)
    : 0;
  const remaining = review ? review.plannedExpenses - spent : 0;
  return (
    <section
      className="mb-6 rounded-lg border bg-muted/20 px-4 py-3"
      aria-label="Budget closeout queue"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Clock3 className="h-4 w-4 text-muted-foreground" />
          Finish past budgets{' '}
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{queue.length}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {queue.map((p) => (
            <Button
              key={p.id}
              variant={selected?.id === p.id ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => {
                onSelect(p);
                setReviewId(p.id);
              }}
            >
              Review {p.name}
            </Button>
          ))}
        </div>
      </div>
      <Dialog
        open={!!reviewPeriod}
        onOpenChange={(open) => {
          if (!open && !busy) setReviewId(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Finish {reviewPeriod?.name}</DialogTitle>
            <DialogDescription>
              {reviewPeriod
                ? `${dayLabel(String(reviewPeriod.startDate))} – ${dayLabel(String(reviewPeriod.endDate))}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {!review && !error && (
            <p role="status" className="py-8 text-center text-sm text-muted-foreground">
              Loading review…
            </p>
          )}
          {review && (
            <div className="space-y-6">
              <section aria-label="Expense summary">
                <div className="grid grid-cols-3 divide-x rounded-lg border bg-muted/20 py-5">
                  {[
                    ['Planned', review.plannedExpenses],
                    ['Spent', spent],
                    ['Remaining', remaining],
                  ].map(([label, value]) => (
                    <div key={label} className="px-4">
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p
                        className={`mt-1 text-xl font-semibold tabular-nums ${label === 'Remaining' && remaining < 0 ? 'text-destructive' : ''}`}
                      >
                        {bankMoney(Number(value), 'USD')}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Categorized transactions count toward spending in USD, including converted
                  amounts.
                </p>
              </section>
              {envelopes.length > 0 && (
                <section aria-label="Envelope review" className="space-y-3">
                  <h3 className="text-sm font-semibold">Envelopes</h3>
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs text-muted-foreground">
                        <tr>
                          <th className="p-3">Category</th>
                          <th className="p-3">Planned</th>
                          <th className="p-3">Spent</th>
                          <th className="p-3">Carry</th>
                          <th className="p-3">Next contribution</th>
                        </tr>
                      </thead>
                      <tbody>
                        {envelopes.map((envelope) => {
                          const spending = review.spentByCategory?.[envelope.id] || 0;
                          const carry = envelope.planned - spending;
                          return (
                            <tr key={envelope.id} className="border-t">
                              <th scope="row" className="p-3 font-medium">
                                {envelope.name}
                              </th>
                              <td className="p-3">{bankMoney(envelope.planned, 'USD')}</td>
                              <td className="p-3">{bankMoney(spending, 'USD')}</td>
                              <td className={`p-3 ${carry < 0 ? 'text-destructive' : ''}`}>
                                {bankMoney(carry, 'USD')}
                              </td>
                              <td className="p-3">{bankMoney(envelope.next, 'USD')}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
              <section className="space-y-3" aria-label="Bank history">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">
                      Bank history{' '}
                      <span className="ml-1 font-normal text-muted-foreground">
                        {review.importedCount} transactions
                      </span>
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {bankMoney(review.importedExpensesUSD, 'USD')} USD outflows
                    </p>
                  </div>
                  {onBrowseTransactions && (
                    <Button variant="outline" size="sm" onClick={() => browse()}>
                      Review bank transactions <ArrowUpRight className="ml-2 h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                {(review.uncategorizedCount > 0 || review.unsupportedCurrencyCount > 0) &&
                  onBrowseTransactions && (
                    <Button variant="outline" size="sm" onClick={() => browse(true)}>
                      Review unresolved transactions
                    </Button>
                  )}
                <div className="flex flex-wrap gap-2">
                  {review.uncategorizedCount > 0 && (
                    <span className="rounded bg-amber-500/10 px-2 py-1 text-xs">
                      {review.uncategorizedCount} uncategorized
                    </span>
                  )}
                  {review.convertedCurrencyCount > 0 && (
                    <span className="rounded bg-muted px-2 py-1 text-xs text-muted-foreground">
                      {review.convertedCurrencyCount} converted to USD
                    </span>
                  )}
                  {review.unsupportedCurrencyCount > 0 && (
                    <span className="rounded bg-amber-500/10 px-2 py-1 text-xs">
                      {review.unsupportedCurrencyCount} unconverted excluded
                    </span>
                  )}
                  {review.possibleBankOverlap && (
                    <span className="rounded bg-amber-500/10 px-2 py-1 text-xs">
                      Connected and disconnected history may overlap
                    </span>
                  )}
                  {review.environment === 'sandbox' && (
                    <span className="rounded bg-amber-500/10 px-2 py-1 text-xs text-amber-800 dark:text-amber-300">
                      Test bank data
                    </span>
                  )}
                  {review.manualPending + review.importedPending > 0 && (
                    <span className="rounded bg-amber-500/10 px-2 py-1 text-xs text-amber-800 dark:text-amber-300">
                      {review.manualPending + review.importedPending} pending records
                    </span>
                  )}
                </div>
                {review.bankNotice?.includes('could not be opened') && (
                  <p role="alert" className="text-sm text-destructive">
                    Bank history unavailable. Check Accounts before closing.
                  </p>
                )}
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Source details</summary>
                  <p className="mt-2 max-w-prose leading-relaxed">
                    {review.bankNotice} {review.manualCount} manual records ({review.manualPending}{' '}
                    pending); {review.importedCount} bank records ({review.importedPending}{' '}
                    pending). Bank and manual records may overlap.{' '}
                    {review.environment === 'sandbox' ? 'Test bank data is simulated.' : ''}
                  </p>
                </details>
              </section>
              <footer className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setChecked(e.target.checked)}
                  />
                  I’ve checked this period.
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={onStartNext ? 'outline' : 'default'}
                    disabled={!checked || busy}
                    onClick={() => void close()}
                  >
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    {busy ? 'Closing…' : 'Close budget'}
                  </Button>
                  {onStartNext && (
                    <Button
                      disabled={!checked || busy}
                      onClick={() => {
                        if (!reviewPeriod) return;
                        setReviewId(null);
                        onStartNext(reviewPeriod);
                      }}
                    >
                      Close and start next period
                    </Button>
                  )}
                </div>
              </footer>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
