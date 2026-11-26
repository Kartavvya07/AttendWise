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
    refreshData,
    timetable,
    logs,
    serverSubjects,
  } = useAttendance();

  const [migrationStatus, setMigrationStatus] = useState<string | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [showSemesterModal, setShowSemesterModal] = useState(false);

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
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onNavigateTab && onNavigateTab('subjects')}
          className="justify-start gap-2 h-10 text-xs font-medium"
        >
          <BookOpen className="w-4 h-4 text-primary" />
          <span>Subject Summaries</span>
        </Button>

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

            {onNavigateTab && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigateTab('subjects')}
                className="text-xs gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>View All Subjects</span>
                <ArrowRight className="w-3 h-3" />
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Attendance Chart */}
      <div>
        {stats.length > 0 ? (
          <Card>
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
              <div className="h-[260px] w-full">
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
          <Card className="border-dashed flex items-center justify-center p-8 text-center text-xs text-muted-foreground">
            Add subjects to visualize attendance chart.
          </Card>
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
