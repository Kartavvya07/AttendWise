import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { useAuth } from '@/src/context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  AlertTriangle,
  Calendar,
  Check,
  Percent,
  RefreshCw,
  User,
  BookOpen,
  CalendarDays,
  Plus,
  Archive,
  Edit2,
  Trash2,
  Sliders,
  ShieldCheck,
  LogOut,
  Target,
} from 'lucide-react';
import { format } from 'date-fns';
import { EditSubjectModal } from './EditSubjectModal';
import { NewSemesterModal } from './NewSemesterModal';
import { NewSubjectModal } from './NewSubjectModal';
import { api } from '@/src/lib/api';

export function Settings() {
  const { user, logout } = useAuth();
  const {
    subjects,
    serverSubjects,
    semesters,
    activeSemester,
    activeSemesterId,
    activeSemesterName,
    selectSemester,
    archiveSemester,
    updateSubjectBase,
    savePercentageBaseline,
    resetAllData,
    hasLocalDataToMigrate,
    migrateLocalDataToServer,
    isLoading,
    refreshData,
  } = useAttendance();

  const [isResetOpen, setIsResetOpen] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [percentageMode, setPercentageMode] = useState<Record<string, boolean>>({});
  const [reportedPercentages, setReportedPercentages] = useState<Record<string, number>>({});

  // Modals
  const [editingSubject, setEditingSubject] = useState<any | null>(null);
  const [isNewSemesterOpen, setIsNewSemesterOpen] = useState(false);
  const [isNewSubjectOpen, setIsNewSubjectOpen] = useState(false);
  const [includeArchivedSubjects, setIncludeArchivedSubjects] = useState(false);

  const allSubjects = serverSubjects.length > 0 ? serverSubjects : subjects;
  const displayedSubjects = includeArchivedSubjects
    ? allSubjects
    : allSubjects.filter((s) => !s.isArchived);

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

  const handleArchiveSubject = async (subjectId: string) => {
    try {
      await api.delete(`/api/subjects/${subjectId}`);
      if (activeSemesterId) {
        await refreshData(activeSemesterId);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to archive subject');
    }
  };

  const handleUnarchiveSubject = async (subjectId: string) => {
    try {
      await api.patch(`/api/subjects/${subjectId}/unarchive`);
      if (activeSemesterId) {
        await refreshData(activeSemesterId);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to unarchive subject');
    }
  };

  return (
    <div className="space-y-6">
      {saveFeedback && (
        <div className="flex items-center gap-2 p-3 text-xs text-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg">
          <Check className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {/* 1. Profile & Account Settings */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                {user ? user.displayName.charAt(0).toUpperCase() : 'U'}
              </div>
              <div>
                <CardTitle className="text-base font-semibold">
                  {user ? user.displayName : 'Guest User'}
                </CardTitle>
                <CardDescription className="text-xs">
                  {user ? user.email : 'Local offline storage session'}
                </CardDescription>
              </div>
            </div>

            {user && (
              <Button
                variant="outline"
                size="sm"
                onClick={logout}
                className="text-xs text-muted-foreground hover:text-rose-600 gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* Local Storage Sync Banner */}
      {hasLocalDataToMigrate && (
        <Card className="border-blue-200 dark:border-blue-900 bg-blue-50/20">
          <CardHeader>
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-blue-700 dark:text-blue-400">
              <RefreshCw className="w-4 h-4" />
              Local Storage Migration Available
            </CardTitle>
            <CardDescription className="text-xs">
              Sync previous offline attendance records to your PostgreSQL account ledger.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" onClick={() => migrateLocalDataToServer()} disabled={isLoading} className="text-xs">
              Sync Local Records to Account
            </Button>
          </CardContent>
        </Card>
      )}

      {/* 2. Semester Management */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-primary" />
              Academic Term & Semester Management
            </CardTitle>
            <CardDescription className="text-xs">
              Manage academic semesters and switch between active or historical terms.
            </CardDescription>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsNewSemesterOpen(true)}
            className="gap-1.5 text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> New Term
          </Button>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="divide-y border rounded-lg overflow-hidden text-xs">
            {semesters.map((sem) => {
              const isActive = sem.id === activeSemesterId;
              const isArchived = sem.status === 'archived';

              return (
                <div
                  key={sem.id}
                  className={`p-3.5 flex items-center justify-between ${
                    isActive ? 'bg-primary/5' : 'hover:bg-muted/30'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground">{sem.name}</span>
                      <Badge
                        variant={isActive ? 'default' : 'outline'}
                        className={`text-[10px] ${
                          isActive
                            ? 'bg-emerald-600 hover:bg-emerald-600'
                            : isArchived
                            ? 'text-muted-foreground'
                            : ''
                        }`}
                      >
                        {isActive ? 'Current Active' : isArchived ? 'Archived' : 'Available'}
                      </Badge>
                      <span className="font-mono text-muted-foreground text-xs">({sem.academicYear})</span>
                    </div>

                    <p className="text-muted-foreground text-[11px]">
                      {sem.institutionName && `${sem.institutionName} • `}
                      {sem.startDate} to {sem.endDate}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isActive && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => selectSemester(sem.id)}
                        className="h-8 text-xs"
                      >
                        Set Active
                      </Button>
                    )}

                    {!isArchived && sem.id !== activeSemesterId && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => archiveSemester(sem.id)}
                        className="h-8 text-xs text-muted-foreground hover:text-amber-600"
                        title="Archive semester"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 3. Subject Configuration & Attendance Thresholds */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary" />
              Subject Configuration & Attendance Thresholds
            </CardTitle>
            <CardDescription className="text-xs">
              Configure required institutional thresholds, personal attendance targets, and subject details.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIncludeArchivedSubjects(!includeArchivedSubjects)}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            >
              {includeArchivedSubjects ? 'Hide Archived' : 'Show Archived'}
            </button>

            {activeSemesterId && (
              <Button
                size="sm"
                onClick={() => setIsNewSubjectOpen(true)}
                className="gap-1.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5" /> Add Subject
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="divide-y border rounded-lg overflow-hidden text-xs">
            {displayedSubjects.map((sub: any) => {
              const reqThreshold = Number(sub.requiredThreshold) || 75.0;
              const pTarget = sub.personalTarget ? Number(sub.personalTarget) : null;
              const isArchived = Boolean(sub.isArchived);

              return (
                <div
                  key={sub.id}
                  className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isArchived ? 'bg-muted/40 opacity-70' : 'hover:bg-muted/20'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground">{sub.name}</span>
                      {sub.code && (
                        <span className="font-mono text-[11px] bg-muted px-1.5 py-0.5 rounded border">
                          {sub.code}
                        </span>
                      )}
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {sub.type}
                      </Badge>
                      {isArchived && (
                        <Badge variant="secondary" className="text-[10px]">
                          Archived
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span>
                        Required Threshold:{' '}
                        <strong className="text-foreground font-mono">{reqThreshold}%</strong>
                      </span>
                      {pTarget && (
                        <span>
                          Personal Target:{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400 font-mono">
                            {pTarget}%
                          </strong>
                        </span>
                      )}
                      {sub.instructor && <span>Instructor: {sub.instructor}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingSubject(sub)}
                      className="h-8 text-xs gap-1"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </Button>

                    {isArchived ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleUnarchiveSubject(sub.id)}
                        className="h-8 text-xs gap-1"
                      >
                        Unarchive
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleArchiveSubject(sub.id)}
                        className="h-8 text-xs text-muted-foreground hover:text-amber-600"
                        title="Archive subject"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 4. Attendance Baseline Management */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold">Attendance Baseline Management</CardTitle>
              <CardDescription className="text-xs">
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
          <div className="space-y-3">
            {subjects.map((subject) => {
              const isPercent = percentageMode[subject.id] || false;

              return (
                <div
                  key={subject.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 border rounded-lg bg-card text-xs"
                >
                  <div>
                    <div className="font-semibold text-sm">{subject.name}</div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[11px] text-muted-foreground">Type: {subject.type}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPercentageMode((prev) => ({ ...prev, [subject.id]: !isPercent }))
                        }
                        className="text-[11px] text-primary hover:underline flex items-center gap-1"
                      >
                        <Percent className="w-3 h-3" />
                        {isPercent ? 'Switch to Exact Counts' : 'Portal shows percentage only?'}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isPercent ? (
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-muted-foreground">Portal %:</label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          placeholder="78.5"
                          className="w-24 h-8 text-xs"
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
                          className="h-8 text-xs"
                        >
                          Save
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5">
                          <label className="text-xs text-muted-foreground">Attended:</label>
                          <Input
                            type="number"
                            min="0"
                            className="w-16 h-8 text-xs"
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
                        <div className="flex items-center gap-1.5">
                          <label className="text-xs text-muted-foreground">Total:</label>
                          <Input
                            type="number"
                            min="0"
                            className="w-16 h-8 text-xs"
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
                          className="h-8 text-xs"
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

      {/* 5. Start Fresh / Baseline Reset */}
      <Card className="border-rose-200 dark:border-rose-950/60 bg-rose-50/10">
        <CardHeader>
          <CardTitle className="text-rose-600 flex items-center gap-2 text-base">
            <AlertTriangle className="w-4 h-4" />
            Reset Academic History
          </CardTitle>
          <CardDescription className="text-xs">
            Resets historical session counts to start fresh from today without destroying subject configurations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Dialog open={isResetOpen} onOpenChange={setIsResetOpen}>
            <DialogTrigger render={<Button variant="destructive" size="sm" className="text-xs" />}>
              Start Fresh From Today
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Start Fresh From Today?</DialogTitle>
                <DialogDescription>
                  This will establish a new baseline from today. Past historical classes will be archived and
                  your attendance tracking will begin cleanly from 100%. Your subjects and timetable configuration
                  will be safely preserved.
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

      {/* Modals */}
      {editingSubject && (
        <EditSubjectModal
          isOpen={Boolean(editingSubject)}
          onClose={() => setEditingSubject(null)}
          onSubjectUpdated={async () => {
            setEditingSubject(null);
            if (activeSemesterId) {
              await refreshData(activeSemesterId);
            }
          }}
          subject={editingSubject}
        />
      )}

      <NewSemesterModal
        isOpen={isNewSemesterOpen}
        onClose={() => setIsNewSemesterOpen(false)}
        onSemesterCreated={async (newSem) => {
          setIsNewSemesterOpen(false);
          if (newSem?.id) {
            await selectSemester(newSem.id);
          } else {
            await refreshData();
          }
        }}
      />

      {activeSemesterId && (
        <NewSubjectModal
          isOpen={isNewSubjectOpen}
          onClose={() => setIsNewSubjectOpen(false)}
          onSubjectCreated={async () => {
            setIsNewSubjectOpen(false);
            await refreshData(activeSemesterId);
          }}
          semesterId={activeSemesterId}
        />
      )}
    </div>
  );
}
