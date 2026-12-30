import { useState } from 'react';
import type React from 'react';
import { Clock3, Coffee, Plus } from 'lucide-react';
import { useAttendance, type ServerTimetableEntry as Entry } from '@/lib/useAttendance';
import { availableLengths, defaultTimes, placeClasses, type Slot } from '@/lib/periodTimes';
import { formatTime12Hour } from '@/lib/utils';
import { Button } from './ui/button';
import { Popover, PopoverTrigger, PopoverContent, PopoverTitle } from './ui/popover';
import { PeriodEditor } from './PeriodEditor';
import { TimetableModal } from './TimetableModal';
import { NewSubjectModal } from './NewSubjectModal';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function timeRange(start: string, end: string) {
  const from = formatTime12Hour(start);
  const to = formatTime12Hour(end);
  return (from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from) + '–' + to;
}

function QuickAdd({ day, times, index, number, entries }: {
  day: number; times: Slot[]; index: number; number: number; entries: Entry[];
}) {
  const { activeSemesterId, serverSubjects, createTimetableEntry, refreshData } = useAttendance();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [subjectId, setSubjectId] = useState('');
  const [room, setRoom] = useState('');
  const [length, setLength] = useState(1);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const subjects = serverSubjects.filter(s => !s.isArchived && s.semesterId === activeSemesterId);
  const subject = subjects.find(s => s.id === subjectId);
  const lengths = availableLengths(times, index, entries);
  const startTime = times[index].start;
  const endTime = times[index + length - 1]?.end;

  async function save() {
    if (!subject || !activeSemesterId || !lengths.includes(length)) return;
    setSaving(true);
    const result = await createTimetableEntry({
      semesterId: activeSemesterId, subjectId, dayOfWeek: day, startTime, endTime,
      periodNumber: number, sessionType: subject.type as Entry['sessionType'], room: room.trim(),
    });
    setSaving(false);
    if (result.success) setOpen(false);
    else setError(result.error || 'Could not add class.');
  }

  const field = 'mt-1 block h-11 w-full rounded-lg border border-input bg-card px-2 text-base sm:text-sm';
  return <>
    <Popover open={open} onOpenChange={next => {
      if (saving) return;
      if (next) { setError(''); setSubjectId(''); setLength(1); setRoom(''); }
      setOpen(next);
    }}>
      <PopoverTrigger disabled={!activeSemesterId} aria-label={`Add class on ${days[day]} at ${formatTime12Hour(startTime)}`}
        className="grid h-full min-h-16 w-full place-items-center bg-card text-muted-foreground/65 transition-colors hover:bg-primary/15 hover:text-foreground focus-visible:-outline-offset-2 data-popup-open:bg-secondary data-popup-open:text-foreground">
        <Plus className="size-5" />
      </PopoverTrigger>
      <PopoverContent sideOffset={6} className="max-h-[min(90dvh,var(--available-height))] w-[min(19rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border bg-card p-4 shadow-lg">
        <PopoverTitle className="font-semibold">{days[day]} · {timeRange(startTime, endTime)}</PopoverTitle>
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void save(); }}>
          <label className="block">Subject
            <select required className={field} value={subjectId} onChange={e => {
              if (e.target.value === 'new') { setOpen(false); setAdding(true); }
              else setSubjectId(e.target.value);
            }}>
              <option disabled value="">Select subject</option>
              <option value="new">+ New subject</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="block">Room <span className="text-muted-foreground">(optional)</span>
            <input className={field} value={room} maxLength={50} placeholder={subject?.room} onChange={e => setRoom(e.target.value)} />
          </label>
          <fieldset><legend>Length</legend>
            <div className="mt-1 grid grid-cols-3 rounded-lg bg-muted p-1">
              {[1,2,3].map(n => <button type="button" key={n} aria-label={n === 1 ? '1 period' : n + ' periods'}
                className="filter disabled:opacity-35" disabled={!lengths.includes(n)} aria-pressed={length === n}
                onClick={() => setLength(n)}>{n}</button>)}
            </div>
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <Button className="w-full" type="submit" disabled={saving || !subject || !lengths.includes(length)}>Add class</Button>
        </form>
      </PopoverContent>
    </Popover>
    {adding && activeSemesterId && <NewSubjectModal isOpen semesterId={activeSemesterId}
      onSubjectCreated={id => { setSubjectId(id); void refreshData(activeSemesterId); }}
      onClose={() => { setAdding(false); setOpen(true); }} />}
  </>;
}

