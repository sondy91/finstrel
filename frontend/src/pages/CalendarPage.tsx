import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import ExpenseCategorySelect from '@/components/ExpenseCategorySelect';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AddCategoryWithDefault,
  DeleteBill,
  DeleteIncomeSchedule,
  GetBills,
  GetCategories,
  GetIncomeSchedules,
  GetPlanningCalendar,
  SaveBillSchedule,
  SaveIncomeSchedule,
  SetOccurrenceSettled,
} from '@/wailsAdapter';
import {
  CalendarEvent,
  dateKey,
  dayLabel,
  errorText,
  frequencies,
  frequencyLabel,
  IncomeSchedule,
  Rule,
  ScheduledBill,
  todayKey,
} from '@/lib/planning';
import { formatMoney } from '@/lib/utils';

type Entry = IncomeSchedule | ScheduledBill;
type Draft = { kind: 'income' | 'bill'; entry: Entry };
const colors = {
  teal: {
    name: 'Teal',
    dot: 'bg-teal-600 dark:bg-teal-400',
    chip: 'bg-teal-500/15 text-teal-800 dark:text-teal-300',
  },
  amber: {
    name: 'Amber',
    dot: 'bg-amber-600 dark:bg-amber-400',
    chip: 'bg-amber-500/15 text-amber-900 dark:text-amber-200',
  },
  blue: {
    name: 'Blue',
    dot: 'bg-blue-600 dark:bg-blue-400',
    chip: 'bg-blue-500/15 text-blue-800 dark:text-blue-300',
  },
  violet: {
    name: 'Violet',
    dot: 'bg-violet-600 dark:bg-violet-400',
    chip: 'bg-violet-500/15 text-violet-800 dark:text-violet-300',
  },
  rose: {
    name: 'Rose',
    dot: 'bg-rose-600 dark:bg-rose-400',
    chip: 'bg-rose-500/15 text-rose-800 dark:text-rose-300',
  },
};

function scheduleColor(kind: string, color?: string) {
  if (color && Object.prototype.hasOwnProperty.call(colors, color)) {
    return colors[color as keyof typeof colors];
  }
  if (kind === 'income') return colors.teal;
  if (kind === 'bill') return colors.amber;
  return { dot: 'bg-muted-foreground', chip: 'bg-muted text-muted-foreground' };
}

