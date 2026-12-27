import { useEffect, useState } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronRight, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import DashboardCashHistory from '@/components/DashboardCashHistory';
import ScheduledActivityPreview from '@/components/ScheduledActivityPreview';
import { dateKey, dayLabel, todayKey } from '@/lib/planning';
import { cn, formatMoney } from '@/lib/utils';
import { GetBudgetPeriods, GetCashFlowSummary } from '@/wailsAdapter';
import { readBudgetActivity, type BudgetActivityRow } from '@/lib/budgetActivity';
import { models } from '../../wailsjs/go/models';
import type { TransactionFilter } from '@/lib/transactionBrowser';

type Destination = 'Budgets' | 'Recurring' | 'Accounts' | 'Reports';
type Read<T> = { status: 'loading' | 'error' } | { status: 'ready'; data: T };
type Envelope = BudgetActivityRow;
type Budget = {
  period: models.BudgetPeriod;
  envelopes: Envelope[];
  warnings: string[];
  needsBankReview: boolean;
};
const loading = { status: 'loading' } as const;
const failed = { status: 'error' } as const;

function money(value: number) {
  return `${value < 0 ? '−' : ''}$${formatMoney(Math.abs(value))}`;
}

async function readBudget(): Promise<Budget | null> {
  const today = todayKey();
  const periods: models.BudgetPeriod[] = (await GetBudgetPeriods()) || [];
  const period = periods
    .filter(
      (p) =>
        p.status === 'Open' &&
        String(p.startDate).slice(0, 10) <= today &&
        String(p.endDate).slice(0, 10) >= today
    )
    .sort(
      (a, b) =>
        String(b.startDate).slice(0, 10).localeCompare(String(a.startDate).slice(0, 10)) ||
        b.id - a.id
    )[0];
  if (!period) return null;

  const { rows, warnings, needsBankReview } = await readBudgetActivity(period.id);
  const envelopes = rows
    .filter((row) => row.allocated)
    .sort((a, b) => {
      const overA = Math.max(0, a.spent - a.planned);
      const overB = Math.max(0, b.spent - b.planned);
      return overB - overA || usage(b) - usage(a) || a.name.localeCompare(b.name);
    });
  return { period, envelopes, warnings, needsBankReview };
}

function usage({ planned, spent }: Envelope) {
  return planned > 0 ? Math.min(100, Math.max(0, (spent / planned) * 100)) : spent > 0 ? 100 : 0;
}

export default function DashboardPage({
  onNavigate,
  onBrowseTransactions,
}: {
  onNavigate?: (view: Destination) => void;
  onBrowseTransactions?: (filter: TransactionFilter) => void;
}) {
  const [forecast, setForecast] = useState<Read<models.CashFlowSummary>>(loading);
  const [budget, setBudget] = useState<Read<Budget | null>>(loading);
  const [attempt, setAttempt] = useState(0);
  const today = new Date();
  const previewEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 29);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => GetCashFlowSummary())
      .then(
        (summary) => {
          if (active) setForecast(summary ? { status: 'ready', data: summary } : failed);
        },
        () => {
          if (active) setForecast(failed);
        }
      );
    readBudget().then(
      (data) => {
        if (active) setBudget({ status: 'ready', data });
      },
      () => {
        if (active) setBudget(failed);
      }
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  function reload() {
    if (forecast.status === 'error') setForecast(loading);
    if (budget.status === 'error') setBudget(loading);
    setAttempt((previous) => previous + 1);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cash through payday and progress on your current budget.
        </p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="payday-title"
          className="min-w-0 overflow-hidden rounded-xl border bg-card text-card-foreground"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
            <h2 id="payday-title" className="flex items-center gap-2 text-lg font-bold">
              <Wallet aria-hidden="true" className="size-5 text-muted-foreground" /> Until payday
            </h2>
            {onNavigate && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('Recurring')}>
                Open Recurring <ChevronRight aria-hidden="true" className="ml-1 size-4" />
              </Button>
            )}
          </div>
          {forecast.status === 'ready' ? (
            <PaydayPanel
              summary={forecast.data}
              onAccounts={onNavigate && (() => onNavigate('Accounts'))}
            />
          ) : (
            <PanelState
              state={forecast.status}
              loadingText="Loading payday forecast…"
              errorText="Unable to load your forecast."
              onRetry={reload}
            />
          )}
        </section>

        <section
          aria-labelledby="envelopes-title"
          className="min-w-0 rounded-xl border bg-card text-card-foreground"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
            <div className="min-w-0">
              <h2 id="envelopes-title" className="text-lg font-bold">
                Current envelopes
              </h2>
              {budget.status === 'ready' && budget.data && (
                <p className="break-words text-sm text-muted-foreground">
                  {budget.data.period.name}
                </p>
              )}
            </div>
            {onNavigate && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('Budgets')}>
                View budgets <ChevronRight aria-hidden="true" className="ml-1 size-4" />
              </Button>
            )}
          </div>
          {budget.status === 'ready' ? (
            <EnvelopePanel budget={budget.data} onBrowseTransactions={onBrowseTransactions} />
          ) : (
            <PanelState
              state={budget.status}
              loadingText="Loading envelope activity…"
              errorText="Unable to load current envelope activity."
              onRetry={reload}
            />
          )}
        </section>
      </div>
      {onNavigate && (
        <ScheduledActivityPreview
          title="Scheduled in the next 30 days"
          from={dateKey(today)}
          to={dateKey(previewEnd)}
          onRecurring={() => onNavigate('Recurring')}
        />
      )}
      <DashboardCashHistory onReports={onNavigate && (() => onNavigate('Reports'))} />
    </div>
  );
}

