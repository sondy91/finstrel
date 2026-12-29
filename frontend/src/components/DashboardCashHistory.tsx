import { useEffect, useState } from 'react';
import { BarChart3, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import RecordedCashFlowChart from './RecordedCashFlowChart';
import { buildReportData, readReportInputs, reportMoney } from '@/lib/reportData';

export default function DashboardCashHistory({ onReports }: { onReports?: () => void }) {
  const [result, setResult] = useState<
    { data: ReturnType<typeof buildReportData>; sandbox: boolean } | 'unavailable' | null
  >(null);

  useEffect(() => {
    let active = true;
    readReportInputs().then(
      (inputs) => {
        if (active)
          setResult({
            data: buildReportData(...inputs),
            sandbox: inputs[2].environment === 'sandbox',
          });
      },
      () => {
        if (active) setResult('unavailable');
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const recorded = result && result !== 'unavailable' ? result.data.monthlyData.slice(-6) : [];
  const latest = recorded[recorded.length - 1];
  return (
    <section
      aria-labelledby="cash-history-title"
      className="min-w-0 rounded-xl border bg-card text-card-foreground"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <div>
          <h2 id="cash-history-title" className="flex items-center gap-2 text-lg font-bold">
            <BarChart3 className="size-5 text-muted-foreground" aria-hidden="true" /> Recorded cash
            flow
          </h2>
          {latest && (
            <p className="mt-1 text-sm text-muted-foreground">
              Income and expenses across your latest recorded months.
            </p>
          )}
        </div>
        {onReports && (
          <Button variant="ghost" size="sm" onClick={onReports}>
            View reports <ChevronRight className="ml-1 size-4" aria-hidden="true" />
          </Button>
        )}
      </header>
      <div className="space-y-3 border-t px-5 py-4">
        {!result ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading recorded cash flow…
          </p>
        ) : result === 'unavailable' ? (
          <p className="text-sm text-muted-foreground">
            Cash flow history is unavailable. Open Reports to try again.
          </p>
        ) : latest ? (
          <>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <strong>{latest.name}</strong>
              <span>
                Income <strong className="tabular-nums">{reportMoney(latest.income)}</strong>
              </span>
              <span>
                Expenses after refunds{' '}
                <strong className="tabular-nums">{reportMoney(latest.expense)}</strong>
              </span>
            </p>
            <RecordedCashFlowChart months={recorded} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Record transactions to see monthly income and expenses.
          </p>
        )}
        {result && result !== 'unavailable' && (
          <p className="border-t pt-3 text-xs text-muted-foreground">
            {result.sandbox && 'Connected activity can include Sandbox data. '}
            {result.data.possibleOverlap && 'Transactions from multiple sources may overlap. '}
            {result.data.excluded > 0 &&
              `${result.data.excluded} uncategorized or unconverted bank transactions are excluded across recorded history. `}
            Includes manual entries and categorized bank activity in USD, including converted
            amounts; pending entries and categorized transfers may be included.
          </p>
        )}
      </div>
    </section>
  );
}
