import { useState, useEffect } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  CloudUpload,
  Sparkles,
  Plus,
  ArrowRight,
  ShieldCheck,
  CalendarDays,
  Flag,
  BookOpen,
  Archive,
  Loader2,
  Clock,
  MapPin,
  CalendarCheck,
  CalendarRange,
  Award,
  TrendingUp,
  TrendingDown,
  ShieldAlert,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from 'recharts';
import { format } from 'date-fns';
import { SubjectDetail } from './SubjectDetail';
import { NewSubjectModal } from './NewSubjectModal';
import { NewSemesterModal } from './NewSemesterModal';

interface DashboardProps {
  onNavigateTab?: (tab: string) => void;
}

export function Dashboard({ onNavigateTab }: DashboardProps) {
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
    archiveSemester,
    selectedSubjectId,
    setSelectedSubjectId,
    refreshData,
    timetable,
    logs,
    serverSubjects,
  } = useAttendance();

  const [migrationStatus, setMigrationStatus] = useState<string | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [showSemesterModal, setShowSemesterModal] = useState(false);

  // If a specific subject is opened, render the drill-down view
  if (selectedSubjectId) {
    return (
      <SubjectDetail
        subjectId={selectedSubjectId}
        onBack={() => setSelectedSubjectId(null)}
        onRefreshParent={refreshData}
      />
    );
  }

  // Distinct initial loading state
  if (isLoading && semesters.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Loading your academic term and subjects...</p>
      </div>
    );
  }

  const stats = getSubjectStats();

  // Aggregate overall attendance across exact-count subjects
  const exactSubjects = stats.filter((s) => !s.isPercentageOnly && s.total > 0);
  const overallAttended = exactSubjects.reduce((sum, s) => sum + s.attended, 0);
  const overallConducted = exactSubjects.reduce((sum, s) => sum + s.total, 0);
  const overallPercentage =
    overallConducted > 0 ? (overallAttended / overallConducted) * 100 : null;

  const thresholds = stats.map((s) => s.requiredThreshold ?? 75);
  const allThresholdsIdentical = thresholds.length > 0 && thresholds.every((t) => t === thresholds[0]);
  const defaultThreshold = thresholds.length > 0 ? thresholds[0] : 75;

  const chartData = stats.map((s) => ({
    name: s.name,
    percentage: Number(s.percentage.toFixed(1)),
    status: s.status,
    requiredThreshold: s.requiredThreshold ?? 75,
    personalTarget: s.personalTarget ?? null,
  }));

  const getColor = (status: string) => {
    if (status === 'safe') return '#10b981'; // emerald-500
    if (status === 'warning') return '#f59e0b'; // amber-500
    return '#ef4444'; // rose-500
  };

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

  // Compute Risk Breakdown
  const criticalSubjects = stats.filter((s) => s.percentage < (s.requiredThreshold || 75));
  const warningSubjects = stats.filter(
    (s) =>
      s.percentage >= (s.requiredThreshold || 75) &&
      (s.percentage - (s.requiredThreshold || 75) < 5 || (s.personalTarget && s.percentage < s.personalTarget))
  );
  const safeSubjects = stats.filter(
    (s) =>
      s.percentage >= (s.requiredThreshold || 75) + 5 &&
      (!s.personalTarget || s.percentage >= s.personalTarget)
  );

  // Today's classes from timetable
  const todayDayOfWeek = new Date().getDay();
  const todaysClasses = timetable
    .filter((t) => (t.dayOfWeek ?? t.day) === todayDayOfWeek)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  // Recent 4 session logs
  const recentLogs = [...logs].sort((a, b) => b.timestamp - a.timestamp).slice(0, 4);

  return (
    <div className="space-y-8 animate-in fade-in duration-150">
      {/* Semester Controls & Visibility Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-primary" />
              {activeSemesterName || 'Current Semester'}
            </h2>
            {activeSemester && (
              <Badge
                variant="outline"
                className={
                  activeSemester.status === 'active'
                    ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px]'
                    : 'border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 text-[10px]'
                }
              >
                {activeSemester.status === 'active' ? 'Current Term' : 'Historical Term (Archived)'}
              </Badge>
            )}
          </div>
          {activeSemester && (
            <p className="text-xs text-muted-foreground">
              {activeSemester.academicYear}
              {activeSemester.institutionName && ` • ${activeSemester.institutionName}`}
              {activeSemester.startDate && activeSemester.endDate && (
                <span className="hidden sm:inline">
                  {' '}
                  ({activeSemester.startDate} to {activeSemester.endDate})
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {semesters.length > 1 && (
            <div className="flex items-center gap-1.5">
              <select
                value={activeSemesterId || ''}
                onChange={(e) => selectSemester(e.target.value)}
                className="text-xs border rounded-md px-3 py-1.5 bg-background font-medium focus:ring-1 focus:ring-primary focus:outline-none"
                aria-label="Select Semester"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.academicYear}){s.status === 'archived' ? ' [Archived]' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSemesterModal(true)}
            className="text-xs gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            New Term
          </Button>

          {activeSemesterId && activeSemester?.status === 'active' && (
            <Button
              size="sm"
              onClick={() => setShowSubjectModal(true)}
              className="text-xs gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Subject
            </Button>
          )}
        </div>
      </div>

      {/* Quick Action Navigation Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onNavigateTab && onNavigateTab('today')}
          className="justify-start gap-2 h-10 text-xs font-medium"
        >
          <CalendarCheck className="w-4 h-4 text-emerald-600" />
          <span>Mark Today's Classes</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => onNavigateTab && onNavigateTab('planner')}
          className="justify-start gap-2 h-10 text-xs font-medium"
        >
          <CalendarRange className="w-4 h-4 text-blue-600" />
          <span>Planner & Holidays</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => onNavigateTab && onNavigateTab('vault')}
          className="justify-start gap-2 h-10 text-xs font-medium"
        >
          <Award className="w-4 h-4 text-purple-600" />
          <span>Certificates Vault</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => onNavigateTab && onNavigateTab('timetable')}
          className="justify-start gap-2 h-10 text-xs font-medium"
        >
          <Clock className="w-4 h-4 text-amber-600" />
          <span>Weekly Timetable</span>
        </Button>
      </div>

      {/* Offline Migration Banner */}
      {hasLocalDataToMigrate && (
        <Card className="border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg text-blue-600 dark:text-blue-400 shrink-0">
                <CloudUpload className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-sm">Offline Attendance Data Detected</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  You have un-synced attendance logs stored locally in your browser. Sync them to your
                  account to back them up securely in PostgreSQL.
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

      {/* Risk Alert Banner (If Any Critical Subjects) */}
      {criticalSubjects.length > 0 && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 rounded-lg flex items-start justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-rose-900 dark:text-rose-200 text-sm">
                Attendance Alert: {criticalSubjects.length} {criticalSubjects.length === 1 ? 'subject' : 'subjects'}{' '}
                below required threshold
              </p>
              <p className="text-rose-700 dark:text-rose-300 mt-0.5">
                {criticalSubjects.map((s) => s.name).join(', ')} require recovery classes to reach safety.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab && onNavigateTab('planner')}
            className="border-rose-300 text-rose-700 hover:bg-rose-100 text-xs shrink-0"
          >
            Open Planner
          </Button>
        </div>
      )}

      {/* Overall Summary Card */}
      {overallPercentage !== null && (
        <Card className="bg-card border shadow-xs">
          <CardContent className="p-5 flex items-center justify-between flex-wrap gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Overall Term Attendance ({activeSemesterName})
              </div>
              <div className="flex items-baseline gap-3 mt-1">
                <span
                  className={`text-4xl font-black tracking-tight ${
                    overallPercentage >= defaultThreshold
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {overallPercentage.toFixed(1)}%
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {overallAttended} / {overallConducted} total classes
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-1 rounded border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {safeSubjects.length} Safe
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded border border-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5" /> {warningSubjects.length} Warning
                </span>
                {criticalSubjects.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-2 py-1 rounded border border-rose-200">
                    <AlertCircle className="w-3.5 h-3.5" /> {criticalSubjects.length} Critical
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Two-Column Middle Section: Attendance Chart + Today's Schedule Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Attendance Chart (2 columns) */}
        <div className="lg:col-span-2">
          {stats.length > 0 ? (
            <Card className="h-full">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base font-bold">Attendance Overview Chart</CardTitle>
                  <Badge variant="outline" className="text-xs">
                    {allThresholdsIdentical
                      ? `Required: ${defaultThreshold}%`
                      : 'Subject-Specific Thresholds'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 20, right: 20, left: 0, bottom: 5 }}>
                      <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload;
                            return (
                              <div className="bg-popover text-popover-foreground border p-2.5 rounded-lg shadow-md text-xs space-y-1">
                                <p className="font-semibold text-foreground">{data.name}</p>
                                <p className="text-muted-foreground">
                                  Attendance: <span className="font-mono font-medium text-foreground">{data.percentage}%</span>
                                </p>
                                <p className="text-muted-foreground">
                                  Required: <span className="font-mono font-medium text-foreground">{data.requiredThreshold}%</span>
                                </p>
                                {data.personalTarget && (
                                  <p className="text-muted-foreground">
                                    Personal Target: <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">{data.personalTarget}%</span>
                                  </p>
                                )}
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      {allThresholdsIdentical && (
                        <ReferenceLine
                          y={defaultThreshold}
                          stroke="#ef4444"
                          strokeDasharray="3 3"
                          label={{
                            position: 'top',
                            value: `${defaultThreshold}% Req`,
                            fill: '#ef4444',
                            fontSize: 10,
                          }}
                        />
                      )}
                      <Bar dataKey="percentage" radius={[4, 4, 0, 0]}>
                        {chartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={getColor(entry.status)} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="h-full border-dashed flex items-center justify-center p-8 text-center text-xs text-muted-foreground">
              Add subjects to visualize attendance chart.
            </Card>
          )}
        </div>

        {/* Today's Classes Snapshot (1 column) */}
        <div className="lg:col-span-1">
          <Card className="h-full flex flex-col justify-between">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-primary" /> Today's Schedule
                </CardTitle>
                <Badge variant="outline" className="text-[10px]">
                  {format(new Date(), 'EEE, MMM d')}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-2 text-xs flex-1">
              {todaysClasses.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground space-y-1">
                  <p className="font-medium text-foreground">No classes scheduled today</p>
                  <p className="text-[11px]">Check your weekly timetable or enjoy your free day.</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                  {todaysClasses.map((cls) => (
                    <div
                      key={cls.id}
                      className="p-2.5 rounded-lg border bg-muted/30 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-foreground line-clamp-1">{cls.subjectName}</p>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {cls.startTime} - {cls.endTime}
                          {cls.room && ` • ${cls.room}`}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] shrink-0 font-mono">
                        Period #{cls.periodNumber}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>

            <div className="p-3 border-t bg-muted/20">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onNavigateTab && onNavigateTab('today')}
                className="w-full text-xs justify-between text-primary font-semibold"
              >
                <span>Go to Today's Marking</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Subjects Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-lg tracking-tight">
              Subject Attendance Summaries ({activeSemesterName || 'Current'})
            </h3>
            <p className="text-xs text-muted-foreground">
              Click any subject card to inspect sessions, audit logs, and historical baselines.
            </p>
          </div>

          {activeSemesterId && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowSubjectModal(true)}
              className="text-xs gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Subject
            </Button>
          )}
        </div>

        {stats.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center p-12 text-center">
              <BookOpen className="w-10 h-10 text-muted-foreground mb-3" />
              <h4 className="font-semibold text-base mb-1">
                No Subjects in {activeSemesterName || 'this semester'}
              </h4>
              <p className="text-xs text-muted-foreground max-w-sm mb-4">
                Add your first subject to this semester to begin tracking attendance and configuring baselines.
              </p>
              {activeSemesterId && (
                <Button size="sm" onClick={() => setShowSubjectModal(true)} className="gap-1.5 text-xs">
                  <Plus className="w-3.5 h-3.5" /> Add Subject to {activeSemesterName}
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stats.map((subject) => {
              const req = subject.requiredThreshold || 75;
              const target = subject.personalTarget || req;
              const meetsReq = subject.percentage >= req;
              const meetsSafety = subject.percentage >= target;

              return (
                <Card
                  key={subject.id}
                  onClick={() => setSelectedSubjectId(subject.id)}
                  className="cursor-pointer transition-all hover:shadow-md hover:border-primary/50 group relative overflow-hidden"
                >
                  <div
                    className="h-1.5 w-full absolute top-0 left-0"
                    style={{ backgroundColor: subject.color || '#3b82f6' }}
                  />

                  <CardContent className="p-5 pt-6 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-base text-foreground truncate group-hover:text-primary transition-colors">
                          {subject.name}
                        </h4>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          {subject.code && <span className="font-mono">{subject.code}</span>}
                          <span>• Need {req}%</span>
                          {subject.personalTarget && (
                            <span className="text-emerald-600 font-medium">• Goal: {subject.personalTarget}%</span>
                          )}
                        </div>
                      </div>

                      <ArrowRight className="w-4 h-4 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                    </div>

                    <div className="flex items-baseline justify-between">
                      <div>
                        <div
                          className={`text-3xl font-black tracking-tight ${
                            meetsSafety
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : meetsReq
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {subject.percentage.toFixed(1)}%
                        </div>
                        {!subject.isPercentageOnly && (
                          <div className="text-xs text-muted-foreground mt-0.5">
                            {subject.attended} / {subject.total} classes attended
                          </div>
                        )}
                      </div>

                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          subject.confidence === 'verified'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : subject.confidence === 'estimated'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {subject.confidence === 'verified'
                          ? 'Verified'
                          : subject.isPercentageOnly
                          ? 'Percentage Only'
                          : 'Estimated'}
                      </span>
                    </div>

                    <div className="pt-2 border-t text-xs flex items-center justify-between text-muted-foreground">
                      <span className="truncate">
                        {subject.canMiss > 0 ? (
                          <span className="text-emerald-600 font-medium">
                            Can miss: {subject.canMiss} {subject.canMiss === 1 ? 'class' : 'classes'}
                          </span>
                        ) : subject.needed !== null && subject.needed > 0 ? (
                          <span className="text-rose-600 font-medium">
                            Need: {subject.needed} to reach {target}%
                          </span>
                        ) : (
                          <span>On track</span>
                        )}
                      </span>

                      <span className="text-[11px] font-semibold text-primary group-hover:underline shrink-0">
                        View Ledger →
                      </span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Attendance Activity Feed */}
      {recentLogs.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold flex items-center gap-1.5">
                <CalendarCheck className="w-4 h-4 text-primary" /> Recent Attendance Activity
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onNavigateTab && onNavigateTab('history')}
                className="text-xs text-primary font-medium"
              >
                View Full History →
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="divide-y border rounded-lg overflow-hidden text-xs">
              {recentLogs.map((log) => {
                const sub = serverSubjects.find((s) => s.id === log.subjectId);
                const subName = log.subjectName || sub?.name || log.subjectId;

                return (
                  <div key={log.id} className="p-3 flex items-center justify-between hover:bg-muted/30">
                    <div className="space-y-0.5">
                      <span className="font-semibold text-foreground">{subName}</span>
                      <p className="text-[11px] text-muted-foreground font-mono">
                        {log.date}
                        {log.periodNumber && ` (Period #${log.periodNumber})`}
                      </p>
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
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
