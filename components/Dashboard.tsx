import { useState, useEffect, useMemo, type CSSProperties } from 'react';
import { format, parseISO } from 'date-fns';
import type { CalendarEventItem } from './CalendarPlanner';
import { remainingClasses, termGuidance } from '@/lib/termGuidance';
import { useAttendance } from '@/lib/useAttendance';
import { useAuth } from '@/src/context/AuthContext';
import { api } from '@/src/lib/api';
import { DailyClasses } from './DailyClasses';
import { withCertificates, type CertificateSession } from '@/lib/certificateAttendance';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { CalendarCheck, CloudUpload, Plus, Sparkles, ArrowRight } from 'lucide-react';
import { level, levels, AttendanceSummary } from './ui/attendance';
import { NewSubjectModal } from './NewSubjectModal';
import { NewSemesterModal } from './NewSemesterModal';

interface DashboardProps {
  openAuth: (mode: 'login' | 'register') => void;
  onNavigateTab?: (tab: string) => void;
}

export function Dashboard({ onNavigateTab, openAuth }: DashboardProps) {
  const {
    getSubjectStats,
    hasLocalDataToMigrate,
    migrateLocalDataToServer,
    isLoading,
    semesters,
    activeSemester,
    activeSemesterId,
    activeSemesterName,
    selectSemester,
    setSelectedSubjectId,
    refreshData,

    logs,
    timetable,
    serverSubjects,
  } = useAttendance();

  const [migrationStatus, setMigrationStatus] = useState<string | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [showSemesterModal, setShowSemesterModal] = useState(false);

  const { user } = useAuth();
  const [points, setPoints] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    setPoints(null);
    if (user) api.get<{total: number}>('/api/vault/activity-points')
      .then(result => { if (current) setPoints(result.total); })
      .catch(() => { if (current) setPoints(null); });
    return () => { current = false; };
  }, [user?.id]);
  const [credits, setCredits] = useState<CertificateSession[]>([]);
  const [creditError, setCreditError] = useState(false);
  useEffect(() => {
    let current = true;
    setCredits([]);
    setCreditError(false);
    if (user && activeSemesterId) {
      api.get<{items: CertificateSession[]}>('/api/vault/attendance?semesterId=' + activeSemesterId)
        .then(result => { if (current) setCredits(result.items); })
        .catch(() => { if (current) setCreditError(true); });
    }
    return () => { current = false; };
  }, [activeSemesterId, user?.id, logs]);

  const cutoff = activeSemester?.lastWorkingDay;
  const [today, setToday] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [calendar, setCalendar] = useState<{id: string; events: CalendarEventItem[]} | null>(null);
  useEffect(() => {
    if (!cutoff) return;
    const tick = () => setToday(format(new Date(), 'yyyy-MM-dd'));
    tick();
    const interval = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', tick); };
  }, [cutoff]);
  useEffect(() => {
    let current = true;
    setCalendar(null);
    if (activeSemesterId && cutoff && today <= cutoff) {
      api.get<{events: CalendarEventItem[]}>('/api/calendar/events?semesterId=' + activeSemesterId)
        .then(({ events }) => { if (current && Array.isArray(events)) setCalendar({id: activeSemesterId, events}); })
        .catch(() => { if (current) setCalendar(null); });
    }
    return () => { current = false; };
  }, [activeSemesterId, cutoff, today]);
  const remaining = useMemo(() => cutoff && today <= cutoff && calendar && calendar.id === activeSemesterId
    ? remainingClasses(today, cutoff, timetable, logs, calendar.events) : null,
    [today, cutoff, calendar, activeSemesterId, timetable, logs]);

  if (isLoading && !semesters.length) return <div role="status" className="status-block">Loading attendance…</div>;
  const stats = getSubjectStats().map(s => withCertificates(s, credits)).sort((a,b) => Object.keys(levels).indexOf(level(a)) - Object.keys(levels).indexOf(level(b)) ||
    (a.percentage - a.targetPercentage) - (b.percentage - b.targetPercentage));
  const focus = stats[0];
  const currentTerm = activeSemester?.status === 'active';
  const guidance = cutoff && currentTerm ? termGuidance(today, cutoff, stats, remaining) : null;
  const openSubject = (id: string) => { setSelectedSubjectId(id); onNavigateTab?.('subjects'); };

  const handleMigration = async () => {
    setIsMigrating(true);
    setMigrationStatus(null);
    try {
      const result = await migrateLocalDataToServer();
      setMigrationStatus(result.message);
    } catch (err: any) {
      setMigrationStatus(err.message || 'Migration failed');
    } finally {
      setIsMigrating(false);
    }
  };


  // Recent 4 session logs
  const activityPoints = user && <button onClick={() => onNavigateTab?.('vault')} title="Across all certificates"
    className="inline-flex min-h-10 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium interactive-card">
    Activity points <strong className="text-lg tabular-nums text-teal-900">{points == null ? '—' : points.toLocaleString()}</strong>
    <ArrowRight className="size-4" />
  </button>;

  const recentLogs = logs.filter(log => !guidance || stats.some(s => s.id === log.subjectId)).sort((a, b) => b.timestamp - a.timestamp).slice(0, 4);

  return (
    <div className="space-y-6">
      {!user && !stats.length ? (
        <section className="panel mx-auto max-w-2xl space-y-5 sm:p-8">
          <CalendarCheck className="size-9 text-teal-800" />
          <h2 className="page-heading">Set up your attendance dashboard</h2>
          <p className="max-w-lg text-base text-muted-foreground">See which classes you need to attend and how much room you have to miss one. Start with a college export, a screenshot or manual entry.</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => openAuth('register')}>Start setup <ArrowRight /></Button>
          </div>
        </section>
      ) : (
        <header className={focus && semesters.length <= 1 ? 'sr-only' : 'page-header'}>
          <h2 className="sr-only">Dashboard</h2>
          {!focus && activityPoints}
          {semesters.length > 1 && <select aria-label="Select semester" value={activeSemesterId || ''} onChange={e => selectSemester(e.target.value)}>
            {semesters.map(s => <option key={s.id} value={s.id}>{s.name} ({s.academicYear})</option>)}
          </select>}
        </header>
      )}
      {user && !focus && !guidance && <section className="status-block">
        <h3>{currentTerm ? 'Add your first subject' : 'Start a semester'}</h3>
        <p>{currentTerm ? 'Set an attendance target and enter your class totals to see your progress.' : 'Create a term to start tracking attendance.'}</p>
        <Button onClick={() => currentTerm ? setShowSubjectModal(true) : setShowSemesterModal(true)}><Plus />{currentTerm ? 'Add Subject' : 'New Term'}</Button>
      </section>}
      {focus && currentTerm && (guidance?.ended ? (
        <details>
          <summary className="cursor-pointer py-2 font-medium text-teal-900">Review earlier classes</summary>
          <DailyClasses initialDate={cutoff ?? undefined} onTimetable={() => onNavigateTab?.('timetable')} />
        </details>
      ) : <DailyClasses onTimetable={() => onNavigateTab?.('timetable')} />)}

      {focus && <section className="panel space-y-4 sm:p-6">
        <div className="page-header">
          <h3 className="text-lg font-semibold">Attendance by subject</h3>
          <div className="flex flex-wrap items-center gap-2">
            {activityPoints}
            {currentTerm && !guidance?.ended && <Button variant="outline" onClick={() => setShowSubjectModal(true)}><Plus />Add Subject</Button>}
          </div>
        </div>
        {stats.some(s => s.pending > 0) && <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <span><span className="me-2 inline-block size-3 rounded-full bg-blue-500" />Pending certificate</span>
        </div>}
        {creditError && <p role="alert">Certificate updates unavailable. Showing recorded attendance only.</p>}
        <ul className="subject-chart">
          {stats.map((s, index) => {
            const status = level(s);
            const unknown = status === 'unknown';
            const weight = s.unitWeight || 1;
            const advice = unknown ? 'No records' : s.isPercentageOnly ? 'Add class counts'
              : s.needed == null ? 'Target out of reach'
              : s.needed > 0 ? `Attend next ${Math.ceil(s.needed / weight)}`
              : `Can miss ${Math.floor(s.canMiss / weight)}`;
            return (
              <li key={s.id}>
                <button title={s.name} onClick={() => openSubject(s.id)}>
                  <span className="chart-name wrap-anywhere">
                    {s.pending > 0 && <span role="img" aria-label="Pending certificate" className="me-1.5 inline-block size-2 rounded-full bg-blue-500" />}
                    {s.name}
                  </span>
                  <span className="chart-values tabular-nums">
                    {s.total > 0 && <span className="text-sm text-muted-foreground">{s.attended}/{s.total}</span>}
                    <strong>{unknown ? '?' : Number(s.percentage.toFixed(1)) + '%'}</strong>
                  </span>
                  <span aria-hidden="true" className="chart-track bg-muted">
                    <span className="chart-fill" style={{ animationDelay: Math.min(index, 6) * 35 + 'ms' }}>
                      <span className={levels[status].bar} style={{ flexBasis: (unknown ? 0 : s.percentage) + '%' }} />
                      {s.pending > 0 && <span className="bg-blue-500" style={{ flexBasis: (s.projected - s.percentage) + '%' }} />}
                    </span>
                    <span className="chart-target" style={{ '--target': s.targetPercentage + '%' } as CSSProperties} />
                  </span>
                  <span className="w-full wrap-anywhere text-xs font-semibold tabular-nums">{advice}</span>
                  <span className="sr-only">Target {s.targetPercentage}%</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>}

      {guidance && <section className="panel space-y-3 sm:p-6" aria-label="Semester attendance">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
          <span className="font-medium text-muted-foreground">{guidance.timing}</span>
          <Button variant="link" className="px-0" onClick={() => onNavigateTab?.('planner')}>
            {guidance.ended ? 'Change date' : guidance.date} <ArrowRight />
          </Button>
        </div>
        <h3 className="text-xl font-bold tracking-tight">{guidance.summary}</h3>
        {guidance.detail && <p className="max-w-2xl wrap-anywhere text-sm leading-relaxed">{guidance.detail}</p>}
        {guidance.note && <p className="text-sm text-muted-foreground">{guidance.note}</p>}
        {(guidance.focus || guidance.note || guidance.ended || !focus) && <div className="flex flex-wrap gap-2">
          {guidance.focus && <Button variant="outline" onClick={() => openSubject(guidance.focus!.id)}>Review subject <ArrowRight /></Button>}
          {guidance.note && <Button variant="outline" onClick={() => onNavigateTab?.('vault')}>Review certificates</Button>}
          {!focus && !guidance.ended && <Button onClick={() => setShowSubjectModal(true)}><Plus />Add Subject</Button>}
          {guidance.ended && <Button onClick={() => setShowSemesterModal(true)}><Plus />New term</Button>}
        </div>}
      </section>}
      {focus && !guidance && <section className="panel flex flex-wrap items-center justify-between gap-4 sm:p-6">
        <div className="space-y-2">
          <h3 className="text-xl font-bold">{focus.name}</h3>
          <AttendanceSummary subject={focus} />
        </div>
        <Button onClick={() => openSubject(focus.id)}>View subject <ArrowRight /></Button>
      </section>}

      {/* Offline Migration Banner */}
      {user && hasLocalDataToMigrate && (
        <Card className="border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg text-blue-600 dark:text-blue-400 shrink-0">
                <CloudUpload className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-sm">Offline Attendance Data Detected</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  These attendance records are saved in this browser. Sync them to access them on other devices.
                </p>
                {migrationStatus && (
                  <p className="text-xs font-medium text-blue-600 mt-1">{migrationStatus}</p>
                )}
              </div>
            </div>
            <Button
              size="sm"
              onClick={handleMigration}
              disabled={isMigrating || isLoading}
              className="shrink-0 gap-1.5 text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isMigrating ? 'Syncing...' : 'Sync to My Account'}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Recent Attendance Activity Feed */}
      {recentLogs.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold flex items-center gap-1.5">
                <CalendarCheck className="w-4 h-4 text-teal-800" /> Recent activity
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="divide-y text-sm">
              {recentLogs.map((log) => {
                const sub = serverSubjects.find((s) => s.id === log.subjectId);
                const subName = log.subjectName || sub?.name || log.subjectId;

                return (
                  <div key={log.id} className="p-3 flex items-center justify-between transition-colors hover:bg-muted/30">
                    <div className="space-y-0.5">
                      <span className="font-semibold text-foreground">{subName}</span>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {format(parseISO(log.date), 'd MMM yyyy')}
                        {log.periodNumber && ` (Period #${log.periodNumber})`}
                      </p>
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-xs ${
                        log.status === 'Present'
                          ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40'
                          : log.status === 'Absent'
                          ? 'border-rose-300 text-rose-700 bg-rose-50 dark:bg-rose-950/40'
                          : 'border-muted text-muted-foreground'
                      }`}
                    >
                      {log.status === 'Cancelled' ? 'Did Not Happen' : log.status}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Modals */}
      {activeSemesterId && (
        <NewSubjectModal
          isOpen={showSubjectModal}
          onClose={() => setShowSubjectModal(false)}
          onSubjectCreated={() => refreshData(activeSemesterId)}
          semesterId={activeSemesterId}
        />
      )}

      <NewSemesterModal
        isOpen={showSemesterModal}
        onClose={() => setShowSemesterModal(false)}
        onSemesterCreated={async (newSem) => {
          if (newSem?.id) {
            await selectSemester(newSem.id);
          } else {
            await refreshData();
          }
        }}
      />
    </div>
  );
}
