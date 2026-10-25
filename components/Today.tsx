import { useState } from 'react';
import { useAttendance, type ServerTimetableEntry } from '@/lib/useAttendance';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
} from 'lucide-react';
import { format, addDays, subDays, isToday } from 'date-fns';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';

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

export function Today() {
  const { logAttendance, logs, subjects, serverSubjects, timetable } = useAttendance();
  const [selectedDate, setSelectedDate] = useState(new Date());

  const dayOfWeek = selectedDate.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat

  const allSubjects = serverSubjects.length > 0 ? serverSubjects : subjects;

  const todaysClasses = timetable
    .filter((schedule) => (schedule.dayOfWeek ?? schedule.day) === dayOfWeek)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const dateStr = format(selectedDate, 'yyyy-MM-dd');

  const getLogForSchedule = (schedule: ServerTimetableEntry) => {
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

  const markAll = (status: 'Present' | 'Absent' | 'Cancelled') => {
    todaysClasses.forEach((schedule) => {
      logAttendance(schedule.id, schedule.subjectId, status, selectedDate);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            {isToday(selectedDate) ? "Today's Classes" : "Classes for " + format(selectedDate, 'EEEE')}
          </h2>
          <p className="text-muted-foreground text-xs mt-0.5">
            {todaysClasses.length} {todaysClasses.length === 1 ? 'class' : 'classes'} scheduled
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setSelectedDate(subDays(selectedDate, 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <Popover>
            <PopoverTrigger render={
              <Button
                variant={"outline"}
                className={cn(
                  "w-[230px] justify-start text-left font-normal text-xs",
                  !selectedDate && "text-muted-foreground"
                )}
              />
            }>
              <CalendarIcon className="mr-2 h-4 w-4" />
              {selectedDate ? format(selectedDate, "PPP") : <span>Pick a date</span>}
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
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {todaysClasses.length === 0 ? (
        <Card className="bg-muted/40 border-dashed">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <div className="text-4xl mb-3">🎉</div>
            <h3 className="text-xl font-semibold mb-1">No Classes Scheduled</h3>
            <p className="text-muted-foreground text-sm max-w-xs">
              Enjoy your day off or review your weekly timetable if you have a class scheduled for today.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-muted/30 p-3 rounded-lg border gap-3">
            <span className="text-xs font-medium text-muted-foreground">
              Quick bulk action for {format(selectedDate, 'MMM d')}:
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="hover:bg-green-50 hover:text-green-600 dark:hover:bg-green-900 dark:hover:text-green-400 text-xs"
                onClick={() => markAll('Present')}
              >
                <Check className="w-3.5 h-3.5 mr-1" /> Mark All Present
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900 dark:hover:text-red-400 text-xs"
                onClick={() => markAll('Absent')}
              >
                <X className="w-3.5 h-3.5 mr-1" /> Mark All Absent
              </Button>
            </div>
          </div>

          <div className="grid gap-3">
            {todaysClasses.map((schedule) => {
              const existingLog = getLogForSchedule(schedule);
              const subj = getSubject(schedule.subjectId);
              const subjectName = schedule.subjectName || subj?.name || schedule.subjectId;
              const subjectCode = schedule.subjectCode || (subj as any)?.code;
              const colorClasses = getSubjectColor(subjectName);

              return (
                <Card
                  key={schedule.id}
                  className={cn(
                    'transition-all hover:shadow-xs border-l-4',
                    existingLog?.status === 'Present' && 'border-l-green-500 bg-green-500/5',
                    existingLog?.status === 'Absent' && 'border-l-red-500 bg-red-500/5',
                    existingLog?.status === 'Cancelled' && 'border-l-gray-400 bg-gray-500/5',
                    !existingLog && 'border-l-primary/60'
                  )}
                >
                  <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="font-mono font-medium text-muted-foreground flex items-center gap-1 bg-muted px-2 py-0.5 rounded-sm">
                          <Clock className="w-3 h-3 text-muted-foreground" />
                          {schedule.startTime} - {schedule.endTime}
                        </span>
                        <span className={cn('px-2 py-0.5 rounded-sm font-medium border text-[11px]', colorClasses)}>
                          {schedule.sessionType || 'Theory'}
                        </span>
                        {schedule.periodNumber > 1 && (
                          <span className="px-1.5 py-0.5 rounded-sm bg-muted text-muted-foreground font-mono text-[10px]">
                            Period #{schedule.periodNumber}
                          </span>
                        )}
                      </div>

                      <div className="flex items-baseline gap-2">
                        <CardTitle className="text-lg font-bold">
                          {subjectName}
                        </CardTitle>
                        {subjectCode && (
                          <span className="text-xs font-mono text-muted-foreground font-medium">
                            ({subjectCode})
                          </span>
                        )}
                      </div>

                      {(schedule.room || schedule.notes) && (
                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          {schedule.room && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              {schedule.room}
                            </span>
                          )}
                          {schedule.notes && (
                            <span className="italic">Note: {schedule.notes}</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <Button
                        size="sm"
                        variant={existingLog?.status === 'Present' ? 'default' : 'outline'}
                        className={cn(
                          'text-xs gap-1.5',
                          existingLog?.status === 'Present' && 'bg-green-600 hover:bg-green-700 text-white'
                        )}
                        onClick={() => logAttendance(schedule.id, schedule.subjectId, 'Present', selectedDate)}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Present
                      </Button>
                      <Button
                        size="sm"
                        variant={existingLog?.status === 'Absent' ? 'default' : 'outline'}
                        className={cn(
                          'text-xs gap-1.5',
                          existingLog?.status === 'Absent' && 'bg-red-600 hover:bg-red-700 text-white'
                        )}
                        onClick={() => logAttendance(schedule.id, schedule.subjectId, 'Absent', selectedDate)}
                      >
                        <X className="w-3.5 h-3.5" />
                        Absent
                      </Button>
                      <Button
                        size="sm"
                        variant={existingLog?.status === 'Cancelled' ? 'default' : 'outline'}
                        className={cn(
                          'text-xs gap-1.5',
                          existingLog?.status === 'Cancelled' && 'bg-gray-600 hover:bg-gray-700 text-white'
                        )}
                        onClick={() => logAttendance(schedule.id, schedule.subjectId, 'Cancelled', selectedDate)}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Did Not Happen
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
