import { useState } from 'react';
import { useAttendance, type ServerTimetableEntry } from '@/lib/useAttendance';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { TimetableModal } from '@/components/TimetableModal';
import {
  CalendarDays,
  Plus,
  Clock,
  MapPin,
  Edit2,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const DAYS = [
  { value: 1, name: 'Monday', short: 'Mon' },
  { value: 2, name: 'Tuesday', short: 'Tue' },
  { value: 3, name: 'Wednesday', short: 'Wed' },
  { value: 4, name: 'Thursday', short: 'Thu' },
  { value: 5, name: 'Friday', short: 'Fri' },
  { value: 6, name: 'Saturday', short: 'Sat' },
  { value: 0, name: 'Sunday', short: 'Sun' },
];

export function Timetable() {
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

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-bold tracking-tight">Weekly Timetable</h2>
          </div>
          {activeSemesterName && (
            <p className="text-muted-foreground text-sm mt-0.5">
              Schedule for <span className="font-medium text-foreground">{activeSemesterName}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => handleOpenAdd(1)}
            className="gap-1.5 shadow-xs"
            disabled={!activeSemesterId}
          >
            <Plus className="w-4 h-4" />
            <span>Add Class</span>
          </Button>
        </div>
      </div>

      {/* Timetable Empty State */}
      {totalClassesCount === 0 && !isLoading ? (
        <Card className="border-dashed bg-muted/20">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-3">
              <CalendarDays className="w-6 h-6" />
            </div>
            <CardTitle className="text-lg font-semibold mb-1">No Schedule Defined Yet</CardTitle>
            <p className="text-muted-foreground text-sm max-w-sm mb-5">
              Build your weekly timetable so AttendWise can accurately show today's scheduled classes and track
              attendance seamlessly.
            </p>
            <Button onClick={() => handleOpenAdd(1)} className="gap-2">
              <Plus className="w-4 h-4" />
              Add First Class Slot
            </Button>
          </CardContent>
        </Card>
      ) : (
        /* ======================== WEEKLY GRID VIEW ======================== */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 items-start">
          {classesByDay.map((dayGroup) => (
            <div key={dayGroup.value} className="flex flex-col space-y-2.5">
              {/* Day Header */}
              <div className="flex items-center justify-between px-2.5 py-2 bg-muted/40 rounded-lg border border-border/50">
                <span className="font-semibold text-xs text-foreground tracking-tight">
                  {dayGroup.name}
                </span>
              </div>

              {/* Day Slot Cards */}
              <div className="space-y-2">
                {dayGroup.classes.length === 0 ? (
                  <div
                    onClick={() => handleOpenAdd(dayGroup.value)}
                    className="h-20 rounded-lg border border-dashed border-border/60 hover:border-primary/40 hover:bg-primary/5 flex flex-col items-center justify-center text-muted-foreground/60 hover:text-primary transition-colors cursor-pointer group"
                    title={`Add class on ${dayGroup.name}`}
                  >
                    <Plus className="w-4 h-4 opacity-50 group-hover:opacity-100 transition-opacity" />
                    <span className="text-[10px] mt-0.5">Free</span>
                  </div>
                ) : (
                  dayGroup.classes.map((cls) => {
                    const subj = getSubject(cls.subjectId);
                    const name = cls.subjectName || subj?.name || cls.subjectId;
                    const code = cls.subjectCode || (subj as any)?.code;
                    const isDeleting = deletingId === cls.id;
                    const isLab = cls.sessionType === 'Lab' || subj?.type === 'Lab' || name.toLowerCase().includes('(lab)') || name.toLowerCase().includes('lab');

                    return (
                      <div
                        key={cls.id}
                        className={cn(
                          'p-2.5 rounded-lg border bg-card hover:shadow-xs transition-all flex flex-col gap-1.5 relative group',
                          isDeleting && 'border-red-500/50 bg-red-50/20 dark:bg-red-950/20'
                        )}
                      >
                        {/* Time & Lab Badge (only if lab) */}
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-medium text-muted-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3 text-muted-foreground/70" />
                            {cls.startTime} - {cls.endTime}
                          </span>
                          {isLab && (
                            <span className="px-1.5 py-0.2 rounded-xs text-[10px] font-semibold border bg-primary/10 text-primary border-primary/20">
                              Lab
                            </span>
                          )}
                        </div>

                        {/* Subject Name */}
                        <div>
                          <div className="font-semibold text-xs text-foreground leading-tight line-clamp-2">
                            {name}
                          </div>
                          {code && (
                            <div className="text-[10px] text-muted-foreground/80 font-mono mt-0.5">
                              {code}
                            </div>
                          )}
                        </div>

                        {/* Room */}
                        {cls.room && (
                          <div className="flex items-center text-[10px] text-muted-foreground pt-0.5">
                            <span className="flex items-center gap-1 truncate max-w-[120px]">
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{cls.room}</span>
                            </span>
                          </div>
                        )}

                        {/* Action buttons (appear on hover / always accessible) */}
                        <div className="flex items-center justify-end gap-1 pt-1 border-t border-border/40 mt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(cls)}
                            className="p-1 rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                            title="Edit class"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(cls.id)}
                            className={cn(
                              'p-1 rounded-sm transition-colors',
                              isDeleting
                                ? 'bg-red-500 text-white font-bold text-[9px] px-1.5'
                                : 'text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                            )}
                            title={isDeleting ? 'Click again to confirm delete' : 'Delete class'}
                          >
                            {isDeleting ? 'Delete?' : <Trash2 className="w-3 h-3 text-red-500" />}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Quick Add at bottom of column */}
                {dayGroup.classes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleOpenAdd(dayGroup.value)}
                    className="w-full py-1 text-[11px] text-muted-foreground/70 hover:text-primary hover:bg-primary/5 rounded-md border border-dashed border-border/50 hover:border-primary/30 flex items-center justify-center gap-1 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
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