export function Timetable() {
  const { timetable, activeSemesterId, semesters, serverSubjects } = useAttendance();
  const times = semesters.find(s => s.id === activeSemesterId)?.periodTimes ?? defaultTimes;
  const [editing, setEditing] = useState<Entry | null>(null);
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const week = [1,2,3,4,5,6];
  if (timetable.some(t => (t.dayOfWeek ?? t.day) === 0)) week.push(0);
  const [selected, setSelected] = useState(new Date().getDay());
  const active = week.includes(selected) ? selected : 1;
  const rows = week.map(day => {
    const entries = timetable.filter(t => (t.dayOfWeek ?? t.day) === day);
    return { day, entries, ...placeClasses(times, entries) };
  });
  const showExtra = rows.some(c => c.outside.length);
  const extraToday = rows.some(c => c.day === active && c.outside.length);
  let count = 0;
  const numbers = times.map(t => t.kind === 'period' ? ++count : null);
  const occupiedBreaks = times.map((slot, i) => slot.kind === 'break' &&
    rows.some(c => c.groups.some(g => g.first <= i && g.last >= i)));

  function classButton(entry: Entry) {
    const name = entry.subjectName || serverSubjects.find(s => s.id === entry.subjectId)?.name || entry.subjectId;
    return <button key={entry.id} onClick={() => setEditing(entry)}
      className="flex w-full flex-1 flex-col items-start justify-center bg-secondary px-2.5 py-2 text-left text-secondary-foreground transition-colors hover:bg-secondary/65 focus-visible:-outline-offset-2 lg:max-xl:px-1.5 lg:max-xl:text-xs">
      <span className="sr-only">{days[entry.dayOfWeek ?? entry.day]} </span>
      <strong className="wrap-anywhere leading-tight">{name}</strong>
      <span className="mt-1 text-xs tabular-nums text-balance">{timeRange(entry.startTime, entry.endTime)}</span>
      {entry.room && <span className="text-xs wrap-anywhere">{entry.room}</span>}
    </button>;
  }

  return <div key={activeSemesterId} className="space-y-4">
    <div className="page-header">
      <h2 className="page-heading">Timetable</h2>
      <Button variant="outline" disabled={!activeSemesterId} onClick={() => setEditingSlot(0)}>
        <Clock3 />Period times
      </Button>
    </div>
    <div role="group" aria-label="Day" className="subnav grid grid-flow-col auto-cols-fr rounded-xl bg-muted p-1 lg:hidden">
      {week.map(day => <button key={day} aria-pressed={active === day} onClick={() => setSelected(day)}>{days[day].slice(0,3)}</button>)}
    </div>
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-px overflow-x-auto rounded-xl border bg-border lg:grid-cols-(--tracks)"
      style={{ '--tracks': ['6.75rem', ...times.map(t => t.kind === 'break' ? '5.75rem' : 'minmax(5.75rem,1fr)'),
        showExtra ? 'minmax(6rem,1fr)' : ''].join(' ') } as React.CSSProperties}>
      <div className="hidden bg-muted lg:block" />
      {times.map((t,i) => <button key={i} style={{ '--slot': i + 2 } as React.CSSProperties}
        disabled={!activeSemesterId} aria-haspopup="dialog" aria-label={`Edit ${t.kind} ${timeRange(t.start, t.end)}`}
        onClick={() => setEditingSlot(i)}
        className={`col-start-1 row-start-(--slot) flex min-h-11 items-center justify-center py-2 text-xs font-medium tabular-nums underline-offset-4 transition-colors hover:bg-secondary hover:underline focus-visible:-outline-offset-2 lg:col-start-(--slot) lg:row-start-1 lg:bg-muted lg:py-3 ${numbers[i] ? 'bg-card max-lg:min-h-16' : 'bg-muted text-muted-foreground'}`}>
        <span className="text-balance">{timeRange(t.start, t.end)}</span>
      </button>)}
      {times.map((t,i) => t.kind === 'break' && <div key={i}
        style={{ '--slot': i + 2, '--week': '2 / span ' + week.length } as React.CSSProperties}
        className="col-start-2 row-start-(--slot) flex items-center justify-center bg-muted py-2 text-xs text-muted-foreground lg:col-start-(--slot) lg:row-(--week)">
        <span className={`flex items-center gap-2 lg:flex-col ${occupiedBreaks[i] ? 'lg:hidden' : ''}`}><Coffee className="size-4" />Break</span>
      </div>)}
      {showExtra && <div style={{ '--extra': times.length + 2 } as React.CSSProperties}
        className={`col-start-1 row-start-(--extra) ${extraToday ? 'flex' : 'hidden'} items-center justify-center bg-muted text-xs font-medium lg:col-start-(--extra) lg:row-start-1 lg:flex`}>Other times</div>}
      {rows.map(({ day, entries, groups, outside }, row) => <div key={day}
        className={`${active === day ? 'contents' : 'hidden'} lg:contents`} style={{ '--day': row + 2 } as React.CSSProperties}>
        <div className="sticky left-0 z-10 col-start-1 row-start-(--day) hidden min-h-20 items-center bg-card px-3 font-semibold lg:flex">{days[day]}</div>
        {times.map((t,i) => {
          const group = groups.find(g => g.first <= i && g.last >= i);
          if (group && group.first !== i) return null;
          if (!group && t.kind === 'break') return occupiedBreaks[i] && <div key={i}
            style={{ '--slot': i + 2 } as React.CSSProperties}
            className="col-start-(--slot) row-start-(--day) hidden place-items-center bg-muted text-xs text-muted-foreground lg:grid">Break</div>;
          const range = `${i + 2} / span ${group ? group.last - i + 1 : 1}`;
          return <div key={i} style={{ '--range': range } as React.CSSProperties}
            className="col-start-2 row-(--range) flex min-w-0 flex-col gap-px lg:col-(--range) lg:row-(--day)">
            {group ? group.classes.map(classButton)
              : <QuickAdd day={day} entries={entries} times={times} index={i} number={numbers[i]!} />}
          </div>;
        })}
        {showExtra && <div style={{ '--extra': times.length + 2 } as React.CSSProperties}
          className={`col-start-2 row-start-(--extra) ${extraToday ? 'flex' : 'hidden'} min-w-0 flex-col gap-px bg-card lg:col-start-(--extra) lg:row-start-(--day) lg:flex`}>
          {outside.map(classButton)}
        </div>}
      </div>)}
    </div>
    {editingSlot !== null && <PeriodEditor times={times} initialSlot={editingSlot} onClose={() => setEditingSlot(null)} />}
    <TimetableModal isOpen={!!editing} initialEntry={editing} onClose={() => setEditing(null)} />
  </div>;
}
