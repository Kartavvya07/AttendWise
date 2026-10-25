import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Calendar as CalendarIcon, Check, X, Ban, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, addDays, subDays, isToday } from 'date-fns';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';

export function Today() {
  const { logAttendance, logs, subjects, timetable } = useAttendance();
  const [selectedDate, setSelectedDate] = useState(new Date());

  const dayOfWeek = selectedDate.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  
  const todaysClasses = timetable
    .filter((schedule) => schedule.day === dayOfWeek)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const dateStr = format(selectedDate, 'yyyy-MM-dd');

  const getLogForSchedule = (scheduleId: string) => {
    return logs.find(
      (log) => log.scheduleId === scheduleId && log.date === dateStr
    );
  };

  const getSubjectName = (subjectId: string) => {
    return subjects.find((s) => s.id === subjectId)?.name || subjectId;
  };

  const markAll = (status: 'Present' | 'Absent' | 'Cancelled') => {
    todaysClasses.forEach((schedule) => {
      logAttendance(schedule.id, schedule.subjectId, status, selectedDate);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight">
          {isToday(selectedDate) ? "Today's Classes" : "Classes"}
        </h2>
        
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
                  "w-[240px] justify-start text-left font-normal",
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
        <Card className="bg-muted/50">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <div className="text-4xl mb-4">🎉</div>
            <h3 className="text-xl font-semibold mb-2">No Classes!</h3>
            <p className="text-muted-foreground">Enjoy your day off.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-muted/30 p-3 rounded-lg border gap-3">
            <span className="text-sm font-medium text-muted-foreground">Mark all classes for this day:</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="hover:bg-green-50 hover:text-green-600 dark:hover:bg-green-900 dark:hover:text-green-400" onClick={() => markAll('Present')}>
                <Check className="w-4 h-4 mr-1" /> All Present
              </Button>
              <Button size="sm" variant="outline" className="hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900 dark:hover:text-red-400" onClick={() => markAll('Absent')}>
                <X className="w-4 h-4 mr-1" /> All Absent
              </Button>
            </div>
          </div>
          <div className="grid gap-4">
            {todaysClasses.map((schedule) => {
            const existingLog = getLogForSchedule(schedule.id);
            
            return (
              <Card key={schedule.id} className={existingLog ? 'bg-muted/30' : ''}>
                <CardContent className="p-4 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-muted-foreground mb-1">
                      {schedule.startTime} - {schedule.endTime}
                    </div>
                    <CardTitle className="text-xl">
                      {getSubjectName(schedule.subjectId)}
                    </CardTitle>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <Button
                      variant={existingLog?.status === 'Present' ? 'default' : 'outline'}
                      className={existingLog?.status === 'Present' ? 'bg-green-600 hover:bg-green-700' : ''}
                      onClick={() => logAttendance(schedule.id, schedule.subjectId, 'Present', selectedDate)}
                    >
                      <Check className="w-4 h-4 mr-2" />
                      Present
                    </Button>
                    <Button
                      variant={existingLog?.status === 'Absent' ? 'default' : 'outline'}
                      className={existingLog?.status === 'Absent' ? 'bg-red-600 hover:bg-red-700' : ''}
                      onClick={() => logAttendance(schedule.id, schedule.subjectId, 'Absent', selectedDate)}
                    >
                      <X className="w-4 h-4 mr-2" />
                      Absent
                    </Button>
                    <Button
                      variant={existingLog?.status === 'Cancelled' ? 'default' : 'outline'}
                      className={existingLog?.status === 'Cancelled' ? 'bg-gray-600 hover:bg-gray-700' : ''}
                      onClick={() => logAttendance(schedule.id, schedule.subjectId, 'Cancelled', selectedDate)}
                    >
                      <Ban className="w-4 h-4 mr-2" />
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
