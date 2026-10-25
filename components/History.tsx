import { useAttendance } from '@/lib/useAttendance';
import { initialSubjects } from '@/lib/data';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { format } from 'date-fns';
import { Trash2 } from 'lucide-react';

export function History() {
  const { logs, deleteLog, subjects } = useAttendance();

  const sortedLogs = [...logs].sort((a, b) => b.timestamp - a.timestamp);

  const getSubjectName = (subjectId: string) => {
    return subjects.find((s) => s.id === subjectId)?.name || subjectId;
  };

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold tracking-tight">Attendance History</h2>
      
      {sortedLogs.length === 0 ? (
        <Card className="bg-muted/50">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <h3 className="text-xl font-semibold mb-2">No History Yet</h3>
            <p className="text-muted-foreground">Log some classes to see them here.</p>
          </CardContent>
        </Card>
      ) : (
        <ScrollArea className="h-[600px] rounded-md border p-4">
          <div className="space-y-4">
            {sortedLogs.map((log) => (
              <Card key={log.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <div className="text-sm text-muted-foreground mb-1">
                      {format(new Date(log.date), 'EEEE, MMMM do, yyyy')}
                    </div>
                    <div className="font-semibold text-lg">
                      {getSubjectName(log.subjectId)}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                          log.status === 'Present'
                            ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100'
                            : log.status === 'Absent'
                            ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100'
                            : 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-100'
                        }`}
                      >
                        {log.status === 'Cancelled' ? 'Did Not Happen' : log.status}
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-red-600"
                    onClick={() => deleteLog(log.id)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
