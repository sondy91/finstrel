import BudgetProgress from './BudgetProgress';
import { cn, formatMoney } from '@/lib/utils';

type SummaryGroup = { name: string; planned: number; actual: number };
const money = (amount: number) => `${amount < 0 ? '-' : ''}$${formatMoney(Math.abs(amount))}`;

export default function BudgetSummary({
  income,
  expenses,
  carry,
  actualIncome,
  actualExpenses,
  groups,
  reserves,
  ready,
  unbudgeted,
}: {
  income: number;
  expenses: number;
  carry: number;
  actualIncome: number;
  actualExpenses: number;
  groups: SummaryGroup[];
  reserves: number;
  ready: boolean;
  unbudgeted: number;
}) {
  const left = Math.round((income + carry - expenses) * 100) / 100;
  return (
    <aside
      aria-label="Budget summary"
      className="space-y-5 self-start rounded-xl border bg-card p-5 xl:sticky xl:top-5"
    >
      <div
        className={cn(
          'rounded-xl p-5',
          ready && left < 0
            ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
            : 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
        )}
      >
        <p className="text-sm font-semibold">
          {ready
            ? left < 0
              ? 'Over available plan'
              : 'Left to budget'
            : 'Budget summary unavailable'}
        </p>
        <p className="mt-2 text-3xl font-bold tabular-nums">
          {ready ? money(Math.abs(left)) : '—'}
        </p>
        <p className="mt-2 text-xs">
          {ready
            ? 'Planned income plus signed carry minus planned expenses'
            : 'Load budget activity to calculate carry and planned income.'}
        </p>
      </div>
      <h3 className="text-lg font-bold">Budget summary</h3>
      <dl className="space-y-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Planned income</dt>
          <dd className="font-semibold tabular-nums">{money(income)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Carried balance included</dt>
          <dd className="tabular-nums">{ready ? money(carry) : '—'}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Planned expenses</dt>
          <dd className="font-semibold tabular-nums">{money(expenses)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Recurring reserves included</dt>
          <dd className="tabular-nums">{money(reserves)}</dd>
        </div>
        <div className="flex justify-between gap-3 border-t pt-3">
          <dt className="text-muted-foreground">Actual income</dt>
          <dd className="tabular-nums">{ready ? money(actualIncome) : '—'}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Actual spending</dt>
          <dd className="tabular-nums">{ready ? money(actualExpenses) : '—'}</dd>
        </div>
      </dl>
      {unbudgeted !== 0 && ready && (
        <p
          role="status"
          className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300"
        >
          {money(unbudgeted)} actual spending has no envelope. Add envelopes to include it in the
          plan.
        </p>
      )}
      <div className="divide-y border-t">
        {groups.map((group) => (
          <div key={group.name} className="space-y-2 py-4">
            <div className="flex justify-between gap-3 text-sm">
              <span className="font-semibold">{group.name}</span>
              <span className="text-muted-foreground">{money(group.planned)} planned</span>
            </div>
            {ready && (
              <BudgetProgress
                planned={group.planned}
                actual={group.actual}
                label={`${group.name} spending`}
              />
            )}
            <div className="flex justify-between gap-3 text-xs">
              <span>{ready ? `${money(group.actual)} spent` : 'Activity unavailable'}</span>
              <span
                className={cn(
                  ready && group.planned - group.actual < 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                )}
              >
                {ready ? `${money(group.planned - group.actual)} remaining` : '—'}
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Reserves are planned money, not recorded payments. Actuals use categorized transactions in
        this period.
      </p>
    </aside>
  );
}
