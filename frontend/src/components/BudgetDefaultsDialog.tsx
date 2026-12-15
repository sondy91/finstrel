import { Settings2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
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
import { errorText } from '@/lib/planning';
import {
  GetBudgetDefaultAmountsFromPeriod,
  GetScheduledIncomeForBudget,
  SaveBudgetDefaults,
  SaveBudgetDefaultsAndPeriod,
} from '@/wailsAdapter';

type Props = {
  categories: { id: number; name: string; type: string; defaultAmount: number }[];
  period: { id: number; name: string; status: string } | null;
  disabled: boolean;
  onSaved: () => void;
};

export default function BudgetDefaultsDialog({ categories, period, disabled, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [initialAmounts, setInitialAmounts] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [applyPeriod, setApplyPeriod] = useState(false);
  const [scheduledIds, setScheduledIds] = useState<number[]>([]);

  const changeOpen = (value: boolean) => {
    if (busy) return;
    if (value) {
      setAmounts(Object.fromEntries(categories.map((c) => [c.id, String(c.defaultAmount)])));
      setInitialAmounts(Object.fromEntries(categories.map((c) => [c.id, c.defaultAmount])));
      setNotice('');
      setApplyPeriod(false);
      setScheduledIds([]);
      setError('');
    }
    setOpen(value);
  };

  const loadPeriod = async () => {
    if (!period) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const plan = await GetBudgetDefaultAmountsFromPeriod(period.id);
      setAmounts((current) => {
        const next = { ...current };
        for (const [id, value] of Object.entries(plan)) {
          if (Object.prototype.hasOwnProperty.call(current, id)) next[Number(id)] = String(value);
        }
        return next;
      });
      setNotice(
        Object.keys(plan).length
          ? `Loaded the plan from ${period.name}. Review the amounts before saving.`
          : 'This period has no category allocations to copy.'
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const loadScheduledIncome = async () => {
    if (!period) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const scheduled = await GetScheduledIncomeForBudget(period.id);
      setScheduledIds(Object.keys(scheduled).map(Number));
      setAmounts((current) => {
        const next = { ...current };
        for (const [id, value] of Object.entries(scheduled)) {
          if (Object.prototype.hasOwnProperty.call(current, id)) next[Number(id)] = String(value);
        }
        return next;
      });
      setNotice(
        Object.keys(scheduled).length
          ? `Loaded scheduled income for ${period.name}. Review before saving.`
          : 'No active income schedules are linked to categories.'
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const changed: Record<number, number> = {};
      for (const [id, value] of Object.entries(amounts)) {
        const amount = Number(value);
        const categoryId = Number(id);
        if (
          amount !== initialAmounts[categoryId] ||
          (applyPeriod && scheduledIds.includes(categoryId))
        )
          changed[categoryId] = amount;
      }
      if (Object.keys(changed).length) {
        if (applyPeriod && period) await SaveBudgetDefaultsAndPeriod(changed, period.id);
        else await SaveBudgetDefaults(changed);
        onSaved();
      }
      setOpen(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={disabled}>
          <Settings2 className="mr-2 size-4" /> Budget defaults
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Budget defaults</DialogTitle>
          <DialogDescription>
            New budget periods start with these amounts. Saving here leaves existing periods as they
            are.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {period && categories.length > 0 && (
            <div className="space-y-2">
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={busy}
                onClick={() => void loadPeriod()}
              >
                Use selected period’s plan
              </Button>
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={busy}
                onClick={() => void loadScheduledIncome()}
              >
                Use scheduled income
              </Button>
              <p className="text-xs text-muted-foreground">
                Calculates linked active paychecks in {period.name}. Existing budgets keep their
                current amounts.
              </p>
              <p className="text-xs text-muted-foreground">
                Copies amounts from {period.name} before rollover. Categories without an allocation
                keep their draft amount.
              </p>
              {notice && (
                <p role="status" className="text-sm">
                  {notice}
                </p>
              )}
            </div>
          )}
          {!categories.length && (
            <p className="text-sm">Add a category to set its default amount.</p>
          )}
          <div className="divide-y rounded-lg border">
            {categories.map((category) => (
              <div key={category.id} className="flex items-center justify-between gap-3 p-3">
                <Label htmlFor={`budget-default-${category.id}`} className="min-w-0 break-words">
                  {category.name}
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    {category.type}
                  </span>
                </Label>
                <Input
                  className="w-28 shrink-0 text-right tabular-nums"
                  id={`budget-default-${category.id}`}
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  disabled={busy}
                  value={amounts[category.id] ?? ''}
                  onChange={(event) =>
                    setAmounts({ ...amounts, [category.id]: event.target.value })
                  }
                />
              </div>
            ))}
          </div>
          {period?.status === 'Open' && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={applyPeriod}
                onChange={(e) => setApplyPeriod(e.target.checked)}
              />
              Also replace changed income amounts in {period.name}. Save expense changes separately.
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              type="button"
              disabled={busy}
              onClick={() => changeOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !categories.length}>
              Save defaults
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
