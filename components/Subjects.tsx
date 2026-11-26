import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  BookOpen,
  Plus,
  ArrowRight,
  Loader2,
  CalendarDays,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Filter,
} from 'lucide-react';
import { SubjectDetail } from './SubjectDetail';
import { NewSubjectModal } from './NewSubjectModal';

interface SubjectsProps {
  onNavigateTab?: (tab: string) => void;
}

export function Subjects({ onNavigateTab }: SubjectsProps) {
  const {
    getSubjectStats,
    isLoading,
    semesters,
    activeSemester,
    activeSemesterId,
    activeSemesterName,
    selectedSubjectId,
    setSelectedSubjectId,
    refreshData,
  } = useAttendance();

  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'safe' | 'warning' | 'critical'>('all');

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
        <p className="text-sm text-muted-foreground">Loading your subjects...</p>
      </div>
    );
  }

  const stats = getSubjectStats();

  const safeCount = stats.filter((s) => s.status === 'safe').length;
  const warningCount = stats.filter((s) => s.status === 'warning').length;
  const criticalCount = stats.filter((s) => s.status === 'critical').length;

  const filteredStats = stats.filter((s) => {
    if (statusFilter === 'all') return true;
    return s.status === statusFilter;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-primary" />
              Subject Attendance Summaries
            </h2>
            {activeSemesterName && (
              <Badge variant="outline" className="text-xs">
                {activeSemesterName}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Click any subject card to inspect sessions, audit logs, and historical baselines.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeSemesterId && (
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

      {/* Filter Tabs / Counters */}
      {stats.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1 mr-1">
            <Filter className="w-3 h-3" /> Filter:
          </span>
          <Button
            variant={statusFilter === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStatusFilter('all')}
            className="h-7 text-xs px-2.5"
          >
            All ({stats.length})
          </Button>
          <Button
            variant={statusFilter === 'safe' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStatusFilter('safe')}
            className={`h-7 text-xs px-2.5 ${
              statusFilter !== 'safe' ? 'text-emerald-700 dark:text-emerald-400 border-emerald-200' : ''
            }`}
          >
            <CheckCircle2 className="w-3 h-3 mr-1" /> Safe ({safeCount})
          </Button>
          <Button
            variant={statusFilter === 'warning' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStatusFilter('warning')}
            className={`h-7 text-xs px-2.5 ${
              statusFilter !== 'warning' ? 'text-amber-700 dark:text-amber-400 border-amber-200' : ''
            }`}
          >
            <AlertTriangle className="w-3 h-3 mr-1" /> Warning ({warningCount})
          </Button>
          {criticalCount > 0 && (
            <Button
              variant={statusFilter === 'critical' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setStatusFilter('critical')}
              className={`h-7 text-xs px-2.5 ${
                statusFilter !== 'critical' ? 'text-rose-700 dark:text-rose-400 border-rose-200' : ''
              }`}
            >
              <AlertCircle className="w-3 h-3 mr-1" /> Critical ({criticalCount})
            </Button>
          )}
        </div>
      )}

      {/* Subjects Grid */}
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
      ) : filteredStats.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center p-8 text-center text-xs text-muted-foreground">
            No subjects match the selected filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStats.map((subject) => {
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

      {/* Add Subject Modal */}
      {activeSemesterId && (
        <NewSubjectModal
          isOpen={showSubjectModal}
          onClose={() => setShowSubjectModal(false)}
          onSubjectCreated={() => refreshData(activeSemesterId)}
          semesterId={activeSemesterId}
        />
      )}
    </div>
  );
}
