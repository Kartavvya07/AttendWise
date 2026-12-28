import { useEffect, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { attendanceToday } from '@/lib/attendanceDate';
import { budgetWindow, completedMeetings, semesterBudget } from '@/lib/semesterBudget';
import { remainingClasses } from '@/lib/termGuidance';
import { useAttendance, type ServerSemester } from '@/lib/useAttendance';
import { api } from '@/src/lib/api';
import type { CalendarEventItem } from './CalendarPlanner';
import type { SubjectDetailData, ClassSessionItem } from './SubjectDetail';
import { AttendanceCheck } from './AttendanceCheck';
import { Button } from './ui/button';

interface Props {
  term: ServerSemester;
  data: SubjectDetailData;
  sessions: ClassSessionItem[];
  reload: () => Promise<void>;
}

export function SubjectBudget({ term, data, sessions, reload }: Props) {
  const { timetable } = useAttendance();
  const { subject, summary, baseline, classCounts } = data;
  const [today, setToday] = useState(() => attendanceToday());
  useEffect(() => {
    const tick = () => setToday(attendanceToday());
    const timer = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick); };
  }, []);
  const { first, until, ended, invalid, manual } = budgetWindow(term, today, subject);
  const [events, setEvents] = useState<CalendarEventItem[] | null>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const slots = timetable.filter(s => s.subjectId === subject.id);
  const useCalendar = !ended && !invalid && manual == null && slots.length > 0;
  useEffect(() => {
    if (!useCalendar) return;
    let current = true;
    api.get<{events: CalendarEventItem[]}>('/api/calendar/events?semesterId=' + term.id)
      .then(result => { if (current) setEvents(result.events); })
      .catch(() => { if (current) setEvents(null); });
    return () => { current = false; };
  }, [term.id, useCalendar, today]);

  const weight = Math.max(1, subject.unitWeight);
  const conducted = summary.conductedUnits ?? 0;
  const attended = summary.attendedUnits ?? 0;
  const target = summary.targetPercentage;
  const checkpoint = term.nextCheckpoint;
  const date = format(parseISO(until), 'd MMM yyyy');
  const through = checkpoint ? 'through ' + date : 'this semester';
  const completed = classCounts?.total ?? (baseline?.baselineMethod === 'exact_counts'
    ? completedMeetings(baseline, weight, sessions) : Math.ceil(conducted / weight));
  const marks = sessions.filter(s => s.status !== 'scheduled').map(s => ({
    subjectId: subject.id, date: s.sessionDate, periodNumber: s.periodNumber,
  }));
  // A baseline already includes classes on its effective date.
  const start = baseline && baseline.baselineMethod !== 'historical_reconstruction' && baseline.effectiveDate >= first
    ? format(addDays(parseISO(baseline.effectiveDate), 1), 'yyyy-MM-dd') : first;
  const scheduled = useCalendar && events
    ? remainingClasses(start, until, slots, marks, events).get(subject.id) : undefined;
  const remaining = manual != null ? manual - completed : scheduled;
  const budget = remaining != null && remaining >= 0
    ? semesterBudget(attended, conducted, weight, target, remaining) : null;
  const heading = checkpoint ? 'Checkpoint bunk budget' : 'Semester bunk budget';
  const issue = ended ? 'The teaching term has ended.'
    : invalid ? 'Choose your next checkpoint to update the estimate.'
    : baseline?.baselineMethod === 'percentage_only' ? 'Add exact attendance counts to estimate skips.'
    : summary.hasUnresolvedSessions ? 'Resolve unmarked classes before estimating skips.'
    : remaining != null && remaining < 0 ? 'The expected total is below your recorded classes. Update the total.'
    : manual == null && !slots.length ? 'Add a timetable or enter the expected class total.'
    : useCalendar && !events ? events === null ? 'Calendar unavailable. Enter a manual total or try again later.' : 'Checking the calendar…'
    : !remaining && !conducted ? 'No classes are scheduled ' + through + '.'
    : null;

  return (
    <>
    <div className="space-y-2 border-t pt-4 md:flex md:flex-col md:justify-center md:border-t-0 md:border-s md:ps-6 md:pt-0">
      <h3 className="font-semibold">{heading}</h3>
      {issue ? <p role="status">{issue}</p> : budget && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-lg font-semibold leading-snug">
            {budget.reachable
              ? remaining === 0 ? 'No classes remaining'
                : budget.skips ? `About ${budget.skips} ${budget.skips === 1 ? 'skip' : 'skips'} left` : 'No skips left'
              : `${target}% is out of reach by ${date}`}
          </p>
          {!budget.reachable && <p>Even attending every remaining class would leave you below target.</p>}
          {budget.reachable && budget.belowAfterSkip && conducted > 0 && attended * 100 >= conducted * target && (
            <p>Skipping the next class would put you below {target}%{budget.skips > 0 ? ' temporarily' : ''}.</p>
          )}
          <p className="text-sm text-muted-foreground">
            {remaining ? `${remaining} ${remaining === 1 ? 'class' : 'classes'} left through` : 'Through'} {date} · {manual == null ? 'Timetable' : 'Manual estimate'}
            {weight > 1 && ` · ${weight} units per class`}
          </p>
          {budget.reachable && budget.skips > 0 && <p className="text-sm text-muted-foreground">
            {budget.skips > 1 ? 'Keep a couple in reserve.' : 'Keep one in reserve.'}
          </p>}
        </div>
      )}
    </div>
      {!ended && <details className="col-span-full border-t pt-2">
        <summary className="cursor-pointer py-2 font-semibold text-teal-900">Budget settings</summary>
        <div className="space-y-4 pt-2" key={checkpoint ?? 'end'}>
          <AttendanceCheck term={term} compact />
          {!invalid && baseline?.baselineMethod !== 'percentage_only' && (
            <form className="space-y-2 border-t pt-4" onSubmit={async e => {
              e.preventDefault();
              const raw = new FormData(e.currentTarget).get('total');
              const total = raw ? Number(raw) : null;
              setError('');
              setSaving(true);
              try {
                await api.put('/api/subjects/' + subject.id, checkpoint
                  ? { checkpointEstimate: total ? { date: checkpoint, total } : null }
                  : { expectedClasses: total });
                await reload();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Could not save the expected total.');
              } finally { setSaving(false); }
            }}>
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid gap-1">Expected total classes {through}
                  <input key={until + ':' + manual} type="number" name="total" step="1" min={Math.max(1, completed)} max="10000"
                    placeholder="Use timetable" defaultValue={manual ?? ''} />
                </label>
                <Button type="submit" variant="outline" disabled={saving}>Save total</Button>
              </div>
              {error && <p role="alert">{error}</p>}
            </form>
          )}
        </div>
      </details>}
    </>
  );
}
