import { useAttendance } from '@/lib/useAttendance';
import type { AttendanceLog } from '@/lib/data';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { format } from 'date-fns';
import { Trash2, Calendar, BookOpen, Layers } from 'lucide-react';

const isUuid = (str?: string | null): boolean => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
};

export function History() {
  const { logs, deleteLog, subjects } = useAttendance();

  const sortedLogs = [...logs].sort((a, b) => b.timestamp - a.timestamp);

  const getSubjectDisplay = (log: AttendanceLog) => {
    // 1. Direct subjectName from joined API response or log
    if (log.subjectName && !isUuid(log.subjectName)) {
      return log.subjectName;
    }
    // 2. Lookup in subjects list by id
    const found = subjects.find((s) => s.id === log.subjectId);
    if (found?.name && !isUuid(found.name)) {
      return found.name;
    }
    // 3. If subjectId itself is a human-readable slug (e.g. initialSubjects 'psc-lab')
    if (log.subjectId && !isUuid(log.subjectId)) {
      return log.subjectId;
    }
    // 4. Graceful fallback for deleted or unresolvable subject IDs
    return 'Archived Subject';
  };

  const getSubjectCode = (log: AttendanceLog) => {
    if (log.subjectCode && !isUuid(log.subjectCode)) return log.subjectCode;
    const found = subjects.find((s) => s.id === log.subjectId);
    const code = (found as any)?.code;
    return code && !isUuid(code) ? code : null;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Attendance History</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            View historical class attendance logs, outcomes, and audit status.
          </p>
        </div>
      </div>

      {sortedLogs.length === 0 ? (
        <Card className="bg-muted/50 border-dashed">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <Calendar className="w-10 h-10 text-muted-foreground/60 mb-3" />
            <h3 className="text-lg font-semibold mb-1">No History Yet</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              Log your daily attendance in the Today tab or timetable to build your attendance ledger.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ScrollArea className="h-[650px] rounded-lg border p-3">
          <div className="space-y-3">
            {sortedLogs.map((log) => {
              const subjectName = getSubjectDisplay(log);
              const subjectCode = getSubjectCode(log);
              const periodNumber = log.periodNumber;

              return (
                <Card key={log.id} className="hover:border-primary/40 transition-colors shadow-xs">
                  <CardContent className="p-4 flex items-center justify-between gap-4">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {format(new Date(log.date), 'EEEE, MMMM do, yyyy')}
                        </span>
                        {periodNumber !== undefined && (
                          <span className="inline-flex items-center text-[11px] font-medium text-primary bg-primary/10 dark:bg-primary/20 px-2 py-0.5 rounded-full border border-primary/20">
                            Period {periodNumber}
                          </span>
                        )}
                        {subjectCode && (
                          <span className="inline-flex items-center text-[11px] font-mono font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border/60">
                            {subjectCode}
                          </span>
                        )}
                      </div>

                      <div className="font-semibold text-base sm:text-lg text-foreground truncate">
                        {subjectName}
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold border transition-colors ${
                            log.status === 'Present'
                              ? 'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300 border-green-200 dark:border-green-800'
                              : log.status === 'Absent'
                              ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-800'
                              : 'bg-muted text-muted-foreground border-border'
                          }`}
                        >
                          {log.status === 'Cancelled' ? 'Did Not Happen' : log.status}
                        </span>
                      </div>
                    </div>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                      title="Delete class session record"
                      onClick={() => deleteLog(log.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
