import { format, parseISO } from 'date-fns';
import { ProfileIcon } from '@/components/ui/profile-icon';
import { AttendanceCheck } from './AttendanceCheck';
import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { useAuth } from '@/src/context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
  RefreshCw,
  User,
  CalendarDays,
  Plus,
  Archive,
  LogOut,
} from 'lucide-react';
import { BaselineModal } from './BaselineModal';
import { NewSemesterModal } from './NewSemesterModal';

export function Settings({ onSubjects }: { onSubjects: () => void }) {
  const { user, logout } = useAuth();
  const {
    semesters,
    activeSemester,
    serverSubjects,
    activeSemesterId,
    selectSemester,
    archiveSemester,
    resetAllData,
    hasLocalDataToMigrate,
    migrateLocalDataToServer,
    isLoading,
    refreshData,
  } = useAttendance();

  const [baselineId, setBaselineId] = useState('');
  const subjects = serverSubjects.filter(subject => subject.semesterId === activeSemesterId);
  const baselineSubject = subjects.find(subject => subject.id === baselineId);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isNewSemesterOpen, setIsNewSemesterOpen] = useState(false);

  const handleReset = async () => {
    await resetAllData();
    setIsResetOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* 1. Profile & Account Settings */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <div className="size-9 shrink-0 rounded-full bg-secondary text-teal-900 flex items-center justify-center font-bold text-sm">
                <ProfileIcon />
              </div>
              <div className="min-w-0 wrap-anywhere">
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
                className="text-xs text-muted-foreground hover:text-rose-800 gap-1.5"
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
              Offline records
            </CardTitle>
            <CardDescription className="text-xs">
              Saved on this device only.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" onClick={() => migrateLocalDataToServer()} disabled={isLoading} className="text-xs">
              Sync to account
            </Button>
          </CardContent>
        </Card>
      )}

      {/* 2. Semester Management */}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-primary" />
              Semesters
            </CardTitle>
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
          {!semesters.length ? <p className="text-sm text-muted-foreground">No semesters yet</p> : (
          <div className="divide-y border rounded-lg overflow-hidden text-xs">
            {semesters.map((sem) => {
              const isActive = sem.id === activeSemesterId;
              const isArchived = sem.status === 'archived';

              return (
                <div
                  key={sem.id}
                  className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    isActive ? 'bg-secondary/50' : 'hover:bg-muted/30'
                  }`}
                >
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-foreground">{sem.name}</span>
                      <Badge
                        variant={isActive ? 'default' : 'outline'}
                        className={`text-xs ${
                          isActive
                            ? 'bg-secondary text-teal-900'
                            : isArchived
                            ? 'text-muted-foreground'
                            : ''
                        }`}
                      >
                        {isActive ? 'Selected' : isArchived ? 'Archived' : 'Available'}
                      </Badge>
                      <span className="tabular-nums text-muted-foreground text-xs">({sem.academicYear})</span>
                    </div>

                    <p className="text-muted-foreground text-xs">
                      {sem.institutionName && `${sem.institutionName} • `}
                      {format(parseISO(sem.startDate), 'd MMM yyyy')} to {format(parseISO(sem.endDate), 'd MMM yyyy')}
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
                        View semester
                      </Button>
                    )}

                    {!isArchived && sem.id !== activeSemesterId && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => { if (window.confirm(`Archive ${sem.name}? Your attendance records will be preserved.`)) archiveSemester(sem.id); }}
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
          )}
        </CardContent>
      </Card>

      {user && activeSemester && (
        <Card>
          <CardHeader><CardTitle>Attendance checks</CardTitle></CardHeader>
          <CardContent key={activeSemester.id + activeSemester.nextCheckpoint}>
            <AttendanceCheck term={activeSemester} />
          </CardContent>
        </Card>
      )}
      {user && activeSemesterId && (
        <Card>
          <CardHeader>
            <CardTitle>Attendance baseline</CardTitle>
          </CardHeader>
          <CardContent>
            {!subjects.length && <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">No subjects yet</p>
              <Button variant="outline" size="sm" onClick={onSubjects}>View subjects</Button>
            </div>}
            <ul className="divide-y">
              {subjects.map(subject => (
                <li key={subject.id} className="flex items-center justify-between gap-3 py-1">
                  <span className="wrap-anywhere text-sm font-medium">{subject.name}</span>
                  <Button variant="ghost" aria-label={`Edit baseline for ${subject.name}`}
                    onClick={() => setBaselineId(subject.id)}>Edit baseline</Button>
                </li>
              ))}
            </ul>
          </CardContent>
          {baselineSubject && (
            <BaselineModal subjectId={baselineSubject.id} subjectName={baselineSubject.name}
              isOpen onClose={() => setBaselineId('')} onBaselineSaved={() => refreshData()} />
          )}
        </Card>
      )}

      {/* Academic history reset */}
      <Card className="mt-8 border-t-2 border-rose-200">
        <CardHeader>
          <CardTitle className="text-rose-800 flex items-center gap-2 text-base">
            <AlertTriangle className="w-4 h-4" />
            Reset Academic History
          </CardTitle>
          <CardDescription className="text-xs">
            Resets counts. Keeps subjects.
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
    </div>
  );
}
