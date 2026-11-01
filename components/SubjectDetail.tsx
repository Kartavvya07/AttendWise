import { useState, useEffect, useCallback } from 'react';
import type React from 'react';
import {
  ArrowLeft,
  Check,
  X as XIcon,
  Plus,
  Loader2,
  CalendarPlus,
  TrendingUp,
  ShieldCheck,
  AlertTriangle,
  Clock,
  History as HistoryIcon,
  Edit2,
  Ban,
  HelpCircle,
  Archive,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { BaselineModal } from './BaselineModal';
import { EditSubjectModal } from './EditSubjectModal';
import { api } from '@/src/lib/api';
import { format } from 'date-fns';

interface Props {
  subjectId: string;
  onBack: () => void;
  onRefreshParent?: () => void;
}

interface SubjectDetailData {
  subject: {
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

interface ClassSessionItem {
  id: string;
  subjectId: string;
  sessionDate: string;
  periodNumber: number;
  status: 'scheduled' | 'conducted' | 'cancelled';
  outcome: 'attended' | 'absent' | 'cancelled' | 'unknown';
  units: number;
  notes?: string;
}

const OUTCOME_META: Record<
  string,
  { label: string; badgeClass: string; icon: typeof Check }
> = {
  attended: {
    label: 'Attended',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
    icon: Check,
  },
  absent: {
    label: 'Absent',
    badgeClass: 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300',
    icon: XIcon,
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-slate-100 text-slate-600 line-through dark:bg-slate-800 dark:text-slate-400',
    icon: Ban,
  },
  unknown: {
    label: 'Unresolved',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
    icon: HelpCircle,
  },
};

const SUBJECT_COLORS = [
  '#3b82f6', '#0ea5e9', '#10b981', '#14b8a6',
  '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899',
];

export function SubjectDetail({ subjectId, onBack, onRefreshParent }: Props) {
  const [data, setData] = useState<SubjectDetailData | null>(null);
  const [sessions, setSessions] = useState<ClassSessionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showBaselineModal, setShowBaselineModal] = useState(false);
  const [isAddingSession, setIsAddingSession] = useState(false);

  // New session form
  const [newDate, setNewDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [newPeriod, setNewPeriod] = useState(1);
  const [newUnits, setNewUnits] = useState(1);
  const [newOutcome, setNewOutcome] = useState<'attended' | 'absent' | 'cancelled'>('attended');
  const [newNotes, setNewNotes] = useState('');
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

  const handleBaselineSaved = () => {
    loadData();
    if (onRefreshParent) onRefreshParent();
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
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
      alert(err.message || 'Failed to log class session');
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
  const personalTarget = subject.personalTarget ? Number(subject.personalTarget) : null;
  const effectiveTarget = personalTarget || reqThreshold;

  const meetsThreshold = currentPct >= reqThreshold;
  const meetsSafety = personalTarget ? currentPct >= personalTarget : meetsThreshold;

  // Derive color from name
  const colorIndex = Math.abs(subject.name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)) % SUBJECT_COLORS.length;
  const subjectColor = SUBJECT_COLORS[colorIndex];

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-150">
      {/* Navigation Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="gap-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="w-4 h-4" /> All Subjects
        </Button>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowEditModal(true)}
            className="gap-1.5 text-xs"
          >
            <Edit2 className="w-3.5 h-3.5" />
            Edit Subject
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowBaselineModal(true)}
            className="gap-1.5 text-xs"
          >
            <HistoryIcon className="w-3.5 h-3.5" />
            {baseline ? 'Update Baseline' : 'Set Baseline'}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleArchiveSubject}
            disabled={isArchiving}
            title="Archive this subject safely"
            className="gap-1.5 text-xs text-muted-foreground hover:text-destructive"
          >
            <Archive className="w-3.5 h-3.5" />
            Archive
          </Button>
        </div>
      </div>

      {/* Subject Header */}
      <div className="flex items-start gap-4 p-5 rounded-xl border bg-card shadow-sm">
        <div
          className="w-3.5 self-stretch rounded-full shrink-0"
          style={{ backgroundColor: subjectColor }}
        />
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-foreground truncate">
              {subject.name}
            </h1>
            {subject.code && <Badge variant="secondary">{subject.code}</Badge>}
            <Badge variant="outline">{subject.type}</Badge>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
            <span>Required Threshold: <strong>{reqThreshold}%</strong></span>
            {personalTarget && (
              <span>• Safety Target: <strong>{personalTarget}%</strong></span>
            )}
            {subject.instructor && <span>• Instructor: {subject.instructor}</span>}
            {subject.room && <span>• Room: {subject.room}</span>}
          </div>
        </div>
      </div>

      {/* Headline Metric Card */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="text-xs uppercase tracking-wider font-semibold text-muted-foreground mb-1">
                Current Attendance
              </div>
              <div className="flex items-baseline gap-3">
                <span
                  className={`text-5xl font-black tracking-tight ${
                    meetsSafety
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : meetsThreshold
                      ? 'text-yellow-600 dark:text-yellow-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {currentPct.toFixed(1)}%
                </span>
                {!isPercentageOnly && (
                  <span className="text-sm text-muted-foreground font-medium">
                    {summary.attendedUnits ?? 0} / {summary.conductedUnits ?? 0} units
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                  summary.confidence === 'verified'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : summary.confidence === 'estimated'
                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {summary.confidence === 'verified'
                  ? 'Verified Data'
                  : summary.confidence === 'estimated'
                  ? isPercentageOnly
                    ? 'Percentage Only'
                    : 'Estimated Baseline'
                  : 'Unverified Data'}
              </span>

              {isPercentageOnly && (
                <span className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Reported %, exact counts unavailable
                </span>
              )}
            </div>
          </div>

          {/* Safety Status Callout */}
          <div
            className={`mt-5 rounded-lg p-3.5 text-xs font-medium flex items-center gap-2.5 ${
              meetsSafety
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200 dark:bg-emerald-950/20 dark:text-emerald-300 dark:border-emerald-900'
                : meetsThreshold
                ? 'bg-amber-50 text-amber-900 border border-amber-200 dark:bg-amber-950/20 dark:text-amber-300 dark:border-amber-900'
                : 'bg-red-50 text-red-900 border border-red-200 dark:bg-red-950/20 dark:text-red-300 dark:border-red-900'
            }`}
          >
            {meetsSafety ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-yellow-600 shrink-0" />
            )}
            <div>
              {meetsSafety
                ? `Safe Zone: You are above your personal safety target of ${effectiveTarget}%.`
                : meetsThreshold
                ? `Caution: Above required threshold (${reqThreshold}%), but below your safety target (${personalTarget}%).`
                : `Action Required: Below ${reqThreshold}% threshold. Attend classes to return to good standing.`}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Target Projections Grid */}
      {!isPercentageOnly && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                <TrendingUp className="w-4 h-4 text-primary" /> Classes to Hit {effectiveTarget}% Target
              </div>
              <div className="text-3xl font-black text-foreground">
                {summary.neededToReachTarget === 0 ? (
                  <span className="text-emerald-600 dark:text-emerald-400">Target Satisfied</span>
                ) : summary.is100PercentImpossible ? (
                  <span className="text-red-600 dark:text-red-400 text-xl font-bold">
                    100% Mathematically Unreachable
                  </span>
                ) : summary.neededToReachTarget !== null ? (
                  `${summary.neededToReachTarget} ${summary.neededToReachTarget === 1 ? 'class' : 'classes'}`
                ) : (
                  '—'
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">
                Consecutive future classes you must attend with zero absences to achieve {effectiveTarget}%.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                <Clock className="w-4 h-4 text-primary" /> Permissible Absences (Bunk Allowance)
              </div>
              <div className="text-3xl font-black text-foreground">
                {summary.canMissWithoutDropping !== undefined ? (
                  `${summary.canMissWithoutDropping} ${summary.canMissWithoutDropping === 1 ? 'class' : 'classes'}`
                ) : (
                  '0 classes'
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">
                Maximum classes you can miss before dipping below the {reqThreshold}% requirement.
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Baseline Info Card */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Attendance Baseline Snapshot
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowBaselineModal(true)}
            className="text-xs text-primary"
          >
            {baseline ? 'Change Baseline' : 'Configure'}
          </Button>
        </CardHeader>
        <CardContent className="text-xs space-y-2">
          {baseline ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-muted/30 p-3.5 rounded-lg border">
              <div>
                <span className="text-muted-foreground block text-[11px]">Method</span>
                <span className="font-semibold capitalize text-foreground">
                  {baseline.baselineMethod.replace(/_/g, ' ')}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Valid Through</span>
                <span className="font-semibold text-foreground">{baseline.effectiveDate}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Snapshot Units</span>
                <span className="font-semibold text-foreground">
                  {baseline.attendedUnits !== null && baseline.conductedUnits !== null
                    ? `${baseline.attendedUnits} / ${baseline.conductedUnits}`
                    : baseline.reportedPercentage
                    ? `${baseline.reportedPercentage}%`
                    : 'None'}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Source</span>
                <span className="font-semibold capitalize text-foreground">
                  {baseline.sourceType.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">
              No historical baseline configured. Tracking begins from 0. If you joined mid-semester,
              set a baseline to preserve past attendance without double-counting.
            </p>
          )}

          {data.coveredHistoricalSessionsCount > 0 && (
            <p className="text-[11px] text-muted-foreground">
              Note: {data.coveredHistoricalSessionsCount} session(s) occurred on or prior to the baseline
              effective date and are preserved for audit without double-counting.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Class Ledger & Session Logging */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-bold">Class Session Ledger</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Record individual lectures, labs, and track audited corrections.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => setIsAddingSession((v) => !v)}
            className="gap-1.5 text-xs"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            {isAddingSession ? 'Close Form' : 'Record Class'}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Quick-add form */}
          {isAddingSession && (
            <form
              onSubmit={handleAddSession}
              className="p-4 bg-muted/30 border rounded-lg space-y-4 animate-in slide-in-from-top-2 duration-150"
            >
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Log New Class Session
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] font-medium block mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border bg-background"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium block mb-1">Period # *</label>
                  <input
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
                  <label className="text-[11px] font-medium block mb-1">Units (Credits) *</label>
                  <input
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
                  <label className="text-[11px] font-medium block mb-1">Outcome *</label>
                  <select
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
                <label className="text-[11px] font-medium block mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Covered Chapter 4 Binary Search Trees"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded border bg-background"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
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

          {/* Ledger table */}
          {sessions.length === 0 ? (
            <div className="text-center py-8 text-xs text-muted-foreground border rounded-lg border-dashed">
              No sessions recorded yet for this subject. Use "Record Class" or the "Today" tab to log classes.
            </div>
          ) : (
            <div className="divide-y border rounded-lg overflow-hidden bg-card">
              {sessions.map((s) => {
                const meta = OUTCOME_META[s.outcome] || OUTCOME_META.unknown;
                const isHistorical = baseline && s.sessionDate <= baseline.effectiveDate;

                return (
                  <div
                    key={s.id}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {s.sessionDate}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono">
                          Period {s.periodNumber}
                        </span>
                        <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        {s.units > 1 && (
                          <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                            {s.units} units
                          </span>
                        )}
                        {isHistorical && (
                          <span className="text-[10px] text-blue-600 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded">
                            Covered in baseline
                          </span>
                        )}
                      </div>
                      {s.notes && (
                        <p className="text-xs text-muted-foreground truncate">{s.notes}</p>
                      )}
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenCorrection(s)}
                      className="text-xs gap-1 h-7 px-2 shrink-0"
                    >
                      <Edit2 className="w-3 h-3" /> Correct
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Correction Modal */}
      {correctingSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-background border rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-sm">Correct Session Outcome</h3>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setCorrectingSession(null)}
                className="rounded-full w-6 h-6"
              >
                <XIcon className="w-3.5 h-3.5" />
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              Session: <strong>{correctingSession.sessionDate}</strong> (Period {correctingSession.periodNumber}).
              All corrections are logged to the audit history.
            </p>

            {correctionError && (
              <div className="p-2.5 text-xs bg-red-50 text-red-600 rounded border border-red-200">
                {correctionError}
              </div>
            )}

            <form onSubmit={handleSubmitCorrection} className="space-y-3">
              <div>
                <label className="text-xs font-medium block mb-1">New Outcome *</label>
                <select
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
                <label className="text-xs font-medium block mb-1">
                  Audit Reason *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Corrected proxy attendance, teacher rescheduled"
                  value={correctReason}
                  onChange={(e) => setCorrectReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded border bg-background"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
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
          </div>
        </div>
      )}

      {/* Baseline Modal */}
      <BaselineModal
        subjectId={subject.id}
        subjectName={subject.name}
        isOpen={showBaselineModal}
        onClose={() => setShowBaselineModal(false)}
        onBaselineSaved={handleBaselineSaved}
      />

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