function ScheduleDot({ kind, color }: { kind: string; color?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2 shrink-0 rounded-full ${scheduleColor(kind, color).dot}`}
    />
  );
}

const blank = (): IncomeSchedule => ({
  id: 0,
  name: '',
  amount: 0,
  active: true,
  schedule: {
    cadence: 'biweekly',
    anchorDate: todayKey(),
    secondDay: 16,
    endDate: '',
  },
});

export default function RecurringPage() {
  const [view, setView] = useState<'upcoming' | 'calendar' | 'schedules'>('upcoming');
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const [selected, setSelected] = useState(todayKey());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [incomes, setIncomes] = useState<IncomeSchedule[]>([]);
  const [bills, setBills] = useState<ScheduledBill[]>([]);
  const [categories, setCategories] = useState<{ id: number; name: string; type: string }[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<Draft | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const from = dateKey(month),
    to = dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  const load = async () => {
    if (!mounted.current) return;
    setEvents([]);
    const version = ++request.current;
    setLoading(true);
    setError('');
    try {
      const [e, i, b, c] = await Promise.all([
        GetPlanningCalendar(from, to),
        GetIncomeSchedules(),
        GetBills(),
        GetCategories(),
      ]);
      if (version === request.current) {
        setEvents(e || []);
        setIncomes(i || []);
        setBills(b || []);
        setCategories(c || []);
      }
    } catch (e) {
      if (version === request.current) setError(errorText(e));
    } finally {
      if (version === request.current) setLoading(false);
    }
  };
  useEffect(() => {
    void load();
    return () => {
      request.current++;
    };
  }, [from, to]);
  const save = async (kind: Draft['kind'], entry: Entry) =>
    kind === 'income' ? SaveIncomeSchedule(entry) : SaveBillSchedule(entry);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setFormError('');
    try {
      await save(draft.kind, draft.entry);
      if (!mounted.current) return;
      setDraft(null);
      await load();
    } catch (e) {
      setFormError(errorText(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const toggle = async (kind: Draft['kind'], entry: Entry) => {
    setBusy(true);
    try {
      await save(kind, { ...entry, active: !entry.active });
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    setRemoveError('');
    try {
      await (removing.kind === 'income' ? DeleteIncomeSchedule : DeleteBill)(removing.entry.id);
      setRemoving(null);
      await load();
    } catch (e) {
      setRemoveError(errorText(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const open = (kind: Draft['kind'], entry?: Entry) => {
    setFormError('');
    setDraft({
      kind,
      entry: entry
        ? { ...entry, schedule: { ...entry.schedule } }
        : kind === 'bill'
          ? { ...blank(), categoryId: 0, dueDay: 1, accountId: null }
          : blank(),
    });
  };
  const patch = (value: Partial<Entry>) =>
    setDraft((d) => (d ? { ...d, entry: { ...d.entry, ...value } } : d));
  const patchRule = (value: Partial<Rule>) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            entry: { ...d.entry, schedule: { ...d.entry.schedule, ...value } },
          }
        : d
    );
  const move = (delta: number) => {
    const d = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(d);
    setSelected(dateKey(d));
  };
  const cells = Array.from({ length: month.getDay() + Number(to.slice(-2)) }, (_, n) =>
    n < month.getDay()
      ? null
      : dateKey(new Date(month.getFullYear(), month.getMonth(), n - month.getDay() + 1))
  );
  const selectedEvents = events.filter((e) => e.date === selected);
  const occurrences = events.filter((event) => event.kind === 'income' || event.kind === 'bill');
  const schedules: Draft[] = [
    ...incomes.map((entry) => ({ kind: 'income' as const, entry })),
    ...bills.map((entry) => ({ kind: 'bill' as const, entry })),
  ];
  const scheduleByEvent = new Map(schedules.map((item) => [`${item.kind}-${item.entry.id}`, item]));
  const scheduleFor = (event: CalendarEvent) =>
    scheduleByEvent.get(`${event.kind}-${event.sourceId}`);
  const status = (entry: Entry) =>
    (entry.schedule.cadence === 'once' ? entry.schedule.anchorDate : entry.schedule.endDate) &&
    (entry.schedule.cadence === 'once' ? entry.schedule.anchorDate : entry.schedule.endDate) <
      todayKey()
      ? 'Finished'
      : entry.active
        ? 'Active'
        : 'Paused';
  const paused = schedules.filter(({ entry }) => status(entry) === 'Paused');
  const markOccurrence = async (event: CalendarEvent) => {
    setBusy(true);
    setError('');
    try {
      await SetOccurrenceSettled(event.kind, event.sourceId, event.date, !event.settled);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const occurrenceAction = (event: CalendarEvent) => (
    <Button
      variant="outline"
      size="sm"
      disabled={busy || loading}
      onClick={() => void markOccurrence(event)}
      aria-label={`${event.settled ? 'Undo' : event.kind === 'income' ? 'Mark received' : 'Mark paid'} ${event.name} on ${dayLabel(event.date)}`}
    >
      {event.settled ? 'Undo' : event.kind === 'income' ? 'Mark received' : 'Mark paid'}
    </Button>
  );
  const actions = ({ kind, entry }: Draft, date?: string) => {
    const name = date ? `${entry.name} on ${dayLabel(date)}` : entry.name;
    const toggleLabel = `${entry.active ? 'Pause' : 'Resume'} ${name}`;
    return (
      <div className="flex justify-end gap-1">
        <Button
          size="icon"
          variant="ghost"
          disabled={busy || loading}
          aria-label={`Edit ${name}`}
          title="Edit schedule"
          onClick={() => open(kind, entry)}
        >
          <Pencil />
        </Button>
        {status(entry) !== 'Finished' && (
          <Button
            size="icon"
            variant="ghost"
            disabled={busy || loading}
            aria-label={toggleLabel}
            title={entry.active ? 'Pause schedule' : 'Resume schedule'}
            onClick={() => void toggle(kind, entry)}
          >
            {entry.active ? <Pause /> : <Play />}
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          disabled={busy || loading}
          aria-label={`Remove ${name}`}
          title="Remove schedule"
          onClick={() => {
            setRemoveError('');
            setRemoving({ kind, entry });
          }}
        >
          <Trash2 />
        </Button>
      </div>
    );
  };
  return (
    <div className="mx-auto max-w-7xl space-y-7 px-6 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Recurring</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Manage expected paychecks, bills, and payment plans in one place.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => open('income')}>
            <Plus className="mr-2 h-4 w-4" />
            Income schedule
          </Button>
          <Button onClick={() => open('bill')}>
            <Plus className="mr-2 h-4 w-4" />
            Bill or payment plan
          </Button>
        </div>
      </header>
      <div role="group" aria-label="Schedule view" className="flex flex-wrap gap-1 border-b pb-2">
        {(
          [
            ['upcoming', 'Upcoming'],
            ['calendar', 'Calendar'],
            ['schedules', 'All schedules'],
          ] as const
        ).map(([mode, label]) => (
          <Button
            key={mode}
            size="sm"
            variant={view === mode ? 'secondary' : 'ghost'}
            aria-pressed={view === mode}
            onClick={() => setView(mode)}
          >
            {label}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}{' '}
          <Button variant="outline" onClick={() => void load()}>
            Retry
          </Button>
        </p>
      )}
      {view !== 'schedules' && (
        <section
          aria-label="Monthly schedule"
          className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous month"
                disabled={busy}
                onClick={() => move(-1)}
              >
                <ChevronLeft />
              </Button>
              <h2 className="min-w-44 text-xl font-semibold">
                {month.toLocaleDateString(undefined, {
                  month: 'long',
                  year: 'numeric',
                })}
              </h2>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next month"
                disabled={busy}
                onClick={() => move(1)}
              >
                <ChevronRight />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  const today = new Date();
                  setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                  setSelected(todayKey());
                }}
              >
                Today
              </Button>
            </div>
            <p className="text-sm text-muted-foreground" role="status">
              {loading
                ? 'Loading…'
                : error
                  ? 'Schedule totals unavailable'
                  : `Expected income $${formatMoney(events.filter((e) => e.kind === 'income' && !e.settled).reduce((a, e) => a + e.amount, 0))} · Bills due $${formatMoney(Math.abs(events.filter((e) => e.kind === 'bill' && !e.settled).reduce((a, e) => a + e.amount, 0)))}`}
            </p>
          </div>
          {view === 'upcoming' ? (
            !loading &&
            !error && (
              <>
                {occurrences.length > 0 ? (
                  <ul className="divide-y border-t">
                    {occurrences.map((event) => {
                      const item = scheduleFor(event);
                      return (
                        <li
                          key={`${event.date}-${event.kind}-${event.sourceId}`}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto_auto] sm:gap-4"
                        >
                          <time dateTime={event.date} className="text-sm text-muted-foreground">
                            {dayLabel(event.date)}
                          </time>
                          <div className="col-start-1 row-start-2 min-w-0 sm:col-start-2 sm:row-start-1">
                            <p className="flex items-center gap-2 break-words font-semibold">
                              <ScheduleDot kind={event.kind} color={item?.entry.schedule.color} />
                              {event.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {event.kind === 'income' ? 'Income' : 'Bill or payment plan'}
                              {event.settled ? ' · Settled' : ''}
                            </p>
                          </div>
                          <strong
                            className={`col-start-2 row-start-2 text-right tabular-nums sm:col-start-3 sm:row-start-1 ${event.kind === 'income' ? 'text-emerald-700 dark:text-emerald-300' : ''}`}
                          >
                            {event.kind === 'income' ? '+' : '−'}$
                            {formatMoney(Math.abs(event.amount))}
                          </strong>
                          {item && (
                            <div className="col-start-2 row-start-1 justify-self-end sm:col-start-4">
                              {occurrenceAction(event)}
                              {actions(item, event.date)}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="space-y-2 border-t py-5 text-sm">
                    <p className="text-muted-foreground">
                      No paychecks or bills scheduled this month.
                    </p>
                    <Button variant="outline" size="sm" onClick={() => setView('schedules')}>
                      See all schedules
                    </Button>
                  </div>
                )}
                {paused.length > 0 && (
                  <section aria-label="Paused schedules" className="rounded-lg border p-4">
                    <h3 className="mb-2 text-sm font-semibold">Paused schedules</h3>
                    <ul className="divide-y">
                      {paused.map((item) => (
                        <li
                          key={`${item.kind}-${item.entry.id}`}
                          className="flex items-center justify-between gap-2 py-1"
                        >
                          <span className="flex items-center gap-2">
                            <ScheduleDot kind={item.kind} color={item.entry.schedule.color} />
                            {item.entry.name}
                          </span>
                          {actions(item)}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )
          ) : (
            <>
              <div className="overflow-x-auto">
                <div className="min-w-[650px]" aria-label="Monthly planning calendar">
                  <div className="grid grid-cols-7 text-center text-sm text-muted-foreground">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                      <div key={d} className="py-2">
                        {d}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
                    {cells.map((day, n) =>
                      day ? (
                        <button
                          key={day}
                          aria-label={dayLabel(day)}
                          aria-pressed={day === selected}
                          onClick={() => setSelected(day)}
                          className={`flex min-h-28 flex-col items-stretch justify-start space-y-1 bg-background p-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${day === selected ? 'ring-2 ring-inset ring-primary' : ''}`}
                        >
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm ${day === todayKey() ? 'bg-primary text-primary-foreground' : 'font-medium'}`}
                          >
                            {Number(day.slice(-2))}
                          </span>
                          {events
                            .filter((e) => e.date === day)
                            .slice(0, 3)
                            .map((e, i) => (
                              <span
                                key={`${e.kind}-${e.sourceId}-${i}`}
                                className={`block truncate rounded px-1 py-0.5 text-xs ${scheduleColor(e.kind, scheduleFor(e)?.entry.schedule.color).chip}`}
                              >
                                {e.kind === 'income' ? '+' : e.kind === 'bill' ? '−' : ''}
                                {e.amount ? `$${formatMoney(Math.abs(e.amount))} ` : ''}
                                {e.kind === 'budget start'
                                  ? 'Starts: '
                                  : e.kind === 'budget end'
                                    ? 'Ends: '
                                    : ''}
                                {e.name}
                              </span>
                            ))}
                          {events.filter((e) => e.date === day).length > 3 && (
                            <span className="block text-xs text-muted-foreground">
                              More in day details
                            </span>
                          )}
                        </button>
                      ) : (
                        <div key={`blank-${n}`} className="bg-muted" />
                      )
                    )}
                  </div>
                </div>
              </div>
              <section className="rounded-lg border p-4" aria-label="Selected day">
                <h2 className="mb-3 text-lg font-semibold">{dayLabel(selected)}</h2>
                {!loading && !selectedEvents.length ? (
                  <p className="text-sm text-muted-foreground">Nothing scheduled for this day.</p>
                ) : (
                  <ul className="divide-y">
                    {selectedEvents.map((e, i) => {
                      const item = scheduleFor(e);
                      return (
                        <li key={i} className="flex justify-between gap-3 py-2">
                          <span>
                            <ScheduleDot kind={e.kind} color={item?.entry.schedule.color} />
                            <span className="mx-2 text-xs text-muted-foreground">{e.kind}</span>
                            {e.name}
                            {e.settled ? ' · Settled' : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            <strong>
                              {e.amount !== 0
                                ? `${e.amount > 0 ? '+' : '−'}$${formatMoney(Math.abs(e.amount))}`
                                : ''}
                            </strong>
                            {item && occurrenceAction(e)}
                            {item && actions(item)}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
          <p className="text-xs text-muted-foreground">
            Record the transaction first. Marking paid or received updates the forecast only—not
            transactions or account balances.
          </p>
        </section>
      )}
      {view === 'schedules' && (
        <section className="rounded-xl border bg-card p-4 sm:p-5" aria-label="All schedules">
          <h2 className="mb-3 text-xl font-semibold">All schedules</h2>
          {!incomes.length && !bills.length && !loading && (
            <p>Add one income schedule for each earner, then add your bills and payment plans.</p>
          )}
          <div className="divide-y">
            {schedules.map(({ kind, entry }) => (
              <div
                key={`${kind}-${entry.id}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="flex items-center gap-2 font-medium">
                    <ScheduleDot kind={kind} color={entry.schedule.color} />
                    {entry.name}{' '}
                    <span className="text-muted-foreground">${formatMoney(entry.amount)}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {kind === 'income' ? 'Income' : 'Bill'} · {frequencyLabel(entry.schedule)}
                    {entry.schedule.cadence === 'semimonthly'
                      ? ` (${Number(entry.schedule.anchorDate.slice(-2))} & ${entry.schedule.secondDay})`
                      : ''}
                    {entry.schedule.endDate ? ` · Ends ${dayLabel(entry.schedule.endDate)}` : ''}
                    {` · ${status(entry)}`}
                  </p>
                </div>
                {actions({ kind, entry })}
              </div>
            ))}
          </div>
        </section>
      )}
      <AlertDialog
        open={!!removing}
        onOpenChange={(value) => {
          if (!value && !busy) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.entry.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the schedule and its projected occurrences. Recorded transactions stay in
              your ledger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {removeError && (
            <p role="alert" className="text-destructive">
              {removeError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
              Remove schedule
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={!!draft}
        onOpenChange={(v) => {
          if (!v && !busy) setDraft(null);
        }}
      >
        <DialogContent
          className="max-h-[90vh] overflow-y-auto"
          onEscapeKeyDown={(event) => {
            const target = event.target;
            if (
              target instanceof HTMLElement &&
              target.id === 'schedule-category' &&
              target.getAttribute('aria-expanded') === 'true'
            )
              event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {draft?.entry.id ? 'Edit' : 'Add'}{' '}
              {draft?.kind === 'income' ? 'income schedule' : 'bill or payment plan'}
            </DialogTitle>
            <DialogDescription>
              Schedules expected income or bills; it does not post transactions.
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <form onSubmit={submit} className="space-y-4">
              {formError && (
                <p role="alert" className="text-sm text-destructive">
                  {formError}
                </p>
              )}
              <div>
                <Label htmlFor="schedule-name">Name</Label>
                <Input
                  id="schedule-name"
                  required
                  value={draft.entry.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  placeholder={
                    draft.kind === 'income' ? 'Wife’s weekly paycheck' : 'Affirm payment plan'
                  }
                />
              </div>
              <div>
                <Label htmlFor="schedule-amount">
                  {draft.kind === 'income' ? 'Take-home amount per paycheck' : 'Amount per payment'}
                </Label>
                <Input
                  id="schedule-amount"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={draft.entry.amount}
                  onChange={(e) => patch({ amount: Number(e.target.value) })}
                />
                <p className="text-xs text-muted-foreground">
                  Use $0 as a placeholder until you know the amount.
                </p>
              </div>
              <div>
                <Label htmlFor="schedule-frequency">Frequency</Label>
                <Select
                  id="schedule-frequency"
                  value={draft.entry.schedule.cadence}
                  onChange={(e) => patchRule({ cadence: e.target.value })}
                >
                  {frequencies.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Every 2 weeks is a fixed 14-day cycle. Twice a month uses two dates with varying
                  gaps.
                </p>
              </div>
              <div>
                <Label htmlFor="schedule-color">Calendar color</Label>
                <div className="mt-1 flex items-center gap-3">
                  <ScheduleDot kind={draft.kind} color={draft.entry.schedule.color} />
                  <Select
                    id="schedule-color"
                    value={draft.entry.schedule.color ?? ''}
                    onChange={(e) => patchRule({ color: e.target.value })}
                  >
                    <option value="">Default ({draft.kind === 'income' ? 'Teal' : 'Amber'})</option>
                    {Object.entries(colors).map(([value, color]) => (
                      <option key={value} value={value}>
                        {color.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div>
                <Label htmlFor="schedule-start">First occurrence date</Label>
                <Input
                  id="schedule-start"
                  type="date"
                  required
                  value={draft.entry.schedule.anchorDate}
                  onChange={(e) => patchRule({ anchorDate: e.target.value })}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Use a known {draft.kind === 'income' ? 'payday' : 'payment due date'}. Monthly
                  dates keep their original day, clamped to month end when needed.
                </p>
              </div>
              {draft.entry.schedule.cadence === 'semimonthly' && (
                <div>
                  <Label htmlFor="schedule-second">
                    Second day of month (31 means month end in short months)
                  </Label>
                  <Input
                    id="schedule-second"
                    type="number"
                    min="2"
                    max="31"
                    required
                    value={draft.entry.schedule.secondDay}
                    onChange={(e) => patchRule({ secondDay: Number(e.target.value) })}
                  />
                </div>
              )}
              <div>
                <Label htmlFor="schedule-end">Last occurrence date (optional)</Label>
                <p className="text-xs text-muted-foreground">
                  {draft.entry.schedule.endDate
                    ? 'The schedule ends on this date.'
                    : 'No end date selected. Set one for a finite plan.'}
                </p>
                <Input
                  id="schedule-end"
                  type="date"
                  min={draft.entry.schedule.anchorDate}
                  value={draft.entry.schedule.endDate}
                  onChange={(e) => patchRule({ endDate: e.target.value })}
                />
              </div>
              {draft.kind === 'bill' && (
                <div>
                  <Label htmlFor="schedule-category">Expense category</Label>
                  <ExpenseCategorySelect
                    id="schedule-category"
                    categories={categories}
                    value={(draft.entry as ScheduledBill).categoryId || 0}
                    disabled={busy}
                    onChange={(categoryId) => patch({ categoryId })}
                    onCreate={async (name) => {
                      setBusy(true);
                      try {
                        const category = await AddCategoryWithDefault(name, 'Expense', null, 0);
                        setCategories((current) => [...current, category]);
                        return category;
                      } finally {
                        if (mounted.current) setBusy(false);
                      }
                    }}
                  />
                </div>
              )}
              {draft.kind === 'income' && (
                <div>
                  <Label htmlFor="income-category">Income category (optional)</Label>
                  <Select
                    id="income-category"
                    value={draft.entry.categoryId || ''}
                    onChange={(e) =>
                      patch({ categoryId: e.target.value ? Number(e.target.value) : null })
                    }
                  >
                    <option value="">No category linked</option>
                    {categories
                      .filter((category) => category.type === 'Income')
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </Select>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Create or organize categories on the Categories page.
                  </p>
                </div>
              )}
              <Button className="w-full" disabled={busy} type="submit">
                {busy ? 'Saving…' : 'Save schedule'}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
