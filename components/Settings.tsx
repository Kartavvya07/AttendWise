import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { AlertTriangle, Calendar, Check, Percent, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';

export function Settings() {
  const {
    subjects,
    updateSubjectBase,
    savePercentageBaseline,
    resetAllData,
    hasLocalDataToMigrate,
    migrateLocalDataToServer,
    isLoading,
  } = useAttendance();

  const [isResetOpen, setIsResetOpen] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [percentageMode, setPercentageMode] = useState<Record<string, boolean>>({});
  const [reportedPercentages, setReportedPercentages] = useState<Record<string, number>>({});

  const handleReset = async () => {
    await resetAllData();
    setIsResetOpen(false);
  };

  const handleSaveExact = async (subjectId: string, attended: number, total: number) => {
    await updateSubjectBase(subjectId, attended, total, effectiveDate);
    setSaveFeedback(`Updated baseline for subject through ${effectiveDate}`);
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleSavePercentage = async (subjectId: string) => {
    const val = reportedPercentages[subjectId] || 75.0;
    await savePercentageBaseline(subjectId, val, effectiveDate);
    setSaveFeedback(`Saved ${val}% baseline through ${effectiveDate}`);
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  return (
    <div className="space-y-6">
      {saveFeedback && (
        <div className="flex items-center gap-2 p-3 text-sm text-green-700 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded-lg">
          <Check className="w-4 h-4 shrink-0" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {hasLocalDataToMigrate && (
        <Card className="border-blue-200 dark:border-blue-900 bg-blue-50/20">
          <CardHeader>
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-blue-700 dark:text-blue-400">
              <RefreshCw className="w-4 h-4" />
              Local Storage Migration Available
            </CardTitle>
            <CardDescription>
              Sync previous offline attendance records to your PostgreSQL account ledger.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" onClick={() => migrateLocalDataToServer()} disabled={isLoading}>
              Sync Local Records to Account
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle>Attendance Baseline Management</CardTitle>
              <CardDescription>
                Sync with your university portal through an effective horizon date to prevent double-counting.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Calendar className="w-4 h-4 text-muted-foreground" />
              <label className="text-xs text-muted-foreground font-medium">Valid Through:</label>
              <Input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-36 h-8 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {subjects.map((subject) => {
              const isPercent = percentageMode[subject.id] || false;

              return (
                <div
                  key={subject.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border rounded-lg bg-card"
                >
                  <div>
                    <div className="font-semibold text-base">{subject.name}</div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-muted-foreground font-medium">
                        Type: {subject.type}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPercentageMode((prev) => ({ ...prev, [subject.id]: !isPercent }))
                        }
                        className="text-xs text-primary hover:underline flex items-center gap-1"
                      >
                        <Percent className="w-3 h-3" />
                        {isPercent ? 'Switch to Exact Counts' : 'Portal only shows percentage?'}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {isPercent ? (
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-muted-foreground font-medium">Portal %:</label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          placeholder="78.5"
                          className="w-24 h-8 text-sm"
                          value={reportedPercentages[subject.id] ?? ''}
                          onChange={(e) =>
                            setReportedPercentages((prev) => ({
                              ...prev,
                              [subject.id]: parseFloat(e.target.value) || 0,
                            }))
                          }
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleSavePercentage(subject.id)}
                        >
                          Save
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-muted-foreground font-medium">Attended:</label>
                          <Input
                            type="number"
                            min="0"
                            className="w-20 h-8 text-sm"
                            value={subject.baseAttended}
                            onChange={(e) =>
                              updateSubjectBase(
                                subject.id,
                                parseInt(e.target.value, 10) || 0,
                                subject.baseTotal,
                                effectiveDate
                              )
                            }
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-muted-foreground font-medium">Total:</label>
                          <Input
                            type="number"
                            min="0"
                            className="w-20 h-8 text-sm"
                            value={subject.baseTotal}
                            onChange={(e) =>
                              updateSubjectBase(
                                subject.id,
                                subject.baseAttended,
                                parseInt(e.target.value, 10) || 0,
                                effectiveDate
                              )
                            }
                          />
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleSaveExact(subject.id, subject.baseAttended, subject.baseTotal)
                          }
                        >
                          Set Baseline
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="border-red-200 dark:border-red-900">
        <CardHeader>
          <CardTitle className="text-red-600 flex items-center gap-2 text-lg">
            <AlertTriangle className="w-5 h-5" />
            Reset Academic History
          </CardTitle>
          <CardDescription>
            Resets historical session counts to start fresh from today without destroying subject configurations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Dialog open={isResetOpen} onOpenChange={setIsResetOpen}>
            <DialogTrigger render={<Button variant="destructive" size="sm" />}>
              Start Fresh From Today
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Start Fresh From Today?</DialogTitle>
                <DialogDescription>
                  This will establish a new baseline from today. Past historical classes will be archived
                  and your attendance tracking will begin cleanly from 100%. Your subjects and timetable
                  configuration will be safely preserved.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsResetOpen(false)}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={handleReset}>
                  Yes, start from today
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </div>
  );
}
