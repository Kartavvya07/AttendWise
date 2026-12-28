import { subjectInitials } from '@/lib/subjectInitials';
import { ClassMenu } from './ui/class-menu';
import { useState } from 'react';
import { useAttendance, type ServerTimetableEntry } from '@/lib/useAttendance';
import { Button } from '@/components/ui/button';
import { TimetableModal } from '@/components/TimetableModal';
import {
  CalendarDays,
  Plus,
} from 'lucide-react';

const DAYS = [
  { value: 1, name: 'Monday', short: 'Mon' },
  { value: 2, name: 'Tuesday', short: 'Tue' },
  { value: 3, name: 'Wednesday', short: 'Wed' },
  { value: 4, name: 'Thursday', short: 'Thu' },
  { value: 5, name: 'Friday', short: 'Fri' },
  { value: 6, name: 'Saturday', short: 'Sat' },
];

const timeToMinutes = (value: string) => {
  const [clock, meridiem] = value.trim().split(/\s+/);
  let [hours, minutes] = clock.split(':').map(Number);
  if (meridiem?.toLowerCase() === 'pm' && hours < 12) hours += 12;
  if (meridiem?.toLowerCase() === 'am' && hours === 12) hours = 0;
  return hours * 60 + minutes;
};

export function Timetable({ onSubjects }: { onSubjects: () => void }) {
  const {
    timetable,
    subjects,
    serverSubjects,
    activeSemesterName,
    activeSemesterId,
    deleteTimetableEntry,
    isLoading,
  } = useAttendance();

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<ServerTimetableEntry | null>(null);
  const [defaultDay, setDefaultDay] = useState(1);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const allSubjects = serverSubjects.length > 0 ? serverSubjects : subjects;

  const getSubject = (subjectId: string) => {
    return allSubjects.find((s) => s.id === subjectId);
  };

  const handleOpenAdd = (day: number = 1) => {
    setSelectedEntry(null);
    setDefaultDay(day);
    setModalOpen(true);
  };

  const handleOpenEdit = (entry: ServerTimetableEntry) => {
    setSelectedEntry(entry);
    setModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (deletingId === id) {
      await deleteTimetableEntry(id);
      setDeletingId(null);
    } else {
      setDeletingId(id);
      // Auto-reset delete confirmation after 4 seconds
      setTimeout(() => {
        setDeletingId((prev) => (prev === id ? null : prev));
      }, 4000);
    }
  };

  // Group classes by day of week
  const classesByDay = DAYS.map((d) => {
    const dayClasses = timetable
      .filter((t) => (t.dayOfWeek ?? t.day) === d.value)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    return {
      ...d,
      classes: dayClasses,
    };
  });

  const totalClassesCount = timetable.length;
  const timePoints = Array.from(
    new Set<string>(timetable.flatMap((entry) => [entry.startTime, entry.endTime]))
  ).sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
  const timeSlots = timePoints.slice(0, -1).map((start, index) => ({
    start,
    end: timePoints[index + 1],
  }));
  const breakSlots = new Set(
    timeSlots.flatMap((slot, index) => {
      const duration = timeToMinutes(slot.end) - timeToMinutes(slot.start);
      const hasClass = timetable.some(
        (entry) => timeToMinutes(entry.startTime) <= timeToMinutes(slot.start)
          && timeToMinutes(entry.endTime) >= timeToMinutes(slot.end)
      );
      return duration >= 20 && !hasClass ? [index] : [];
    })
  );
  const breakRanges: Array<{ start: number; span: number }> = [];
  [...breakSlots].sort((a, b) => a - b).forEach((slotIndex) => {
    const previous = breakRanges[breakRanges.length - 1];
    if (previous && previous.start + previous.span === slotIndex) previous.span += 1;
    else breakRanges.push({ start: slotIndex, span: 1 });
  });
  const gridColumns = ['88px', ...timeSlots.map((_, i) => breakSlots.has(i) ? '52px' : 'minmax(90px, 1fr)')].join(' ');

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="page-header">
        <h2 className="sr-only">Weekly timetable</h2>

        {totalClassesCount > 0 && <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => handleOpenAdd(1)}
            className="gap-1.5 shadow-xs"
            disabled={!activeSemesterId}
          >
            <Plus className="w-4 h-4" />
            <span>Add Class</span>
          </Button>
        </div>}
      </div>

      {/* Timetable Empty State */}
      {totalClassesCount === 0 && !isLoading ? (
        <div className="status-block">
          <CalendarDays className="size-7" />
          <h3>Set up your timetable</h3>
          <p>{allSubjects.length ? 'Add recurring classes to see your daily schedule.' : 'Add your subjects before scheduling classes.'}</p>
          {allSubjects.length ? <Button onClick={() => handleOpenAdd(1)}><Plus />Add Class</Button>
            : <Button onClick={onSubjects}>View subjects</Button>}
        </div>
      ) : (
        <>
        <div className="space-y-4 lg:hidden">
          {classesByDay.filter((day) => day.classes.length > 0).map((day) => (
            <section key={day.value} className="overflow-hidden rounded-xl border bg-card" aria-labelledby={`timetable-day-${day.value}`}>
              <h3 id={`timetable-day-${day.value}`} className="border-b bg-muted px-3 py-2 text-sm font-semibold">{day.name}</h3>
              <ul className="divide-y">
                {day.classes.map((entry) => {
                  const subject = getSubject(entry.subjectId);
                  const name = entry.subjectName || subject?.name || entry.subjectId;
                  const isDeleting = deletingId === entry.id;
                  return (
                    <li key={entry.id} className="flex min-w-0 items-center gap-2 px-3 py-2.5">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0 wrap-anywhere">
                          <p title={name} aria-label={name} className="font-medium leading-tight">{subjectInitials(name, entry.sessionType || subject?.type)}</p>
                          {entry.room && <p className="mt-1 text-xs text-muted-foreground">{entry.room}</p>}
                        </div>
                        <p className="text-sm tabular-nums text-muted-foreground">{entry.startTime} – {entry.endTime}</p>
                      </div>
                      <ClassMenu name={name} confirming={isDeleting} edit={() => handleOpenEdit(entry)} remove={() => handleDelete(entry.id)} />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        {/* Weekly grid */}
        <div className="hidden overflow-x-auto rounded-xl border bg-card lg:block">
          <div className="min-w-[760px]">
            <div className="grid gap-px bg-border" style={{ gridTemplateColumns: gridColumns, gridAutoRows: 'minmax(82px, auto)' }}>
              <div className="sticky left-0 z-20 flex items-center bg-muted px-2.5 py-2.5 text-xs font-semibold text-foreground">
                Day
              </div>
              {timeSlots.map((slot) => (
                <div key={`${slot.start}-${slot.end}`} className="flex items-center justify-center bg-muted px-1.5 py-2.5 text-center tabular-nums text-xs leading-tight font-semibold text-foreground">
                  <span>{slot.start}<br />{slot.end}</span>
                </div>
              ))}
              {breakRanges.map(({ start, span }) => (
                <div
                  key={`break-${start}`}
                  style={{ gridRow: `2 / span ${classesByDay.length}`, gridColumn: `${start + 2} / span ${span}`, writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                  className="z-[1] flex items-center justify-center bg-muted py-3 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground"
                >
                  Break
                </div>
              ))}

              {classesByDay.map((dayGroup, dayIndex) => {
                const row = dayIndex + 2;
                const placedClasses = dayGroup.classes.map((entry) => {
                  const startIndex = timePoints.indexOf(entry.startTime);
                  const endIndex = timePoints.indexOf(entry.endTime);
                  return { entry, startIndex, span: Math.max(1, endIndex - startIndex) };
                }).filter(({ startIndex }) => startIndex >= 0);
                const occupiedSlots = new Set<number>();
                placedClasses.forEach(({ startIndex, span }) => {
                  for (let slotIndex = startIndex; slotIndex < startIndex + span; slotIndex += 1) {
                    occupiedSlots.add(slotIndex);
                  }
                });

                return (
                  <div key={dayGroup.value} className="contents">
                  <div style={{ gridRow: row, gridColumn: 1 }} className="sticky left-0 z-10 flex min-h-[82px] items-start bg-card px-2.5 py-3">
                    <span className="text-sm font-semibold text-foreground">{dayGroup.name}</span>
                  </div>
                  {timeSlots.map((slot, slotIndex) => !breakSlots.has(slotIndex) && !occupiedSlots.has(slotIndex) && (
                    <button
                      key={`${dayGroup.value}-${slot.start}-${slot.end}`}
                      type="button"
                      style={{ gridRow: row, gridColumn: slotIndex + 2 }}
                      onClick={() => handleOpenAdd(dayGroup.value)}
                      aria-label={`Add class on ${dayGroup.name} at ${slot.start}`}
                      className="min-h-[82px] bg-card text-muted-foreground/30 transition-colors hover:bg-primary/10 hover:text-foreground focus-visible:z-[2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground"
                    >
                      <Plus className="mx-auto h-4 w-4" />
                    </button>
                  ))}
                  {placedClasses.map(({ entry: cls, startIndex, span }) => {
                    const subj = getSubject(cls.subjectId);
                    const name = cls.subjectName || subj?.name || cls.subjectId;
                    const displayName = subjectInitials(name, cls.sessionType || subj?.type);
                    const isDeleting = deletingId === cls.id;

                    return (
                      <div
                        key={cls.id}
                        style={{ gridRow: row, gridColumn: `${startIndex + 2} / span ${span}` }}
                        className="flex min-w-0 items-center bg-secondary ps-2 text-foreground [&>button]:w-8"
                      >
                        <div className="min-w-0 flex-1">
                          <div title={name} aria-label={name} className="wrap-anywhere text-sm font-medium leading-tight">{displayName}</div>
                          {cls.room && <div className="mt-1 wrap-anywhere text-xs text-muted-foreground">{cls.room}</div>}
                        </div>
                        <ClassMenu name={name} confirming={isDeleting} edit={() => handleOpenEdit(cls)} remove={() => handleDelete(cls.id)} />
                      </div>
                    );
                  })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        </>
      )}

      {/* Timetable Add/Edit Modal */}
      <TimetableModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        initialEntry={selectedEntry}
        defaultDayOfWeek={defaultDay}
      />
    </div>
  );
}
