import { useState } from 'react';
import { useAttendance, type ServerTimetableEntry } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { TimetableModal } from '@/components/TimetableModal';
import {
  CalendarDays,
  Plus,
  Clock,
  MapPin,
  Edit2,
  Trash2,
  BookOpen,
  Calendar,
  Layers,
  Sparkles,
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

const SUBJECT_COLORS = [
  'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30',
  'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30',
  'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30',
  'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
];

function getSubjectColor(subjectName: string): string {
  const hash = subjectName
    .split('')
    .reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return SUBJECT_COLORS[Math.abs(hash) % SUBJECT_COLORS.length];
}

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
  const [viewMode, setViewMode] = useState<'grid' | 'day'>('grid');
  const [activeDayFilter, setActiveDayFilter] = useState<number>(new Date().getDay() || 1);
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
            <span className="text-xs px-2.5 py-0.5 font-medium rounded-full bg-primary/10 text-primary border border-primary/20">
              {totalClassesCount} {totalClassesCount === 1 ? 'Class' : 'Classes'}
            </span>
          </div>
          <p className="text-muted-foreground text-sm mt-0.5">
            {activeSemesterName ? (
              <>
                Schedule for <span className="font-medium text-foreground">{activeSemesterName}</span>
              </>
            ) : (
              'Define recurring weekly schedule for your classes'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* View Mode Toggle */}
          <div className="hidden sm:flex items-center rounded-lg border bg-muted/40 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={cn(
                'px-2.5 py-1 rounded-md transition-all',
                viewMode === 'grid'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Weekly Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={cn(
                'px-2.5 py-1 rounded-md transition-all',
                viewMode === 'day'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Day by Day
            </button>
          </div>

          <Button
            size="sm"
            onClick={() => handleOpenAdd(activeDayFilter)}
            className="gap-1.5 shadow-xs"
            disabled={!activeSemesterId}
          >
            <Plus className="w-4 h-4" />
            <span>Add Class</span>
          </Button>
        </div>
      </div>

      {/* Day Selector Pill Bar (Always visible on mobile, or in 'day' view) */}
      <div className={cn('flex items-center gap-1.5 overflow-x-auto pb-1', viewMode === 'grid' && 'sm:hidden')}>
        {DAYS.map((d) => {
          const count = classesByDay.find((c) => c.value === d.value)?.classes.length || 0;
          const isSelected = activeDayFilter === d.value;
          return (
            <button
              key={d.value}
              type="button"
              onClick={() => setActiveDayFilter(d.value)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all shrink-0',
                isSelected
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-card hover:bg-muted text-muted-foreground hover:text-foreground border-border'
              )}
            >
              <span>{d.short}</span>
              {count > 0 && (
                <span
                  className={cn(
                    'w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold',
                    isSelected ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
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
      ) : viewMode === 'grid' ? (
        /* ======================== WEEKLY GRID VIEW (Desktop) ======================== */
        <div className="hidden sm:grid grid-cols-7 gap-3 items-start">
          {classesByDay.map((dayGroup) => (
            <div key={dayGroup.value} className="flex flex-col space-y-2.5">
              {/* Day Header */}
              <div className="flex items-center justify-between px-2 py-1.5 bg-muted/40 rounded-lg border border-border/50">
                <span className="font-semibold text-xs text-foreground tracking-tight">
                  {dayGroup.short}
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {dayGroup.classes.length}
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
                    const colorClasses = getSubjectColor(name);
                    const isDeleting = deletingId === cls.id;

                    return (
                      <div
                        key={cls.id}
                        className={cn(
                          'p-2.5 rounded-lg border bg-card hover:shadow-xs transition-all flex flex-col gap-1.5 relative group',
                          isDeleting && 'border-red-500/50 bg-red-50/20 dark:bg-red-950/20'
                        )}
                      >
                        {/* Time & Session Type Badge */}
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-medium text-muted-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3 text-muted-foreground/70" />
                            {cls.startTime}
                          </span>
                          <span
                            className={cn(
                              'px-1.5 py-0.2 rounded-xs text-[10px] font-medium border',
                              colorClasses
                            )}
                          >
                            {cls.sessionType || 'Theory'}
                          </span>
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

                        {/* Room & Period */}
                        {(cls.room || (cls.periodNumber && cls.periodNumber > 1)) && (
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-0.5">
                            {cls.room ? (
                              <span className="flex items-center gap-1 truncate max-w-[90px]">
                                <MapPin className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">{cls.room}</span>
                              </span>
                            ) : (
                              <span />
                            )}
                            {cls.periodNumber && cls.periodNumber > 1 && (
                              <span className="px-1 py-0.2 bg-muted rounded-xs font-mono text-[9px]">
                                P{cls.periodNumber}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Action buttons (appear on hover) */}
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
                            {isDeleting ? 'Delete?' : <Trash2 className="w-3 h-3" />}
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
      ) : null}

      {/* ======================== DAY BY DAY VIEW (Mobile & Desktop) ======================== */}
      {(viewMode === 'day' || totalClassesCount > 0) && (
        <div className={cn('space-y-3', viewMode === 'grid' && 'sm:hidden')}>
          {(() => {
            const currentDayGroup = classesByDay.find((d) => d.value === activeDayFilter);
            const classes = currentDayGroup?.classes || [];

            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-1">
                  <h3 className="font-semibold text-base flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary" />
                    {currentDayGroup?.name} Schedule
                  </h3>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenAdd(activeDayFilter)}
                    className="text-xs gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add for {currentDayGroup?.short}
                  </Button>
                </div>

                {classes.length === 0 ? (
                  <Card className="bg-muted/20 border-dashed">
                    <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                      <div className="text-2xl mb-2">🏖️</div>
                      <p className="font-medium text-sm">No classes on {currentDayGroup?.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 mb-3">
                        You have no recurring periods scheduled for this day.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenAdd(activeDayFilter)}
                        className="text-xs"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Class
                      </Button>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-3">
                    {classes.map((cls) => {
                      const subj = getSubject(cls.subjectId);
                      const name = cls.subjectName || subj?.name || cls.subjectId;
                      const code = cls.subjectCode || (subj as any)?.code;
                      const colorClasses = getSubjectColor(name);
                      const isDeleting = deletingId === cls.id;

                      return (
                        <Card
                          key={cls.id}
                          className={cn(
                            'transition-all hover:shadow-xs',
                            isDeleting && 'border-red-500/50 bg-red-50/20 dark:bg-red-950/20'
                          )}
                        >
                          <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2 flex-wrap text-xs">
                                <span className="font-mono font-medium text-muted-foreground flex items-center gap-1 bg-muted px-2 py-0.5 rounded-sm">
                                  <Clock className="w-3.5 h-3.5" />
                                  {cls.startTime} - {cls.endTime}
                                </span>
                                <span
                                  className={cn(
                                    'px-2 py-0.5 rounded-sm font-medium border text-xs',
                                    colorClasses
                                  )}
                                >
                                  {cls.sessionType || 'Theory'}
                                </span>
                                {cls.periodNumber && cls.periodNumber > 1 && (
                                  <span className="px-2 py-0.5 rounded-sm bg-muted text-muted-foreground text-xs font-mono">
                                    Period #{cls.periodNumber}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-baseline gap-2">
                                <h4 className="font-bold text-base text-foreground">{name}</h4>
                                {code && (
                                  <span className="text-xs font-mono text-muted-foreground">
                                    ({code})
                                  </span>
                                )}
                              </div>

                              {(cls.room || cls.notes) && (
                                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                                  {cls.room && (
                                    <span className="flex items-center gap-1">
                                      <MapPin className="w-3.5 h-3.5" />
                                      {cls.room}
                                    </span>
                                  )}
                                  {cls.notes && (
                                    <span className="italic">Note: {cls.notes}</span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-2 self-end sm:self-center">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenEdit(cls)}
                                className="text-xs gap-1.5"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                Edit
                              </Button>
                              <Button
                                variant={isDeleting ? 'destructive' : 'outline'}
                                size="sm"
                                onClick={() => handleDelete(cls.id)}
                                className={cn(
                                  'text-xs gap-1.5',
                                  !isDeleting &&
                                    'text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40'
                                )}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {isDeleting ? 'Confirm?' : 'Delete'}
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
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
