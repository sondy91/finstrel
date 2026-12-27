import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dateKey, dayLabel, type CalendarEvent } from '@/lib/planning';
import { formatMoney } from '@/lib/utils';
import { GetPlanningCalendar } from '@/wailsAdapter';

export default function ScheduledActivityPreview({
  from,
  to,
  title,
  onRecurring,
}: {
  from: string;
  to: string;
  title: string;
  onRecurring: () => void;
}) {
  const [events, setEvents] = useState<CalendarEvent[] | 'error' | null>(null);
  const limit = new Date(`${from}T12:00:00`);
  limit.setDate(limit.getDate() + 365);
  const end = to > dateKey(limit) ? dateKey(limit) : to;
  const truncated = end !== to;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const entries: CalendarEvent[] = (await GetPlanningCalendar(from, end)) || [];
        if (active)
          setEvents(
            entries
              .filter(
                ({ kind, date, settled }) =>
                  !settled && (kind === 'income' || kind === 'bill') && date >= from && date <= end
              )
              .sort((a, b) => a.date.localeCompare(b.date))
          );
      } catch {
        if (active) setEvents('error');
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [from, end]);

  return (
    <section aria-label={title} className="rounded-xl border bg-card px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold">
          <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
          {title}
        </h2>
        <Button variant="ghost" size="sm" onClick={onRecurring}>
          Manage schedules
        </Button>
      </div>
      {events === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading scheduled activity…
        </p>
      ) : events === 'error' ? (
        <p className="text-sm text-muted-foreground">Scheduled activity is unavailable.</p>
      ) : events.length > 0 ? (
        <ul className="divide-y border-t">
          {events.slice(0, 3).map(({ date, kind, sourceId, name, amount }) => (
            <li
              key={`${date}-${kind}-${sourceId}`}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm"
            >
              <time dateTime={date} className="min-w-24 text-xs text-muted-foreground">
                {dayLabel(date)}
              </time>
              <span className="min-w-0 flex-1 break-words">{name}</span>
              <strong className="tabular-nums">
                {kind === 'income' ? '+' : '−'}${formatMoney(Math.abs(amount))}
              </strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No paychecks or bills scheduled in this range.
        </p>
      )}
      {Array.isArray(events) && (events.length > 3 || truncated) && (
        <p className="mt-1 text-xs text-muted-foreground">
          {events.length > 3 ? `Showing 3 of ${events.length} scheduled items. ` : ''}
          {truncated ? `Preview through ${dayLabel(end)}.` : ''}
        </p>
      )}
    </section>
  );
}
