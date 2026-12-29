import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import BudgetActualReport from '@/components/BudgetActualReport';
import RecordedCashFlowChart from '@/components/RecordedCashFlowChart';
import { buildReportData, readReportInputs, reportMoney } from '@/lib/reportData';

type ReportData = ReturnType<typeof buildReportData>;
type Inputs = Awaited<ReturnType<typeof readReportInputs>>;

export default function ReportsPage() {
  const [view, setView] = useState<'cash-flow' | 'budget'>('cash-flow');
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Reports</h1>
      </header>
      <div className="flex flex-wrap gap-1 border-b pb-2" role="group" aria-label="Choose report">
        <Button
          variant={view === 'cash-flow' ? 'secondary' : 'ghost'}
          aria-pressed={view === 'cash-flow'}
          onClick={() => setView('cash-flow')}
        >
          Cash flow
        </Button>
        <Button
          variant={view === 'budget' ? 'secondary' : 'ghost'}
          aria-pressed={view === 'budget'}
          onClick={() => setView('budget')}
        >
          Budget vs. actual
        </Button>
      </div>
      {view === 'cash-flow' ? <CashFlowReport /> : <BudgetActualReport />}
    </div>
  );
}

function CashFlowReport() {
  const [inputs, setInputs] = useState<Inputs | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [month, setMonth] = useState('');

  useEffect(() => {
    let active = true;
    readReportInputs().then(
      (data) => {
        if (active) setInputs(data);
      },
      () => {
        if (active) setError(true);
      }
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  const all = useMemo(() => inputs && buildReportData(...inputs), [inputs]);
  const selected = useMemo(
    () => (inputs && month ? buildReportData(...inputs, month) : all),
    [inputs, month, all]
  );
  const history = all?.monthlyData.slice(-12) || [];
  const period =
    all?.monthlyData.find((entry) => entry.key === month)?.name || 'All recorded months';
  const income = selected?.monthlyData.reduce((total, entry) => total + entry.income, 0) ?? 0;
  const expenses = selected?.monthlyData.reduce((total, entry) => total + entry.expense, 0) ?? 0;
  const sandbox = inputs?.[2].environment === 'sandbox';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Cash flow</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Explore where money came from and where it went.
          </p>
        </div>
        {!!all?.monthlyData.length && (
          <div className="min-w-48 space-y-1">
            <Label htmlFor="report-period">Spending breakdown period</Label>
            <Select
              id="report-period"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            >
              <option value="">All recorded months</option>
              {all.monthlyData
                .slice()
                .reverse()
                .map((entry) => (
                  <option key={entry.key} value={entry.key}>
                    {entry.name}
                  </option>
                ))}
            </Select>
          </div>
        )}
      </div>
      {error ? (
        <div className="space-y-3 rounded-xl border bg-card p-5 text-sm">
          <p role="alert">Could not load report data.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError(false);
              setAttempt((value) => value + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : !selected || !all ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading reports…
        </p>
      ) : (
        <>
          <dl
            className="grid divide-y rounded-xl border bg-card px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
            aria-label={`Recorded totals for ${period}`}
          >
            {[
              ['Income', income],
              ['Expenses after refunds', expenses],
              ['Income less expenses', income - expenses],
            ].map(([label, value]) => (
              <div key={label} className="py-4 sm:px-4 sm:first:pl-0">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 break-words text-2xl font-bold tabular-nums tracking-tight">
                  {selected.monthlyData.length ? reportMoney(Number(value)) : '—'}
                </dd>
              </div>
            ))}
          </dl>
          {
            <div className="flex items-start gap-2 rounded-lg border px-4 py-3 text-sm text-muted-foreground">
              {(all.excluded > 0 || all.possibleOverlap || sandbox) && (
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
                />
              )}
              <div className="space-y-1">
                <p>
                  Based on manual entries and categorized bank activity in USD, including converted
                  amounts. Figures may include pending entries and transfers categorized as income
                  or expenses.
                </p>
                {sandbox && <p>Connected activity can include Sandbox data.</p>}
                {all.excluded > 0 && (
                  <p>
                    {all.excluded} uncategorized or unconverted bank{' '}
                    {all.excluded === 1 ? 'transaction is' : 'transactions are'} excluded across
                    recorded history.
                  </p>
                )}
                {all.possibleOverlap && (
                  <p>
                    Bank and other transactions may overlap. Review possible duplicates in
                    Transactions.
                  </p>
                )}
              </div>
            </div>
          }
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <section
              aria-labelledby="report-cash-flow"
              className="min-w-0 rounded-xl border bg-card"
            >
              <header className="border-b px-5 py-4">
                <h2 id="report-cash-flow" className="text-lg font-bold">
                  Monthly cash flow
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Up to 12 months with recorded activity. Gaps may indicate missing history.
                </p>
              </header>
              {history.length ? (
                <>
                  <div className="px-4 py-4">
                    <RecordedCashFlowChart months={history} />
                  </div>
                  <details className="border-t px-5 py-3 text-sm">
                    <summary className="cursor-pointer self-start rounded font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
                      View monthly amounts
                    </summary>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left tabular-nums">
                        <thead>
                          <tr>
                            <th className="py-2 pr-2" scope="col">
                              Month
                            </th>
                            <th className="py-2 pr-2 text-right" scope="col">
                              Income
                            </th>
                            <th className="py-2 text-right" scope="col">
                              Expenses after refunds
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {history.map((entry) => (
                            <tr key={entry.key} className="border-t">
                              <th className="whitespace-nowrap py-2 pr-2 font-medium" scope="row">
                                {entry.name}
                              </th>
                              <td className="py-2 pr-2 text-right">{reportMoney(entry.income)}</td>
                              <td className="py-2 text-right">{reportMoney(entry.expense)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </>
              ) : (
                <p className="px-5 py-4 text-sm text-muted-foreground">No transactions yet.</p>
              )}
            </section>
            <CategoryReport selected={selected} period={period} />
          </div>
        </>
      )}
    </div>
  );
}

function CategoryReport({ selected, period }: { selected: ReportData; period: string }) {
  const spending = selected.categoryData.reduce(
    (total, { value }) => total + Math.max(0, value),
    0
  );
  const largest = selected.categoryData.reduce(
    (max, { value }) => Math.max(max, Math.abs(value)),
    0
  );
  return (
    <section aria-labelledby="report-categories" className="min-w-0 rounded-xl border bg-card">
      <header className="border-b px-5 py-4">
        <h2 id="report-categories" className="text-lg font-bold">
          Spending by category
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {period}. Percentages show each category’s share of net spending among categories with
          expenses.
        </p>
      </header>
      {selected.categoryData.length ? (
        <ul className="divide-y px-5">
          {selected.categoryData.map(({ name, value }) => (
            <li key={name} className="space-y-1.5 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                <span className="min-w-0 break-words font-semibold">
                  {name}{' '}
                  <span className="font-normal text-muted-foreground">
                    {value > 0 ? `${Math.round((value / spending) * 100)}%` : 'Net refund'}
                  </span>
                </span>
                <strong className="tabular-nums">{reportMoney(value)}</strong>
              </div>
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${value < 0 ? 'bg-teal-600 dark:bg-teal-400' : 'bg-primary'}`}
                  style={{ width: `${(Math.abs(value) / largest) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-muted-foreground">No categorized spending yet.</p>
      )}
    </section>
  );
}
