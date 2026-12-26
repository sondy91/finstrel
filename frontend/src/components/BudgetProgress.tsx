import { cn } from '@/lib/utils';

export default function BudgetProgress({
  planned,
  actual,
  income = false,
  label,
}: {
  planned: number;
  actual: number;
  income?: boolean;
  label: string;
}) {
  const over = !income && actual > planned;
  const percent =
    planned > 0 ? Math.max(0, Math.min(100, (actual / planned) * 100)) : actual > 0 ? 100 : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(planned, actual, 0.01)}
      aria-valuenow={Math.max(0, actual)}
      aria-valuetext={`${actual.toFixed(2)} ${income ? 'received' : 'spent'} of ${planned.toFixed(2)} planned${over ? ', over budget' : ''}`}
      className="relative h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn('h-full rounded-full', over ? 'bg-rose-500' : 'bg-emerald-500')}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
