import { Settings2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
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
import { Select } from '@/components/ui/select';
import { fundingAmount, fundingPreviewRange, type RecurringFunding } from '@/lib/budgetFunding';
import { formatMoney } from '@/lib/utils';
import { errorText } from '@/lib/planning';
import {
  GetBudgetDefaultAmountsFromPeriod,
  GetScheduledIncomeForBudget,
  GetRecurringFundingPlan,
  GetBudgetFundingRoundUp,
  SaveBudgetTemplate,
} from '@/wailsAdapter';

type Props = {
  categories: { id: number; name: string; type: string; defaultAmount: number }[];
  period: { id: number; name: string; status: string; startDate?: string; endDate?: string } | null;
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
  const [roundUp, setRoundUp] = useState(false);
  const [preview, setPreview] = useState('monthly');
  const [funding, setFunding] = useState<RecurringFunding[]>([]);
  const [loadingFunding, setLoadingFunding] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [fundingReady, setFundingReady] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingSettings(true);
    setSettingsReady(false);
    GetBudgetFundingRoundUp()
      .then((round) => {
        if (active) {
          setRoundUp(round);
          setSettingsReady(true);
        }
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoadingSettings(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingFunding(true);
    setFundingReady(false);
    const range = fundingPreviewRange(preview);
    GetRecurringFundingPlan(range.from, range.to)
      .then((plan) => {
        if (active) {
          setFunding(plan || []);
          setFundingReady(true);
        }
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoadingFunding(false);
      });
    return () => {
      active = false;
    };
  }, [open, preview]);

  const changeOpen = (value: boolean) => {
    if (busy) return;
    if (value) {
      setAmounts(Object.fromEntries(categories.map((c) => [c.id, String(c.defaultAmount)])));
      setInitialAmounts(Object.fromEntries(categories.map((c) => [c.id, c.defaultAmount])));
      setNotice('');
      setApplyPeriod(false);
      setScheduledIds([]);
      setError('');
      setPreview('monthly');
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
      await SaveBudgetTemplate(changed, applyPeriod && period ? period.id : 0, roundUp);
      onSaved();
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
            New budgets fund envelopes from recurring bill reserves plus the extra spending set
            here. Existing budgets keep their amounts.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-3 rounded-xl bg-muted/50 p-4">
            <div className="space-y-2">
              <Label htmlFor="funding-preview">Preview budget frequency</Label>
              <Select
                id="funding-preview"
                value={preview}
                onChange={(e) => setPreview(e.target.value)}
              >
                <option value="monthly">Monthly</option>
                <option value="semimonthly">Twice a month</option>
                <option value="biweekly">Every 2 weeks</option>
                <option value="weekly">Weekly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={roundUp}
                onChange={(e) => setRoundUp(e.target.checked)}
              />
              Round each bill’s reserve up to a whole dollar
            </label>
            <p className="text-xs text-muted-foreground">
              Annual bills are spread across budgets. Finite plans and one-time payments use
              payments due in the preview dates. Extra spending stays per budget.
            </p>
            {loadingFunding && (
              <p role="status" className="text-sm">
                Calculating recurring reserves…
              </p>
            )}
          </div>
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
                Copies extra spending from {period.name}, excluding rollover and recurring reserves.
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
          {(['Expense', 'Income'] as const).map((type) => {
            const matching = categories.filter((category) => category.type === type);
            if (!matching.length) return null;
            return (
              <section
                key={type}
                aria-label={type === 'Expense' ? 'Expense defaults' : 'Income defaults'}
                className="space-y-2"
              >
                <h3 className="text-sm font-semibold">
                  {type === 'Expense' ? 'Extra spending per budget' : 'Planned income per budget'}
                </h3>
                <div className="divide-y rounded-lg border">
                  {matching.map((category) => (
                    <div key={category.id} className="space-y-3 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <Label
                          htmlFor={`budget-default-${category.id}`}
                          className="min-w-0 break-words"
                        >
                          {category.name}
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
                      {funding
                        .filter((line) => line.categoryId === category.id)
                        .map((line) => (
                          <div
                            key={line.billId}
                            className="flex justify-between gap-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm"
                          >
                            <div>
                              <p className="font-medium">{line.name}</p>
                              <p className="text-xs text-muted-foreground">
                                ${formatMoney(line.paymentAmount)} · {line.cadence} · recurring
                                reserve
                              </p>
                            </div>
                            <span className="font-semibold tabular-nums">
                              ${formatMoney(fundingAmount(line, roundUp))}
                            </span>
                          </div>
                        ))}
                      {category.type === 'Expense' && (
                        <div className="flex justify-between border-t pt-2 text-sm font-semibold">
                          <span>Total envelope / budget</span>
                          <span className="tabular-nums">
                            $
                            {formatMoney(
                              Number(amounts[category.id] || 0) +
                                funding
                                  .filter((line) => line.categoryId === category.id)
                                  .reduce((sum, line) => sum + fundingAmount(line, roundUp), 0)
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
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
            <Button
              type="submit"
              disabled={
                busy ||
                loadingFunding ||
                loadingSettings ||
                !fundingReady ||
                !settingsReady ||
                !categories.length
              }
            >
              Save defaults
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
