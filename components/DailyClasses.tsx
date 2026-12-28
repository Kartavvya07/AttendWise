import { Menu } from '@base-ui/react/menu';
import { ClassMenu } from './ui/class-menu';
import { useState, useEffect, useCallback } from 'react';
import { useAttendance, type ServerTimetableEntry } from '@/lib/useAttendance';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Calendar as CalendarIcon,
  Check,
  X,
  Ban,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Ellipsis,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { parseISO, format, addDays, subDays, isToday } from 'date-fns';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { api } from '@/src/lib/api';
import { TimetableModal } from '@/components/TimetableModal';

interface ExpectedSessionDto {
  timetableEntryId: string;
  semesterId: string;
  subjectId: string;
  subjectName: string;
  subjectCode?: string | null;
  dayOfWeek: number;
  periodNumber: number;
  startTime: string;
  endTime: string;
  room?: string | null;
  sessionType: string;
}

export function DailyClasses({onTimetable, initialDate}: {onTimetable: () => void; initialDate?: string}) {
  const {
    logAttendance,
    logs,
    subjects,
    serverSubjects,
    timetable,
    activeSemesterId,
    activeSemester,
    deleteTimetableEntry,
    refreshData,
  } = useAttendance();

  const [selectedDate, setSelectedDate] = useState(() => initialDate && initialDate <= format(new Date(), 'yyyy-MM-dd') ? parseISO(initialDate) : new Date());
  const [expectedSessions, setExpectedSessions] = useState<ExpectedSessionDto[] | null>(null);
  const [isSuppressed, setIsSuppressed] = useState(false);
  const [suppressionReason, setSuppressionReason] = useState<string | null>(null);
  const [isLoadingExpected, setIsLoadingExpected] = useState(false);
  const [markingError, setMarkingError] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [entryToEdit, setEntryToEdit] = useState<ServerTimetableEntry | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const dayOfWeek = selectedDate.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const allSubjects = serverSubjects.length > 0 ? serverSubjects : subjects;
  const dateStr = format(selectedDate, 'yyyy-MM-dd');
  const cutoff = activeSemester?.lastWorkingDay;
  const today = format(new Date(), 'yyyy-MM-dd');
  const lastAllowed = cutoff && cutoff < today ? cutoff : today;
  const ended = cutoff && dateStr > cutoff;

  const handleOpenEdit = (schedule: any) => {
    const matching = timetable.find((t) => t.id === schedule.id) || {
      id: schedule.id,
      semesterId: schedule.semesterId || activeSemesterId || '',
      subjectId: schedule.subjectId,
      subjectName: schedule.subjectName,
      subjectCode: schedule.subjectCode,
      dayOfWeek: schedule.dayOfWeek ?? schedule.day ?? dayOfWeek,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      room: schedule.room,
      sessionType: schedule.sessionType || 'Theory',
      periodNumber: schedule.periodNumber || 1,
    };
    setEntryToEdit(matching as ServerTimetableEntry);
    setEditModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (deletingId === id) {
      await deleteTimetableEntry(id);
      setDeletingId(null);
      await fetchDaySchedule();
      if (refreshData) await refreshData();
    } else {
      setDeletingId(id);
      setTimeout(() => {
        setDeletingId((prev) => (prev === id ? null : prev));
      }, 4000);
    }
  };

  // Fetch Calendar-Aware Expected Sessions
  const fetchDaySchedule = useCallback(async () => {
    if (!activeSemesterId) {
      setExpectedSessions(null);
      setIsSuppressed(false);
      setSuppressionReason(null);
      return;
    }

    setIsLoadingExpected(true);
    try {
      const res = await api.get<{
        date: string;
        isSuppressed: boolean;
        suppressionReason?: string;
        suppressionType?: string;
        expectedSessions: ExpectedSessionDto[];
      }>(`/api/calendar/expected-sessions?semesterId=${activeSemesterId}&date=${dateStr}`);

      setIsSuppressed(res.isSuppressed);
      setSuppressionReason(res.suppressionReason || null);
      setExpectedSessions(res.expectedSessions || []);
    } catch (err) {
      // Fallback gracefully to timetable matching
      setExpectedSessions(null);
      setIsSuppressed(false);
    } finally {
      setIsLoadingExpected(false);
    }
  }, [activeSemesterId, dateStr]);

  useEffect(() => {
    fetchDaySchedule();
  }, [fetchDaySchedule]);

  // Determine display classes: prefer calendar-derived sessions if loaded, fallback to timetable
  const displayClasses = expectedSessions !== null
    ? expectedSessions.map((e) => ({
        id: e.timetableEntryId,
        semesterId: e.semesterId,
        subjectId: e.subjectId,
        subjectName: e.subjectName,
        subjectCode: e.subjectCode,
        day: e.dayOfWeek,
        dayOfWeek: e.dayOfWeek,
        startTime: e.startTime,
        endTime: e.endTime,
        room: e.room,
        sessionType: e.sessionType as any,
        periodNumber: e.periodNumber,
      }))
    : timetable
        .filter((schedule) => (schedule.dayOfWeek ?? schedule.day) === dayOfWeek)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const getLogForSchedule = (schedule: { id: string; subjectId: string; periodNumber?: number }) => {
    return logs.find(
      (log) =>
        (log.scheduleId === schedule.id ||
          (log.subjectId === schedule.subjectId &&
            ((log as any).periodNumber === undefined ||
              (log as any).periodNumber === schedule.periodNumber))) &&
        log.date === dateStr
    );
  };

  const getSubject = (subjectId: string) => {
    return allSubjects.find((s) => s.id === subjectId);
  };

  const handleLogAttendance = async (
    scheduleId: string,
    subjectId: string,
    status: 'Present' | 'Absent' | 'Cancelled'
  ) => {
    setMarkingError(null);
    try {
      await logAttendance(scheduleId, subjectId, status, selectedDate);
    } catch (err: any) {
      setMarkingError(err.message || 'Failed to update attendance session');
    }
  };

  const markAll = async (status: 'Present' | 'Absent' | 'Cancelled') => {
    setMarkingError(null);
    try {
      await Promise.all(
        displayClasses.map((schedule) =>
          logAttendance(schedule.id, schedule.subjectId, status, selectedDate)
        )
      );
    } catch (err: any) {
      setMarkingError(err.message || 'Failed to record bulk attendance');
    }
  };

  return (
    <div className="panel space-y-4 sm:p-6">
      {/* Date Header Strip */}
      <div className="page-header">
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:gap-5">
          <div>
            <h3 className="text-lg font-semibold">
              {isToday(selectedDate) ? "Today’s classes" : 'Classes for ' + format(selectedDate, 'EEEE')}
            </h3>
            {(ended || (isSuppressed && suppressionReason)) && (
              <p className="text-muted-foreground text-xs mt-0.5">
                {ended ? 'Attendance tracking has ended' : suppressionReason}
              </p>
            )}
          </div>
          {!ended && !isLoadingExpected && !isSuppressed && displayClasses.length > 0 && (
            <div className="flex items-center gap-1">
              <Button size="sm" onClick={() => markAll('Present')}><Check /> All present</Button>
              <Menu.Root>
                <Menu.Trigger aria-label="More actions for all classes" className="grid size-10 place-items-center rounded-lg hover:bg-muted">
                  <Ellipsis className="size-5" />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner align="end" sideOffset={4} className="z-50">
                    <Menu.Popup className="rounded-xl border bg-card p-1.5 shadow-lg">
                      <Menu.Item className="menu-option" onClick={() => markAll('Absent')}><X /> Mark all absent</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </div>
          )}
        </div>

        <div className="grid w-full grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 sm:w-auto sm:min-w-72">
          <Button
            aria-label="Previous day"
            variant="outline"
            size="icon"
            onClick={() => setSelectedDate(ended ? parseISO(cutoff!) : subDays(selectedDate, 1))}
            className="h-8 w-8"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="outline"
                  className={cn(
                    'w-full min-w-0 justify-center text-left font-medium text-xs min-h-11 border-slate-400',
                    !selectedDate && 'text-muted-foreground'
                  )}
                />
              }
            >
              <CalendarIcon className="size-3.5" />
              {selectedDate ? format(selectedDate, 'd MMM yyyy') : <span>Pick a date</span>}
            </PopoverTrigger>
            <PopoverContent className="w-[min(21rem,calc(100vw-2rem))] max-h-[var(--available-height)] overflow-y-auto p-0" align="center">
              <Calendar
                className="w-full [--cell-size:40px] [--day-min:0px]"
                mode="single"
                disabled={{ after: parseISO(lastAllowed) }}
                selected={selectedDate}
                onSelect={(date) => date && setSelectedDate(date)}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          <Button
            variant="outline"
            size="icon"
            aria-label="Next day"
            disabled={dateStr >= lastAllowed}
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className="h-8 w-8"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>

          {!initialDate && !isToday(selectedDate) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedDate(new Date())}
              className="col-span-full text-xs h-8"
            >
              Today
            </Button>
          )}
        </div>
      </div>

      {/* HOLIDAY / SUPPRESSION BANNER */}
      {ended ? (
        <p className="text-sm text-muted-foreground">The last working day was {format(parseISO(cutoff!), 'd MMM yyyy')}. You can change it in Planner.</p>
      ) : isLoadingExpected ? (
        <div className="flex flex-col items-center justify-center py-12 space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground">Checking timetable...</p>
        </div>
      ) : isSuppressed || displayClasses.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          <p>{isToday(selectedDate) ? 'No classes today' : 'No classes on this date'}</p>
          <Button variant="outline" onClick={onTimetable}>View timetable</Button>
        </div>
      ) : (
        <div className="space-y-4">
          {markingError && (
            <div className="flex items-center gap-2 p-3 text-xs text-rose-800 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{markingError}</span>
            </div>
          )}

          <div>
            {[...displayClasses].sort((a,b) => a.startTime.localeCompare(b.startTime)).map((schedule) => {
              const existingLog = getLogForSchedule(schedule);
              const subj = getSubject(schedule.subjectId);
              const subjectName = schedule.subjectName || subj?.name || schedule.subjectId;
              const isLab = schedule.sessionType === 'Lab' || subj?.type === 'Lab' || subjectName.toLowerCase().includes('lab');

              const key = dateStr + schedule.id + schedule.periodNumber;
              const isOpen = expanded === key;
              return (
                <div key={key} className="border-t py-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
                    <button
                      className="flex min-h-10 min-w-0 flex-1 items-center gap-3 text-start"
                      aria-expanded={isOpen}
                      onClick={() => setExpanded(isOpen ? null : key)}
                    >
                      <span className="text-sm tabular-nums text-muted-foreground">{schedule.startTime.slice(0,5)}</span>
                      <span className="min-w-0 flex-1 wrap-anywhere font-medium">{subjectName}{isLab && ' · Lab'}</span>
                      {existingLog?.status === 'Cancelled' && <span className="text-xs text-muted-foreground">Cancelled</span>}
                      <ChevronDown className={cn('size-4 shrink-0 transition-transform', isOpen && 'rotate-180')} />
                    </button>
                    <div role="group" aria-label={subjectName} className="grid grid-cols-2 gap-2">
                      {(['Present', 'Absent'] as const).map(status => {
                        const selected = existingLog?.status === status;
                        const present = status === 'Present';
                        const Icon = present ? Check : X;
                        return (
                          <Button key={status} size="sm" aria-pressed={selected} variant={selected ? 'default' : 'outline'}
                            className={cn('min-h-11 gap-1.5 sm:min-w-28', selected && (present
                              ? 'bg-emerald-800 hover:bg-emerald-900 text-white'
                              : 'bg-rose-800 hover:bg-rose-900 text-white'))}
                            onClick={() => handleLogAttendance(schedule.id, schedule.subjectId, status)}
                          >
                            <Icon className={selected ? '' : present ? 'text-emerald-700' : 'text-rose-600'} />
                            {status}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                  {isOpen && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {schedule.room && <p className="me-auto text-xs text-muted-foreground">{schedule.room}</p>}
                      <Button
                        size="sm"
                        aria-pressed={existingLog?.status === 'Cancelled'} variant={existingLog?.status === 'Cancelled' ? 'default' : 'outline'}
                        className={cn(
                          'text-xs gap-1.5',
                          existingLog?.status === 'Cancelled' &&
                            'bg-gray-600 hover:bg-gray-700 text-white border-gray-600'
                        )}
                        onClick={() => handleLogAttendance(schedule.id, schedule.subjectId, 'Cancelled')}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Cancelled
                      </Button>

                      <div className="ms-auto">
                        <ClassMenu name={subjectName} confirming={deletingId === schedule.id} edit={() => handleOpenEdit(schedule)} remove={() => handleDelete(schedule.id)} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Timetable Edit Modal */}
      <TimetableModal
        isOpen={editModalOpen}
        onClose={() => {
          setEditModalOpen(false);
          fetchDaySchedule();
        }}
        initialEntry={entryToEdit}
        defaultDayOfWeek={dayOfWeek}
      />
    </div>
  );
}
