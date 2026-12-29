import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { readBudgetActivity, type BudgetActivityRow } from '@/lib/budgetActivity';
import { dayLabel, todayKey } from '@/lib/planning';
import { reportMoney } from '@/lib/reportData';
import { cn } from '@/lib/utils';
import { GetBudgetPeriods } from '@/wailsAdapter';
import type { models } from '../../wailsjs/go/models';

type Period = models.BudgetPeriod;
type Activity = Awaited<ReturnType<typeof readBudgetActivity>>;
const dateKey = (value: unknown) => String(value).slice(0, 10);

export default function BudgetActualReport() {
  const [periods, setPeriods] = useState<Period[] | null>(null);
  const [selection, setSelection] = useState('');
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const entries: Period[] = (await GetBudgetPeriods()) || [];
        if (!active) return;
        setPeriods(
          entries
            .slice()
            .sort((a, b) => dateKey(b.startDate).localeCompare(dateKey(a.startDate)) || b.id - a.id)
        );
      } catch {
        if (active) setError(true);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [attempt]);

  if (error)
    return (
      <ReportError
        message="Could not load budget periods."
        onRetry={() => {
          setError(false);
          setAttempt((value) => value + 1);
        }}
      />
    );
  if (!periods)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading budget periods…
      </p>
    );
  if (!periods.length)
    return (
      <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
        Create a budget period in Budgets to compare your plan with spending.
      </p>
    );

  const today = todayKey();
  const active = periods.find(
    (period) =>
      period.status === 'Open' &&
      dateKey(period.startDate) <= today &&
      dateKey(period.endDate) >= today
  );
  const period =
    periods.find((entry) => String(entry.id) === selection) ??
    active ??
    periods.find((entry) => dateKey(entry.startDate) <= today) ??
    periods[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Budget vs. actual</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Compare saved envelope allocations with recorded expenses after refunds.
          </p>
        </div>
        <div className="w-full max-w-sm space-y-1">
          <Label htmlFor="budget-actual-period">Budget period</Label>
          <Select
            id="budget-actual-period"
            value={String(period.id)}
            onChange={(event) => setSelection(event.target.value)}
          >
            {periods.map((entry) => (
              <option key={entry.id} value={String(entry.id)}>
                {entry.name} · {dayLabel(dateKey(entry.startDate))} to{' '}
                {dayLabel(dateKey(entry.endDate))}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <BudgetPeriodActivity key={period.id} period={period} />
    </div>
  );
}

function BudgetPeriodActivity({ period }: { period: Period }) {
  const [data, setData] = useState<Activity | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    readBudgetActivity(period.id).then(
      (activity) => {
        if (active) setData(activity);
      },
      () => {
        if (active) setError(true);
      }
    );
    return () => {
      active = false;
    };
  }, [period.id, attempt]);

  if (error)
    return (
      <ReportError
        message="Could not load spending for this budget period."
        onRetry={() => {
          setError(false);
          setAttempt((value) => value + 1);
        }}
      />
    );
  if (!data)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading this period’s spending…
      </p>
    );

  const rows = data.rows
    .slice()
    .sort(
      (a, b) =>
        Math.max(0, difference(b)) - Math.max(0, difference(a)) ||
        b.spent - a.spent ||
        a.name.localeCompare(b.name)
    );
  const planned = rows.reduce((total, row) => total + row.planned, 0);
  const actual = rows.reduce((total, row) => total + row.spent, 0);
  const unallocated = rows.filter((row) => !row.allocated && cents(row.spent) > 0);
  const over = rows.filter((row) => row.allocated && difference(row) > 0);
  const max = rows.reduce((value, row) => Math.max(value, row.planned, row.spent), 0);
  const min = rows.reduce((value, row) => Math.min(value, row.spent), 0);
  const range = max - min || 1;
  const zero = ((0 - min) / range) * 100;

  return (
    <div className="space-y-5">
      <dl
        className="grid divide-y rounded-xl border bg-card px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        aria-label={`Budget totals for ${period.name}`}
      >
        {(
          [
            ['Planned', planned],
            ['Actual spending', actual],
            ['Plan remaining', (cents(planned) - cents(actual)) / 100],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="py-4 sm:px-4 sm:first:pl-0">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd
              className={cn(
                'mt-1 break-words text-2xl font-bold tabular-nums tracking-tight',
                label === 'Plan remaining' && value < 0 && 'text-destructive'
              )}
            >
              {rows.length ? reportMoney(value) : '—'}
            </dd>
          </div>
        ))}
      </dl>
      {
        <div className="flex items-start gap-2 rounded-lg border px-4 py-3 text-sm text-muted-foreground">
          {(data.warnings.length > 0 || data.sandbox) && (
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
            />
          )}
          <ul className="space-y-1">
            <li>
              Uses this period’s latest saved allocations. Activity may include pending entries and
              categorized transfers; imported history can be incomplete.
            </li>
            {data.sandbox && <li>Connected activity includes Sandbox data.</li>}
            {data.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      }
      <section
        className="min-w-0 rounded-xl border bg-card"
        aria-labelledby="budget-actual-categories"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
          <div>
            <h3 id="budget-actual-categories" className="font-bold">
              By expense category
            </h3>
            {!!rows.length && (
              <p className="mt-1 text-sm text-muted-foreground">
                {over.length} allocated {over.length === 1 ? 'category' : 'categories'} over plan,{' '}
                {unallocated.length} with spending and no allocation.
              </p>
            )}
          </div>
          {!!rows.length && (
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-sm bg-muted-foreground" />
                Planned
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-sm bg-[#3b9c8a]" />
                Actual
              </span>
            </div>
          )}
        </div>
        {rows.length ? (
          <ul className="divide-y px-5">
            {rows.map((row) => {
              const overBy = difference(row);
              const variance = !row.allocated
                ? 'No allocation'
                : overBy > 0
                  ? `${reportMoney(overBy / 100)} over plan`
                  : overBy < 0
                    ? `${reportMoney(-overBy / 100)} remaining`
                    : 'On plan';
              return (
                <li
                  key={row.id}
                  className="grid gap-2.5 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,0.9fr)] sm:items-center sm:gap-5"
                >
                  <div className="min-w-0">
                    <h4 className="break-words text-sm font-semibold">{row.name}</h4>
                    <p
                      className={cn(
                        'text-xs text-muted-foreground',
                        overBy > 0 && 'font-semibold text-destructive'
                      )}
                    >
                      {variance}
                    </p>
                  </div>
                  <div aria-hidden="true" className="space-y-1">
                    <ActivityBar
                      value={row.planned}
                      range={range}
                      zero={zero}
                      tone="bg-muted-foreground"
                    />
                    <ActivityBar
                      value={row.spent}
                      range={range}
                      zero={zero}
                      tone={overBy > 0 ? 'bg-destructive' : 'bg-[#3b9c8a]'}
                    />
                  </div>
                  <div className="text-xs tabular-nums sm:text-right">
                    <p>
                      <strong>{reportMoney(row.spent)}</strong>{' '}
                      <span className="text-muted-foreground">
                        {row.spent < 0 ? 'net refund' : 'actual'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      {row.allocated ? `${reportMoney(row.planned)} planned` : 'No planned amount'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            No expense allocations or recorded expense activity in this period.
          </p>
        )}
      </section>
    </div>
  );
}

const cents = (amount: number) => Math.round(amount * 100);
const difference = (row: BudgetActivityRow) => cents(row.spent) - cents(row.planned);

function ActivityBar({
  value,
  range,
  zero,
  tone,
}: {
  value: number;
  range: number;
  zero: number;
  tone: string;
}) {
  const width = (Math.abs(value) / range) * 100;
  return (
    <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
      <span
        className={cn('absolute inset-y-0 rounded-full', tone)}
        style={{ width: `${width}%`, left: `${value < 0 ? zero - width : zero}%` }}
      />
      {zero > 0 && zero < 100 && (
        <span className="absolute inset-y-0 w-px bg-foreground/40" style={{ left: `${zero}%` }} />
      )}
    </div>
  );
}

function ReportError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5 text-sm">
      <p role="alert">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