function PaydayPanel({
  summary,
  onAccounts,
}: {
  summary: models.CashFlowSummary;
  onAccounts?: () => void;
}) {
  const payday = summary.nextPaycheckDate ? dayLabel(String(summary.nextPaycheckDate)) : null;
  const overdue = summary.status === 'Payday overdue';
  const canProject = Boolean(payday) && !overdue;
  const shortfall = summary.projectedBalance < 0;
  const belowBuffer = summary.safeToSpend < 0;
  const status = shortfall
    ? 'Projected shortfall'
    : belowBuffer
      ? 'Below your cash buffer'
      : 'On track';

  return (
    <>
      <div className="border-y bg-muted/40 px-5 py-5 sm:px-6">
        {canProject ? (
          <>
            <p
              className={cn(
                'flex items-center gap-2 text-sm font-semibold',
                belowBuffer ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-300'
              )}
            >
              {belowBuffer ? (
                <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
              )}
              {status}
            </p>
            <p className="mt-3 text-sm font-medium text-muted-foreground">
              {belowBuffer ? 'Amount needed to reach your cash buffer' : 'Estimated safe to spend'}
            </p>
            <p className="mt-1 break-words text-4xl font-bold tabular-nums tracking-tight">
              {money(Math.abs(summary.safeToSpend))}
            </p>
            <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarDays aria-hidden="true" className="size-4 shrink-0" /> Next payday {payday}
            </p>
          </>
        ) : (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold">
              <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              {overdue ? 'Update your next payday' : 'Add your next payday'}
            </p>
            <p className="mt-3 text-sm font-medium text-muted-foreground">Cash available</p>
            <p className="mt-1 break-words text-4xl font-bold tabular-nums tracking-tight">
              {money(summary.cashAvailable)}
            </p>
            <p className="mt-2 max-w-prose text-sm text-muted-foreground">
              {overdue
                ? 'The saved payday has passed. Update your income schedule or the fallback date in Settings to see a new estimate.'
                : 'Add an income schedule in Recurring to estimate what you can spend before your next deposit.'}
            </p>
          </>
        )}
      </div>
      <div className="px-5 py-4 sm:px-6">
        {canProject && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">How calculated</summary>
            <dl className="mt-3 space-y-2.5 text-sm">
              <Amount label="Cash available" value={summary.cashAvailable} />
              {!!summary.incomeBeforeNextPaycheck && (
                <Amount
                  label="Income before next payday"
                  value={summary.incomeBeforeNextPaycheck}
                />
              )}
              <Amount label="Scheduled bills beyond envelopes" value={-summary.upcomingBills} />
              <Amount
                label="Remaining expense envelopes"
                value={-summary.flexibleSpendingRemaining}
              />
              <Amount label="Projected balance" value={summary.projectedBalance} strong />
              <Amount label="Desired cash buffer" value={-summary.desiredCashBuffer} />
            </dl>
          </details>
        )}
        <p
          className={cn(
            'text-xs leading-relaxed text-muted-foreground',
            canProject && 'mt-4 border-t pt-3'
          )}
        >
          Cash available includes only manual accounts marked for cash flow. Linked bank balances
          are not included, so this forecast may be incomplete. After recording a transaction, mark
          its scheduled occurrence paid or received in Recurring.
        </p>
        {onAccounts && (
          <Button variant="link" className="mt-1 h-auto px-0 py-1" onClick={onAccounts}>
            Review accounts
          </Button>
        )}
      </div>
    </>
  );
}

