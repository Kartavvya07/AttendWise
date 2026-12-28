import { useAttendance } from '@/lib/useAttendance';
import { SubjectAccent } from './ui/attendance';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { SubjectBudget } from './SubjectBudget';
import type { BudgetEstimates } from '@/lib/semesterBudget';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useInView } from 'motion/react';
import type React from 'react';
import {
  ArrowLeft,
  Plus,
  Loader2,
  CalendarPlus,
  AlertTriangle,
  History as HistoryIcon,
  Edit2,
  Archive,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

import { EditSubjectModal } from './EditSubjectModal';
import { api } from '@/src/lib/api';
import { format, parseISO } from 'date-fns';

interface Props {
  subjectId: string;
  onBack: () => void;
  onRefreshParent?: () => void;
}

export interface SubjectDetailData {
  classCounts?: { attended: number; total: number };
  subject: BudgetEstimates & {
    id: string;
    semesterId: string;
    name: string;
    code?: string;
    type: string;
    requiredThreshold: string;
    personalTarget?: string;
    unitWeight: number;
    instructor?: string;
    room?: string;
  };
  baseline: {
    id: string;
    baselineMethod: string;
    effectiveDate: string;
    attendedUnits?: number;
    conductedUnits?: number;
    reportedPercentage?: string;
    sourceType: string;
    confidenceLevel: string;
    notes?: string;
  } | null;
  summary: {
    attendedUnits?: number;
    conductedUnits?: number;
    currentPercentage?: number;
    reportedPercentage?: number;
    targetPercentage: number;
    isSatisfied: boolean;
    status: 'safe' | 'warning' | 'danger';
    neededToReachTarget?: number | null;
    is100PercentImpossible?: boolean;
    canMissWithoutDropping?: number;
    confidence: 'verified' | 'estimated' | 'unverified';
    hasUnresolvedSessions?: boolean;
    warnings?: string[];
    warning?: string;
  };
  activeSessionsCount: number;
  coveredHistoricalSessionsCount: number;
}

export interface ClassSessionItem {
  id: string;
  subjectId: string;
  sessionDate: string;
  periodNumber: number;
  status: 'scheduled' | 'conducted' | 'cancelled';
  outcome: 'attended' | 'absent' | 'cancelled' | 'unknown';
  units: number;
  notes?: string;
}

const historyGroups = [
  { outcome: 'attended', title: 'Classes attended', tone: 'text-emerald-800' },
  { outcome: 'absent', title: 'Absent classes', tone: 'text-rose-800' },
  { outcome: 'cancelled', title: 'Cancelled classes', tone: 'text-muted-foreground' },
  { outcome: 'unknown', title: 'Unresolved classes', tone: 'text-muted-foreground' },
] as const;

function RollingPercentage({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref);

  return (
    <span ref={ref} className="attendance-number" data-visible={visible}>
      <span className="sr-only">{value}%</span>
      <span aria-hidden="true">
        {Array.from(value, (digit, index) => digit === '.' ? digit : (
          <span key={index} className="attendance-digit">
            <span className="invisible">{digit}</span>
            <span className="attendance-reel" style={{ animationDelay: index * 40 + 'ms' }}>
              {Array.from({ length: 7 }, (_, step) => (
                <span key={step}>{(Number(digit) + step + 4) % 10}</span>
              ))}
            </span>
          </span>
        ))}%
      </span>
    </span>
  );
}

export function SubjectDetail({ subjectId, onBack, onRefreshParent }: Props) {
  const { activeSemester } = useAttendance();
  const cutoff = activeSemester?.lastWorkingDay;
  const [data, setData] = useState<SubjectDetailData | null>(null);
  const [sessions, setSessions] = useState<ClassSessionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);


  const [isAddingSession, setIsAddingSession] = useState(false);

  // New session form
  const today = format(new Date(), 'yyyy-MM-dd');
  const lastAllowed = cutoff && cutoff < today ? cutoff : today;
  const [newDate, setNewDate] = useState(lastAllowed);
  const [newPeriod, setNewPeriod] = useState(1);
  const [newUnits, setNewUnits] = useState(1);
  const [newOutcome, setNewOutcome] = useState<'attended' | 'absent' | 'cancelled'>('attended');
  const [newNotes, setNewNotes] = useState('');
  const [recordError, setRecordError] = useState('');
  const [isSubmittingSession, setIsSubmittingSession] = useState(false);

  // Correction modal state
  const [correctingSession, setCorrectingSession] = useState<ClassSessionItem | null>(null);
  const [correctOutcome, setCorrectOutcome] = useState<'attended' | 'absent' | 'cancelled' | 'unknown'>('attended');
  const [correctReason, setCorrectReason] = useState('');
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  // Subject Edit and Archival state
  const [showEditModal, setShowEditModal] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);

  const handleArchiveSubject = async () => {
    if (!data) return;
    const confirmArchive = window.confirm(
      `Archive "${data.subject.name}"?\n\nThis is safe and non-destructive. All historical attendance records and class sessions are preserved and remain viewable in your History ledger.`
    );
    if (!confirmArchive) return;

    setIsArchiving(true);
    try {
      await api.delete(`/api/subjects/${data.subject.id}`);
      if (onRefreshParent) onRefreshParent();
      onBack();
    } catch (err: any) {
      alert(err.message || 'Failed to archive subject');
      setIsArchiving(false);
    }
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [statsRes, sessionsRes] = await Promise.all([
        api.get<SubjectDetailData>(`/api/subjects/${subjectId}/stats`),
        api.get<{ sessions: ClassSessionItem[] }>(`/api/sessions?subjectId=${subjectId}`),
      ]);
      setData(statsRes);
      setSessions(sessionsRes.sessions || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load subject details');
    } finally {
      setIsLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecordError('');
    setIsSubmittingSession(true);
    try {
      await api.post('/api/sessions', {
        subjectId,
        sessionDate: newDate,
        periodNumber: newPeriod,
        units: newUnits,
        outcome: newOutcome,
        status: newOutcome === 'cancelled' ? 'cancelled' : 'conducted',
        notes: newNotes.trim() || undefined,
      });
      setIsAddingSession(false);
      setNewNotes('');
      loadData();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setRecordError(err.message || 'Could not record the class. Check the date and try again.');
    } finally {
      setIsSubmittingSession(false);
    }
  };

  const handleOpenCorrection = (session: ClassSessionItem) => {
    setCorrectingSession(session);
    setCorrectOutcome(session.outcome);
    setCorrectReason('');
    setCorrectionError(null);
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingSession) return;
    if (correctReason.trim().length < 3) {
      setCorrectionError('Please provide an audit reason (at least 3 characters).');
      return;
    }

    setIsSubmittingCorrection(true);
    setCorrectionError(null);
    try {
      await api.post(`/api/sessions/${correctingSession.id}/correct`, {
        outcome: correctOutcome,
        status: correctOutcome === 'cancelled' ? 'cancelled' : 'conducted',
        reason: correctReason.trim(),
      });
      setCorrectingSession(null);
      loadData();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setCorrectionError(err.message || 'Failed to record session correction');
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Loading subject details & ledger...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4 max-w-xl mx-auto py-10">
        <Button variant="ghost" size="sm" onClick={onBack} className="gap-2 text-xs">
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Button>
        <div className="p-6 text-center border rounded-xl bg-destructive/10 text-destructive space-y-3">
          <AlertTriangle className="w-8 h-8 mx-auto" />
          <h3 className="font-bold text-base">Error Loading Subject</h3>
          <p className="text-xs text-muted-foreground">{error || 'Subject not found'}</p>
          <Button size="sm" variant="outline" onClick={loadData}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const { subject, baseline, summary } = data;
  const isPercentageOnly = baseline?.baselineMethod === 'percentage_only';
  const currentPct = isPercentageOnly
    ? summary.reportedPercentage ?? 0
    : summary.currentPercentage ?? 0;
  const reqThreshold = Number(subject.requiredThreshold);
  const classWeight = Math.max(1, subject.unitWeight || 1);
  const allowedClasses = Math.floor((summary.canMissWithoutDropping ?? 0) / classWeight);
  const hasCounts = Boolean(summary.conductedUnits) && !isPercentageOnly;
  const recovery = Math.ceil((summary.neededToReachTarget ?? 0) / classWeight);
  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-150">
      <div className="space-y-3">
        <Button variant="link" className="px-0" onClick={onBack}><ArrowLeft />All Subjects</Button>
        <div className="page-header">
          <div className="min-w-0 space-y-1">
            <h2 className="page-heading"><SubjectAccent id={subject.id} />{subject.name}</h2>
            <p className="wrap-anywhere text-muted-foreground">{subject.type}</p>
            <p className="text-sm">Required {reqThreshold}%</p>
          </div>
          <Button onClick={() => { setRecordError(''); setNewUnits(classWeight); setIsAddingSession(true); }}><CalendarPlus />Record Class</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setShowEditModal(true)}><Edit2 />Edit Subject</Button>
          <Button variant="ghost" onClick={handleArchiveSubject} disabled={isArchiving}><Archive />Archive</Button>
        </div>
      </div>
      <Dialog open={isAddingSession} onOpenChange={setIsAddingSession}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Record class · {subject.name}</DialogTitle></DialogHeader>
          {recordError && <p role="alert" className="text-rose-800">{recordError}</p>}
          {isAddingSession && (
            <form
              onSubmit={handleAddSession}
              className="space-y-4"
            >
              <div className="field-grid">
                <div>
                  <label htmlFor="SubjectDetail-field-0" className="text-xs font-medium block mb-1">Date *</label>
                  <input id="SubjectDetail-field-0"
                    type="date" max={lastAllowed}
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border bg-background"
                  />
                </div>
                <div>
                  <label htmlFor="SubjectDetail-field-1" className="text-xs font-medium block mb-1">Period # *</label>
                  <input id="SubjectDetail-field-1"
                    type="number"
                    min="1"
                    max="20"
                    required
                    value={newPeriod}
                    onChange={(e) => setNewPeriod(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs rounded border bg-background"
                  />
                </div>
                <div>
                  <label htmlFor="SubjectDetail-field-2" className="text-xs font-medium block mb-1">Units (Credits) *</label>
                  <input id="SubjectDetail-field-2"
                    type="number"
                    min="1"
                    max="5"
                    required
                    value={newUnits}
                    onChange={(e) => setNewUnits(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs rounded border bg-background"
                  />
                </div>
                <div>
                  <label htmlFor="SubjectDetail-field-3" className="text-xs font-medium block mb-1">Outcome *</label>
                  <select id="SubjectDetail-field-3"
                    value={newOutcome}
                    onChange={(e) => setNewOutcome(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border bg-background"
                  >
                    <option value="attended">Attended (Present)</option>
                    <option value="absent">Absent</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="SubjectDetail-field-4" className="text-xs font-medium block mb-1">Notes (Optional)</label>
                <input id="SubjectDetail-field-4"
                  type="text"
                  placeholder="e.g. Covered Chapter 4 Binary Search Trees"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded border bg-background"
                />
              </div>
              <div className="form-actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAddingSession(false)}
                  disabled={isSubmittingSession}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmittingSession}
                  className="text-xs gap-1.5"
                >
                  {isSubmittingSession && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Session
                </Button>
              </div>
            </form>
          )}

        </DialogContent>
      </Dialog>

      <Card>
        <CardContent className="grid gap-4 sm:px-6 md:grid-cols-[1.1fr_1fr] md:gap-x-6">
          <div className="min-w-0 self-center">
            <h3 className="font-semibold text-muted-foreground">Current attendance</h3>
            <div className="my-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {hasCounts || isPercentageOnly ? (
                <span key={subjectId} className="font-display text-[clamp(3rem,15vw,4.5rem)] leading-none font-bold tracking-tight tabular-nums">
                  <RollingPercentage value={currentPct.toFixed(1)} />
                </span>
              ) : <span className="text-xl font-semibold">No records</span>}
              {hasCounts && <span className="tabular-nums text-muted-foreground">{summary.attendedUnits} / {summary.conductedUnits} units</span>}
            </div>
            {hasCounts && <p className="text-sm text-muted-foreground">
              {currentPct < reqThreshold
                ? recovery ? `Attend ${recovery} consecutive ${recovery === 1 ? 'class' : 'classes'} to reach ${reqThreshold}%.`
                  : 'You are below the current attendance requirement.'
                : `${reqThreshold}% target · ${allowedClasses} ${allowedClasses === 1 ? 'skip' : 'skips'} before falling below target`}
            </p>}
          </div>
          {activeSemester && activeSemester.id === subject.semesterId && (
            <SubjectBudget term={activeSemester} data={data} sessions={sessions} reload={loadData} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Class history</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-x-3 gap-y-6 px-3 sm:gap-x-8 sm:px-6">
          {historyGroups.map(({ outcome, title, tone }) => {
            const rows = sessions.filter(session => session.outcome === outcome);
            if (!rows.length && outcome !== 'attended' && outcome !== 'absent') return null;
            return (
              <table key={outcome} aria-label={title} className="w-full table-fixed self-start text-left text-xs sm:text-sm">
                <thead>
                  <tr>
                    <th scope="col" className={'border-b pb-2 font-semibold ' + tone}>{title} <span className="ms-1 tabular-nums">({rows.length})</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {!rows.length && <tr><td className="py-3 text-muted-foreground">None recorded</td></tr>}
                  {rows.map((session, index) => {
                    const date = format(parseISO(session.sessionDate), 'dd/MM/yyyy');
                    return (
                      <tr key={session.id}>
                        <td className="p-0">
                          <button type="button" onClick={() => handleOpenCorrection(session)}
                            aria-label={`Correct ${outcome} class on ${date}, entry ${index + 1}`}
                            className="flex min-h-11 w-full items-center justify-between gap-1 rounded-sm py-2 text-left hover:bg-muted sm:px-2">
                            <time dateTime={session.sessionDate}>{date}</time>
                            <Edit2 aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            );
          })}
        </CardContent>
      </Card>

      {/* Correction Modal */}
      {correctingSession && (
        <Dialog open onOpenChange={open => { if (!open) setCorrectingSession(null); }}>
          <DialogContent>
            <DialogHeader><DialogTitle>Correct session outcome</DialogTitle></DialogHeader>
            <p className="text-xs text-muted-foreground">
              Session: <strong>{format(parseISO(correctingSession.sessionDate), 'dd/MM/yyyy')}</strong>.
              All corrections are logged to the audit history.
            </p>

            {correctingSession.notes && <p className="wrap-anywhere text-sm">{correctingSession.notes}</p>}
            {correctingSession.units > 1 && <p className="text-sm">{correctingSession.units} units</p>}
            {correctionError && (
              <div role="alert" className="p-2.5 text-xs bg-red-50 text-red-600 rounded border border-red-200">
                {correctionError}
              </div>
            )}

            <form onSubmit={handleSubmitCorrection} className="space-y-3">
              <div>
                <label htmlFor="SubjectDetail-field-5" className="text-xs font-medium block mb-1">New Outcome *</label>
                <select id="SubjectDetail-field-5"
                  value={correctOutcome}
                  onChange={(e) => setCorrectOutcome(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs rounded border bg-background"
                >
                  <option value="attended">Attended (Present)</option>
                  <option value="absent">Absent</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="unknown">Unresolved</option>
                </select>
              </div>

              <div>
                <label htmlFor="SubjectDetail-field-6" className="text-xs font-medium block mb-1">
                  Audit Reason *
                </label>
                <input id="SubjectDetail-field-6"
                  type="text"
                  required
                  placeholder="e.g. Corrected proxy attendance, teacher rescheduled"
                  value={correctReason}
                  onChange={(e) => setCorrectReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded border bg-background"
                />
              </div>

              <div className="form-actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCorrectingSession(null)}
                  disabled={isSubmittingCorrection}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isSubmittingCorrection} className="gap-1.5">
                  {isSubmittingCorrection && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Audited Correction
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Subject Modal */}
      {showEditModal && data && (
        <EditSubjectModal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          onSubjectUpdated={() => {
            loadData();
            if (onRefreshParent) onRefreshParent();
          }}
          subject={data.subject}
        />
      )}
    </div>
  );
}
