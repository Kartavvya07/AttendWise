import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertCircle,
  CheckCircle,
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
import { SubjectDetail } from './SubjectDetail';
import { NewSubjectModal } from './NewSubjectModal';
import { NewSemesterModal } from './NewSemesterModal';

export function Dashboard() {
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

  const chartData = stats.map((s) => ({
    name: s.name,
    percentage: Number(s.percentage.toFixed(1)),
    status: s.status,
    threshold: s.targetPercentage || s.requiredThreshold || 75,
  }));

  const defaultThreshold = stats.length > 0 ? stats[0].targetPercentage || 75 : 75;

  const getColor = (status: string) => {
    if (status === 'safe') return '#22c55e'; // green-500
    if (status === 'warning') return '#eab308'; // yellow-500
    return '#ef4444'; // red-500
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

  const handleArchive = async () => {
    if (!activeSemesterId) return;
    if (confirm(`Archive semester "${activeSemesterName}"? It will remain accessible via the switcher.`)) {
      await archiveSemester(activeSemesterId);
    }
  };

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
          {/* Semester Switcher Dropdown */}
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

      {/* Historical Term Notice Banner */}
      {activeSemester && activeSemester.status === 'archived' && (
        <div className="p-3 bg-muted/60 border rounded-lg text-xs text-muted-foreground flex items-center justify-between">
          <span>
            You are viewing archived attendance records for <strong>{activeSemester.name}</strong>. Historical data is preserved for your reference.
          </span>
        </div>
      )}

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

      {/* Overall Summary Card */}
      {overallPercentage !== null && (
        <Card className="bg-card border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between flex-wrap gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Overall Term Attendance ({activeSemesterName})
              </div>
              <div className="flex items-baseline gap-3 mt-1">
                <span
                  className={`text-4xl font-black tracking-tight ${overallPercentage >= defaultThreshold
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                    }`}
                >
                  {overallPercentage.toFixed(1)}%
                </span>
                <span className="text-sm font-medium text-muted-foreground">
                  {overallAttended} / {overallConducted} total classes
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={
                  overallPercentage >= defaultThreshold
                    ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 dark:text-emerald-300'
                    : 'border-red-300 text-red-700 bg-red-50 dark:bg-red-950/30 dark:text-red-300'
                }
              >
                {overallPercentage >= defaultThreshold ? 'Above Threshold' : 'Below Threshold'}
              </Badge>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Attendance Chart */}
      {stats.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold">Attendance Overview Chart</CardTitle>
              <Badge variant="outline" className="text-xs">
                Target: {defaultThreshold}% Threshold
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
                    cursor={{ fill: 'transparent' }}
                    contentStyle={{
                      borderRadius: '8px',
                      border: 'none',
                      boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                    }}
                  />
                  <ReferenceLine
                    y={defaultThreshold}
                    stroke="#ef4444"
                    strokeDasharray="3 3"
                    label={{
                      position: 'top',
                      value: `${defaultThreshold}% Required`,
                      fill: '#ef4444',
                      fontSize: 11,
                    }}
                  />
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
      )}

      {/* Subjects Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-lg tracking-tight">
            Subjects ({activeSemesterName || 'Current'})
          </h3>
          <p className="text-xs text-muted-foreground">
            Click any card to inspect the subject ledger and historical baseline.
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

      {/* Enhanced Subject Cards Grid */}
      {stats.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <BookOpen className="w-10 h-10 text-muted-foreground mb-3" />
            <h4 className="font-semibold text-base mb-1">
              No Subjects in {activeSemesterName || 'this semester'}
            </h4>
            <p className="text-xs text-muted-foreground max-w-sm mb-4">
              Add your first subject to this semester to begin tracking attendance and configuring
              baselines.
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
                {/* Subject color indicator strip */}
                <div
                  className="h-1.5 w-full absolute top-0 left-0"
                  style={{ backgroundColor: subject.color || '#3b82f6' }}
                />

                <CardContent className="p-5 pt-6 space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <h4 className="font-bold text-base text-foreground truncate group-hover:text-primary transition-colors">
                          {subject.name}
                        </h4>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {subject.code && <span className="font-mono">{subject.code}</span>}
                        <span>• Need {req}%</span>
                      </div>
                    </div>

                    <ArrowRight className="w-4 h-4 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                  </div>

                  {/* Percentage & Count Display */}
                  <div className="flex items-baseline justify-between">
                    <div>
                      <div
                        className={`text-3xl font-black tracking-tight ${meetsSafety
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : meetsReq
                              ? 'text-yellow-600 dark:text-yellow-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                      >
                        {subject.percentage.toFixed(1)}%
                      </div>
                      {!subject.isPercentageOnly && (
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {subject.attended} / {subject.total} classes
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${subject.confidence === 'verified'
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
                  </div>

                  {/* Bottom Action / Status Alert */}
                  <div className="pt-2 border-t text-xs flex items-center justify-between text-muted-foreground">
                    <span className="truncate">
                      {subject.canMiss > 0 ? (
                        <span className="text-emerald-600 font-medium">
                          Can miss: {subject.canMiss} {subject.canMiss === 1 ? 'class' : 'classes'}
                        </span>
                      ) : subject.needed !== null && subject.needed > 0 ? (
                        <span className="text-red-600 font-medium">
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

                  {/* Incomplete / Baseline Warning */}
                  {subject.total === 0 && !subject.isPercentageOnly && (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/30 p-2 rounded border border-amber-200/60 dark:border-amber-900/40">
                      <Flag className="w-3 h-3 shrink-0" />
                      <span>Set baseline to enable projections</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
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
