import { useState, useEffect, useCallback } from 'react';
import { useAttendance, type ServerTimetableEntry } from '@/lib/useAttendance';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Calendar as CalendarIcon,
  Check,
  X,
  Ban,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Clock,
  Layers,
  CalendarOff,
  Sparkles,
  Loader2,
  Info,
  AlertCircle,
  Edit2,
  Trash2,
} from 'lucide-react';
import { format, addDays, subDays, isToday } from 'date-fns';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { api } from '@/src/lib/api';
import { TimetableModal } from '@/components/TimetableModal';

const SUBJECT_COLORS = [
  'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30',
  'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30',
  'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30',
  'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
];

function getSubjectColor(name: string): string {
  const hash = name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return SUBJECT_COLORS[Math.abs(hash) % SUBJECT_COLORS.length];
}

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

export function Today() {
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

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [expectedSessions, setExpectedSessions] = useState<ExpectedSessionDto[] | null>(null);
  const [isSuppressed, setIsSuppressed] = useState(false);
  const [suppressionReason, setSuppressionReason] = useState<string | null>(null);
  const [isLoadingExpected, setIsLoadingExpected] = useState(false);
  const [markingError, setMarkingError] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [entryToEdit, setEntryToEdit] = useState<ServerTimetableEntry | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const dayOfWeek = selectedDate.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const allSubjects = serverSubjects.length > 0 ? serverSubjects : subjects;
  const dateStr = format(selectedDate, 'yyyy-MM-dd');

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
    <div className="space-y-6">
      {/* Date Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            {isToday(selectedDate) ? "Today's Classes" : 'Classes for ' + format(selectedDate, 'EEEE')}
          </h2>
          <p className="text-muted-foreground text-xs mt-0.5">
            {isSuppressed
              ? 'Schedule suppressed for holiday / no-class day'
              : `${displayClasses.length} ${displayClasses.length === 1 ? 'class' : 'classes'} scheduled`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setSelectedDate(subDays(selectedDate, 1))}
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
                    'w-[200px] justify-start text-left font-normal text-xs h-8',
                    !selectedDate && 'text-muted-foreground'
                  )}
                />
              }
            >
              <CalendarIcon className="mr-2 h-3.5 w-3.5" />
              {selectedDate ? format(selectedDate, 'PPP') : <span>Pick a date</span>}
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(date) => date && setSelectedDate(date)}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          <Button
            variant="outline"
            size="icon"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className="h-8 w-8"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>

          {!isToday(selectedDate) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedDate(new Date())}
              className="text-xs h-8"
            >
              Today
            </Button>
          )}
        </div>
      </div>

      {/* HOLIDAY / SUPPRESSION BANNER */}
      {isSuppressed ? (
        <Card className="border-blue-200 dark:border-blue-900 bg-blue-50/30 dark:bg-blue-950/20">
          <CardContent className="flex flex-col items-center justify-center p-10 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-blue-500/10 text-blue-600 flex items-center justify-center">
              <CalendarOff className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-blue-950 dark:text-blue-100">
              {suppressionReason || 'Academic Holiday / No-Class Day'}
            </h3>
            <p className="text-xs text-muted-foreground max-w-md">
              No classes are expected on this date according to your academic calendar. Scheduled slots are suppressed
              and will not be counted as unexcused absences.
            </p>
          </CardContent>
        </Card>
      ) : isLoadingExpected ? (
        <div className="flex flex-col items-center justify-center py-12 space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground">Checking timetable and calendar suppressions...</p>
        </div>
      ) : displayClasses.length === 0 ? (
        <Card className="bg-muted/30 border-dashed">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <div className="text-3xl mb-2">🎉</div>
            <h3 className="text-lg font-semibold mb-1">No Classes Scheduled</h3>
            <p className="text-muted-foreground text-xs max-w-xs">
              No timetable lectures for {format(selectedDate, 'EEEE')}. Check your weekly timetable in the Timetable tab.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {markingError && (
            <div className="flex items-center gap-2 p-3 text-xs text-rose-800 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{markingError}</span>
            </div>
          )}

          {/* Quick Action Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-muted/30 p-3 rounded-lg border gap-3">
            <span className="text-xs font-medium text-muted-foreground">
              Quick bulk action for {format(selectedDate, 'MMM d')}:
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/40 text-xs"
                onClick={() => markAll('Present')}
              >
                <Check className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Mark All Present
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 text-xs"
                onClick={() => markAll('Absent')}
              >
                <X className="w-3.5 h-3.5 mr-1 text-rose-600" /> Mark All Absent
              </Button>
            </div>
          </div>

          {/* Classes Cards Grid */}
          <div className="grid gap-3">
            {displayClasses.map((schedule) => {
              const existingLog = getLogForSchedule(schedule);
              const subj = getSubject(schedule.subjectId);
              const subjectName = schedule.subjectName || subj?.name || schedule.subjectId;
              const subjectCode = schedule.subjectCode || (subj as any)?.code;
              const colorClasses = getSubjectColor(subjectName);

              const isLab = schedule.sessionType === 'Lab' || subj?.type === 'Lab' || subjectName.toLowerCase().includes('lab');

              return (
                <Card
                  key={`${schedule.id}-${schedule.periodNumber}`}
                  className={cn(
                    'transition-all hover:shadow-xs border-l-4',
                    existingLog?.status === 'Present' && 'border-l-emerald-500 bg-emerald-500/5',
                    existingLog?.status === 'Absent' && 'border-l-rose-500 bg-rose-500/5',
                    existingLog?.status === 'Cancelled' && 'border-l-gray-400 bg-gray-500/5',
                    !existingLog && 'border-l-primary/60'
                  )}
                >
                  <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5 flex-wrap text-xs">
                        <span className="text-sm sm:text-base font-bold tracking-tight text-foreground flex items-center gap-1.5 bg-muted/80 px-2.5 py-1 rounded-md">
                          <Clock className="w-4 h-4 text-primary shrink-0" />
                          {schedule.startTime} - {schedule.endTime}
                        </span>
                        {isLab && (
                          <span className="px-2 py-0.5 rounded-sm font-semibold border text-xs bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30">
                            Lab
                          </span>
                        )}
                        {existingLog && (
                          <Badge variant="outline" className="text-[10px] capitalize">
                            Status: {existingLog.status}
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-baseline gap-2">
                        <CardTitle className="text-base font-bold">{subjectName}</CardTitle>
                        {subjectCode && (
                          <span className="text-xs font-mono text-muted-foreground font-medium">
                            ({subjectCode})
                          </span>
                        )}
                      </div>

                      {schedule.room && (
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>{schedule.room}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <Button
                        size="sm"
                        variant={existingLog?.status === 'Present' ? 'default' : 'outline'}
                        className={cn(
                          'text-xs gap-1.5',
                          existingLog?.status === 'Present' &&
                            'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                        )}
                        onClick={() => handleLogAttendance(schedule.id, schedule.subjectId, 'Present')}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Present
                      </Button>
                      <Button
                        size="sm"
                        variant={existingLog?.status === 'Absent' ? 'default' : 'outline'}
                        className={cn(
                          'text-xs gap-1.5',
                          existingLog?.status === 'Absent' &&
                            'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                        )}
                        onClick={() => handleLogAttendance(schedule.id, schedule.subjectId, 'Absent')}
                      >
                        <X className="w-3.5 h-3.5" />
                        Absent
                      </Button>
                      <Button
                        size="sm"
                        variant={existingLog?.status === 'Cancelled' ? 'default' : 'outline'}
                        className={cn(
                          'text-xs gap-1.5',
                          existingLog?.status === 'Cancelled' &&
                            'bg-gray-600 hover:bg-gray-700 text-white border-gray-600'
                        )}
                        onClick={() => handleLogAttendance(schedule.id, schedule.subjectId, 'Cancelled')}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Did Not Happen
                      </Button>

                      <div className="flex items-center gap-1 border-l pl-2 ml-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleOpenEdit(schedule)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                          title="Edit class schedule"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant={deletingId === schedule.id ? 'destructive' : 'ghost'}
                          onClick={() => handleDelete(schedule.id)}
                          className={cn(
                            'h-8 text-xs',
                            deletingId === schedule.id
                              ? 'px-2'
                              : 'w-8 p-0 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                          )}
                          title={deletingId === schedule.id ? 'Click again to confirm delete' : 'Delete class'}
                        >
                          {deletingId === schedule.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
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
