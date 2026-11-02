import { useState } from 'react';
import type React from 'react';
import { useAttendance } from '@/lib/useAttendance';
import type { AttendanceLog } from '@/lib/data';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { format } from 'date-fns';
import {
  Trash2,
  Calendar,
  BookOpen,
  Layers,
  Edit2,
  Check,
  X,
  Ban,
  Filter,
  ShieldCheck,
  Info,
  Loader2,
} from 'lucide-react';
import { api } from '@/src/lib/api';

const isUuid = (str?: string | null): boolean => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
};

export function History() {
  const { logs, deleteLog, subjects, serverSubjects, refreshData } = useAttendance();

  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');

  // Correction Modal State
  const [isCorrectModalOpen, setIsCorrectModalOpen] = useState(false);
  const [correctingLog, setCorrectingLog] = useState<AttendanceLog | null>(null);
  const [newOutcome, setNewOutcome] = useState<'attended' | 'absent' | 'cancelled'>('attended');
  const [correctionReason, setCorrectionReason] = useState('Manual correction via attendance history');
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const allSubjects = serverSubjects.length > 0 ? serverSubjects : subjects;

  const getSubjectDisplay = (log: AttendanceLog) => {
    if (log.subjectName && !isUuid(log.subjectName)) return log.subjectName;
    const found = allSubjects.find((s) => s.id === log.subjectId);
    if (found?.name && !isUuid(found.name)) return found.name;
    if (log.subjectId && !isUuid(log.subjectId)) return log.subjectId;
    return 'Archived Subject';
  };

  const getSubjectCode = (log: AttendanceLog) => {
    if (log.subjectCode && !isUuid(log.subjectCode)) return log.subjectCode;
    const found = allSubjects.find((s) => s.id === log.subjectId);
    const code = (found as any)?.code;
    return code && !isUuid(code) ? code : null;
  };

  // Filter logs
  const filteredLogs = logs
    .filter((log) => {
      if (selectedSubjectFilter !== 'all' && log.subjectId !== selectedSubjectFilter) {
        return false;
      }
      if (selectedStatusFilter !== 'all' && log.status !== selectedStatusFilter) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  // Open Correction Modal
  const openCorrection = (log: AttendanceLog) => {
    setCorrectingLog(log);
    const initialOutcome =
      log.status === 'Present' ? 'attended' : log.status === 'Absent' ? 'absent' : 'cancelled';
    setNewOutcome(initialOutcome);
    setCorrectionReason('Manual correction via attendance history');
    setCorrectionError(null);
    setIsCorrectModalOpen(true);
  };

  // Handle Correction Submission
  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingLog) return;
    setIsSubmittingCorrection(true);
    setCorrectionError(null);

    try {
      // If log has a valid UUID (server session), call backend /api/sessions/:id/correct
      if (isUuid(correctingLog.id)) {
        await api.post(`/api/sessions/${correctingLog.id}/correct`, {
          outcome: newOutcome,
          status: newOutcome === 'cancelled' ? 'cancelled' : 'conducted',
          reason: correctionReason.trim() || undefined,
        });
        await refreshData();
      } else {
        // Local log update fallback
        const updatedStatus =
          newOutcome === 'attended' ? 'Present' : newOutcome === 'absent' ? 'Absent' : 'Cancelled';
        correctingLog.status = updatedStatus;
        await refreshData();
      }

      setIsCorrectModalOpen(false);
      setCorrectingLog(null);
    } catch (err: any) {
      setCorrectionError(err.message || 'Failed to submit attendance correction');
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header and Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Attendance History & Corrections</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Official recorded attendance ledger with immutable audit trail and historical correction controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Subject Filter */}
          <select
            value={selectedSubjectFilter}
            onChange={(e) => setSelectedSubjectFilter(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
          >
            <option value="all">All Subjects</option>
            {allSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
          >
            <option value="all">All Outcomes</option>
            <option value="Present">Present (Attended)</option>
            <option value="Absent">Absent</option>
            <option value="Cancelled">Did Not Happen</option>
          </select>
        </div>
      </div>

      {/* Demarcation Banner */}
      <div className="p-3 bg-muted/40 border rounded-lg text-xs text-muted-foreground flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Official Ledger:</strong> These {filteredLogs.length} entries represent verified conducted sessions.
            Modifications require an audit reason.
          </span>
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <Card className="bg-muted/30 border-dashed">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <Calendar className="w-10 h-10 text-muted-foreground/60 mb-3" />
            <h3 className="text-lg font-semibold mb-1">No Attendance Records Found</h3>
            <p className="text-xs text-muted-foreground max-w-sm">
              {logs.length > 0
                ? 'No sessions match your selected filter criteria. Try resetting the filters.'
                : 'Log attendance for your classes in the Today or Timetable tab to build your verified record.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <ScrollArea className="h-[600px] rounded-lg border p-3">
          <div className="space-y-2.5">
            {filteredLogs.map((log) => {
              const subjectName = getSubjectDisplay(log);
              const subjectCode = getSubjectCode(log);
              const periodNumber = log.periodNumber;

              return (
                <Card key={log.id} className="hover:border-primary/40 transition-colors shadow-xs">
                  <CardContent className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-muted-foreground flex items-center gap-1 font-mono">
                          <Calendar className="w-3.5 h-3.5" />
                          {format(new Date(log.date), 'EEEE, MMM d, yyyy')}
                        </span>
                        {periodNumber !== undefined && (
                          <span className="inline-flex items-center text-[10px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">
                            Period #{periodNumber}
                          </span>
                        )}
                        {subjectCode && (
                          <span className="inline-flex items-center text-[10px] font-mono font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border">
                            {subjectCode}
                          </span>
                        )}
                      </div>

                      <div className="font-semibold text-base text-foreground truncate">
                        {subjectName}
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                            log.status === 'Present'
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : log.status === 'Absent'
                              ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-muted text-muted-foreground border-border'
                          }`}
                        >
                          {log.status === 'Cancelled' ? 'Did Not Happen' : log.status}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openCorrection(log)}
                        className="h-8 text-xs gap-1"
                        title="Edit attendance status with audit reason"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Correct</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-rose-600 h-8 w-8"
                        title="Delete class session record"
                        onClick={() => deleteLog(log.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </ScrollArea>
      )}

      {/* MODAL: EDIT / CORRECT ATTENDANCE OUTCOME */}
      <Dialog open={isCorrectModalOpen} onOpenChange={setIsCorrectModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Correct Attendance Record</DialogTitle>
            <DialogDescription>
              Update the recorded attendance outcome for this session. An immutable audit trail entry will be recorded.
            </DialogDescription>
          </DialogHeader>

          {correctingLog && (
            <form onSubmit={handleSaveCorrection} className="space-y-4 py-2 text-xs">
              <div className="bg-muted/40 p-2.5 rounded-lg border space-y-1">
                <p className="font-semibold text-sm text-foreground">{getSubjectDisplay(correctingLog)}</p>
                <p className="text-muted-foreground font-mono">
                  {format(new Date(correctingLog.date), 'EEEE, MMMM d, yyyy')}
                  {correctingLog.periodNumber && ` (Period #${correctingLog.periodNumber})`}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-foreground">Updated Outcome *</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewOutcome('attended')}
                    className={`p-2 rounded-lg border text-center font-medium transition-all ${
                      newOutcome === 'attended'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-muted/40 text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    Present
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewOutcome('absent')}
                    className={`p-2 rounded-lg border text-center font-medium transition-all ${
                      newOutcome === 'absent'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-muted/40 text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    Absent
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewOutcome('cancelled')}
                    className={`p-2 rounded-lg border text-center font-medium transition-all ${
                      newOutcome === 'cancelled'
                        ? 'bg-gray-700 text-white border-gray-700 shadow-xs'
                        : 'bg-muted/40 text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    Did Not Happen
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-foreground">Reason for Correction</label>
                <Input
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="e.g. Marked absent by mistake, attended on time"
                  className="text-xs"
                />
              </div>

              {correctionError && (
                <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded border border-rose-200">
                  {correctionError}
                </p>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setIsCorrectModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isSubmittingCorrection} className="gap-1.5">
                  {isSubmittingCorrection && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Correction
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