function Amount({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-3',
        strong && 'border-t pt-2.5 font-bold'
      )}
    >
      <dt className={strong ? undefined : 'text-muted-foreground'}>{label}</dt>
      <dd className="shrink-0 tabular-nums">{money(value)}</dd>
    </div>
  );
}

function PanelState({
  state,
  loadingText,
  errorText,
  onRetry,
}: {
  state: 'loading' | 'error';
  loadingText: string;
  errorText: string;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-2 border-t px-5 py-4 text-sm">
      {state === 'loading' ? (
        <p role="status" className="text-muted-foreground">
          {loadingText}
        </p>
      ) : (
        <>
          <p role="alert">{errorText}</p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </>
      )}
    </div>
  );
}

function EnvelopePanel({
  budget,
  onBrowseTransactions,
}: {
  budget: Budget | null;
  onBrowseTransactions?: (filter: TransactionFilter) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  if (!budget)
    return (
      <p className="border-t px-5 py-4 text-sm text-muted-foreground">
        There’s no open budget for today.
      </p>
    );
  const { envelopes, warnings, needsBankReview, period } = budget;
  const over = envelopes.filter(({ spent, planned }) => spent > planned).length;
  return (
    <>
      {envelopes.length > 0 ? (
        <>
          <p className="border-t bg-muted/40 px-5 py-2.5 text-sm">
            {over ? (
              <strong className="text-destructive">{over} over budget</strong>
            ) : (
              <span className="text-muted-foreground">None over budget</span>
            )}
            <span className="ml-2 text-muted-foreground">
              across {envelopes.length} expense {envelopes.length === 1 ? 'envelope' : 'envelopes'}
            </span>
          </p>
          <ul className="divide-y px-5">
            {(showAll ? envelopes : envelopes.slice(0, 5)).map((envelope) => {
              const { id, name, spent, planned } = envelope;
              const difference = planned - spent;
              const overBudget = difference < 0;
              return (
                <li key={id} className="space-y-1.5 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="min-w-0 break-words text-sm font-semibold">{name}</span>
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        overBudget ? 'font-semibold text-destructive' : 'text-muted-foreground'
                      )}
                    >
                      {money(Math.abs(difference))} {overBudget ? 'over' : 'remaining'}
                    </span>
                  </div>
                  <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        overBudget ? 'bg-destructive' : 'bg-primary'
                      )}
                      style={{ width: `${usage(envelope)}%` }}
                    />
                  </div>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {money(spent)} / {money(planned)}
                  </p>
                </li>
              );
            })}
          </ul>
          {envelopes.length > 5 && (
            <div className="border-t px-5 py-1">
              <Button
                variant="link"
                className="px-0"
                aria-expanded={showAll}
                onClick={() => setShowAll((value) => !value)}
              >
                {showAll ? 'Show fewer envelopes' : `Show all ${envelopes.length} envelopes`}
              </Button>
            </div>
          )}
        </>
      ) : (
        <p className="border-t px-5 py-4 text-sm text-muted-foreground">
          No expense envelopes in this budget period.
        </p>
      )}
      {warnings.length > 0 && (
        <div className="flex gap-2 border-t px-5 py-3 text-sm">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
          />
          <ul className="space-y-1 text-muted-foreground">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          {needsBankReview && onBrowseTransactions && (
            <Button
              variant="link"
              size="sm"
              onClick={() =>
                onBrowseTransactions({
                  source: 'connected',
                  from: String(period.startDate).slice(0, 10),
                  to: String(period.endDate).slice(0, 10),
                  unresolvedOnly: true,
                })
              }
            >
              Review unresolved transactions
            </Button>
          )}
        </div>
      )}
    </>
  );
}
