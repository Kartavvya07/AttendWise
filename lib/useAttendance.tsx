import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import {
  AttendanceLog,
  AttendanceStatus,
  initialSubjects,
  Subject as LocalSubject,
  ClassSchedule,
  timetable as initialTimetable,
} from './data';
import { format } from 'date-fns';
import { api } from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';

export interface SubjectStats {
  id: string;
  name: string;
  type: string;
  code?: string;
  requiredThreshold: number;
  personalTarget?: number;
  unitWeight: number;
  attended: number;
  total: number;
  percentage: number;
  targetPercentage: number;
  needed: number | null;
  canMiss: number;
  status: 'safe' | 'warning' | 'danger';
  confidence: 'verified' | 'estimated' | 'unverified';
  warnings: string[];
  isPercentageOnly?: boolean;
  color?: string;
}

export interface ServerSubject {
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
  isArchived: boolean;
}

export interface ServerSemester {
  id: string;
  institutionName?: string;
  academicYear: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'upcoming' | 'archived';
  createdAt?: string;
}

export interface ServerSession {
  id: string;
  subjectId: string;
  subjectName?: string | null;
  subjectCode?: string | null;
  subjectType?: string | null;
  sessionDate: string;
  periodNumber: number;
  startTime?: string | null;
  endTime?: string | null;
  status: 'scheduled' | 'conducted' | 'cancelled';
  outcome: 'attended' | 'absent' | 'cancelled' | 'unknown';
  units: number;
  notes?: string | null;
}

export interface ServerTimetableEntry {
  id: string;
  semesterId: string;
  subjectId: string;
  subjectName?: string;
  subjectCode?: string;
  subjectType?: string;
  day: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room?: string | null;
  sessionType: 'Theory' | 'Lab' | 'Tutorial' | 'Seminar';
  periodNumber: number;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

interface AttendanceContextType {
  logs: AttendanceLog[];
  subjects: LocalSubject[];
  serverSubjects: ServerSubject[];
  semesters: ServerSemester[];
  activeSemester: ServerSemester | null;
  timetable: ServerTimetableEntry[];
  isLoading: boolean;
  hasLocalDataToMigrate: boolean;
  activeSemesterId: string | null;
  activeSemesterName: string | null;
  selectedSubjectId: string | null;
  setSelectedSubjectId: (id: string | null) => void;
  selectSemester: (semesterId: string) => Promise<void>;
  archiveSemester: (semesterId: string) => Promise<void>;
  createTimetableEntry: (entry: {
    semesterId: string;
    subjectId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    room?: string | null;
    sessionType?: 'Theory' | 'Lab' | 'Tutorial' | 'Seminar';
    periodNumber?: number;
    notes?: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
  updateTimetableEntry: (
    id: string,
    entry: {
      semesterId?: string;
      subjectId?: string;
      dayOfWeek?: number;
      startTime?: string;
      endTime?: string;
      room?: string | null;
      sessionType?: 'Theory' | 'Lab' | 'Tutorial' | 'Seminar';
      periodNumber?: number;
      notes?: string | null;
    }
  ) => Promise<{ success: boolean; error?: string }>;
  deleteTimetableEntry: (id: string) => Promise<{ success: boolean; error?: string }>;
  logAttendance: (
    scheduleId: string,
    subjectId: string,
    status: AttendanceStatus,
    date?: Date
  ) => Promise<void>;
  deleteLog: (id: string) => Promise<void>;
  createSubject: (payload: {
    semesterId: string;
    name: string;
    code?: string;
    type?: string;
    requiredThreshold?: number;
    personalTarget?: number;
    unitWeight?: number;
    instructor?: string;
    room?: string;
  }) => Promise<{ success: boolean; subject?: ServerSubject; error?: string }>;
  updateSubject: (
    id: string,
    updates: {
      name?: string;
      code?: string | null;
      type?: string;
      requiredThreshold?: number;
      personalTarget?: number | null;
      unitWeight?: number;
      instructor?: string | null;
      room?: string | null;
    }
  ) => Promise<{ success: boolean; subject?: ServerSubject; error?: string }>;
  archiveSubject: (id: string) => Promise<{ success: boolean; error?: string }>;
  getSubjectStats: () => SubjectStats[];
  updateSubjectBase: (
    subjectId: string,
    attended: number,
    total: number,
    effectiveDate?: string
  ) => Promise<void>;
  savePercentageBaseline: (
    subjectId: string,
    reportedPercentage: number,
    effectiveDate?: string
  ) => Promise<void>;
  resetAllData: () => Promise<void>;
  migrateLocalDataToServer: () => Promise<{ success: boolean; message: string }>;
  refreshData: (targetSemesterId?: string) => Promise<void>;
}

const AttendanceContext = createContext<AttendanceContextType | null>(null);

export function AttendanceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  // Local/Offline state fallbacks
  const [localLogs, setLocalLogs] = useState<AttendanceLog[]>(() => {
    const saved = localStorage.getItem('attendance_logs');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const [localSubjects, setLocalSubjects] = useState<LocalSubject[]>(() => {
    const saved = localStorage.getItem('attendance_subjects');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return initialSubjects;
      }
    }
    return initialSubjects;
  });

  const [localTimetable, setLocalTimetable] = useState<ServerTimetableEntry[]>(() => {
    const saved = localStorage.getItem('attendance_timetable');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return initialTimetable.map((t) => ({
          ...t,
          semesterId: 'local-sem',
          dayOfWeek: t.day,
          sessionType: 'Theory' as const,
          periodNumber: parseInt(t.id.split('-')[1] || '1', 10),
        }));
      }
    }
    return initialTimetable.map((t) => ({
      ...t,
      semesterId: 'local-sem',
      dayOfWeek: t.day,
      sessionType: 'Theory' as const,
      periodNumber: parseInt(t.id.split('-')[1] || '1', 10),
    }));
  });

  const [serverTimetable, setServerTimetable] = useState<ServerTimetableEntry[]>([]);

  // Server-synced state
  const [serverSubjects, setServerSubjects] = useState<ServerSubject[]>([]);
  const [serverStats, setServerStats] = useState<SubjectStats[]>([]);
  const [serverSessions, setServerSessions] = useState<ServerSession[]>([]);
  const [semesters, setSemesters] = useState<ServerSemester[]>([]);
  const [activeSemester, setActiveSemester] = useState<ServerSemester | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeSemesterId, setActiveSemesterId] = useState<string | null>(null);
  const [activeSemesterName, setActiveSemesterName] = useState<string | null>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);

  // Check if un-migrated local storage data exists
  const hasLocalDataToMigrate =
    Boolean(user) &&
    (localLogs.length > 0 ||
      Boolean(localStorage.getItem('attendance_subjects')) ||
      Boolean(localStorage.getItem('attendance_logs')));

  // Persist local state for preview/offline mode
  useEffect(() => {
    if (!user) {
      localStorage.setItem('attendance_logs', JSON.stringify(localLogs));
      localStorage.setItem('attendance_subjects', JSON.stringify(localSubjects));
      localStorage.setItem('attendance_timetable', JSON.stringify(localTimetable));
    }
  }, [localLogs, localSubjects, localTimetable, user]);

  /**
   * Refreshes server-backed data (semesters, subjects for selected semester, and computed stats)
   */
  const refreshData = useCallback(async (targetSemesterId?: string) => {
    if (!user) {
      setServerSubjects([]);
      setServerStats([]);
      setServerSessions([]);
      setServerTimetable([]);
      setSemesters([]);
      setActiveSemester(null);
      setActiveSemesterId(null);
      setActiveSemesterName(null);
      return;
    }

    setIsLoading(true);
    try {
      // 1. Fetch user's semesters
      const semRes = await api.get<{ semesters: ServerSemester[] }>('/api/semesters');
      const allSemesters = semRes.semesters || [];
      setSemesters(allSemesters);

      // Determine which semester to fetch
      const activeFromList = allSemesters.find((s) => s.status === 'active') || allSemesters[0];
      const targetId = targetSemesterId || activeSemesterId || activeFromList?.id;

      // 2. Fetch overview from server for target semester
      const overviewUrl = targetId
        ? `/api/attendance/overview?semesterId=${targetId}`
        : '/api/attendance/overview';
      const overviewRes = await api.get<{
        activeSemester: ServerSemester | null;
        overview: Array<{
          subject: ServerSubject;
          summary: any;
        }>;
      }>(overviewUrl);

      if (overviewRes.activeSemester) {
        setActiveSemester(overviewRes.activeSemester);
        setActiveSemesterId(overviewRes.activeSemester.id);
        setActiveSemesterName(overviewRes.activeSemester.name);
      } else {
        setActiveSemester(null);
        setActiveSemesterId(null);
        setActiveSemesterName(null);
      }

      // Populate authoritative stats from overview
      mapOverviewToStats(overviewRes.overview);

      // Also ensure all active subjects for target semester are loaded (including newly created ones without sessions)
      if (targetId) {
        try {
          const subjectsRes = await api.get<{ subjects: ServerSubject[] }>(`/api/subjects?semesterId=${targetId}`);
          if (subjectsRes.subjects) {
            setServerSubjects(subjectsRes.subjects);
          }
        } catch (e) {
          // Ignore if subjects endpoint fails
        }
      }

      // 3. Fetch recent sessions
      const sessionsRes = await api.get<{ sessions: ServerSession[] }>('/api/sessions');
      setServerSessions(sessionsRes.sessions);

      // 4. Fetch timetable for target semester
      if (targetId) {
        const ttRes = await api.get<{ timetable: any[] }>(`/api/timetable?semesterId=${targetId}`);
        const mappedTimetable: ServerTimetableEntry[] = (ttRes.timetable || []).map((t) => ({
          ...t,
          day: t.dayOfWeek,
        }));
        setServerTimetable(mappedTimetable);
      } else {
        setServerTimetable([]);
      }
    } catch (err) {
      console.error('Error refreshing server attendance data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user, activeSemesterId]);

  const selectSemester = async (semesterId: string) => {
    setActiveSemesterId(semesterId);
    await refreshData(semesterId);
  };

  const archiveSemester = async (semesterId: string) => {
    await api.patch(`/api/semesters/${semesterId}`, { status: 'archived' });
    await refreshData();
  };

  function mapOverviewToStats(overview: Array<{ subject: ServerSubject; summary: any }>) {
    const subjs: ServerSubject[] = [];
    const stats: SubjectStats[] = [];
    const palette = ['#3b82f6', '#0ea5e9', '#10b981', '#14b8a6', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899'];

    overview.forEach(({ subject, summary }) => {
      subjs.push(subject);
      const isPercentageOnly = summary.confidence === 'estimated' && summary.reportedPercentage !== undefined;
      const colorIndex = Math.abs(subject.name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)) % palette.length;

      stats.push({
        id: subject.id,
        name: subject.name,
        type: subject.type,
        code: subject.code,
        requiredThreshold: Number(subject.requiredThreshold),
        personalTarget: subject.personalTarget ? Number(subject.personalTarget) : undefined,
        unitWeight: subject.unitWeight,
        attended: isPercentageOnly ? 0 : summary.attendedUnits || 0,
        total: isPercentageOnly ? 0 : summary.conductedUnits || 0,
        percentage: isPercentageOnly ? summary.reportedPercentage : summary.currentPercentage,
        targetPercentage: summary.targetPercentage,
        needed: isPercentageOnly ? null : summary.neededToReachTarget,
        canMiss: isPercentageOnly ? 0 : summary.canMissWithoutDropping || 0,
        status: summary.status,
        confidence: summary.confidence,
        warnings: summary.warnings || (summary.warning ? [summary.warning] : []),
        isPercentageOnly,
        color: palette[colorIndex],
      });
    });

    setServerSubjects(subjs);
    setServerStats(stats);
  }

  // Refresh data when user logs in or changes
  useEffect(() => {
    refreshData();
  }, [refreshData]);

  /**
   * Records or updates attendance for a class session.
   */
  const logAttendance = async (
    scheduleId: string,
    subjectId: string,
    status: AttendanceStatus,
    date: Date = new Date()
  ) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const prevLocalLogs = localLogs;
    const prevServerSessions = serverSessions;

    // 1. Update local state immediately for instant responsive UI feedback
    setLocalLogs((prev) => {
      const existingIndex = prev.findIndex(
        (log) => log.scheduleId === scheduleId && log.date === dateStr
      );
      const newLog: AttendanceLog = {
        id: existingIndex >= 0 ? prev[existingIndex].id : crypto.randomUUID(),
        date: dateStr,
        scheduleId,
        subjectId,
        status,
        timestamp: Date.now(),
      };
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = newLog;
        return updated;
      }
      return [...prev, newLog];
    });

    // 2. If authenticated, persist to server ledger with optimistic update and rollback
    if (user) {
      // Map local subjectId (e.g. 'phy-theory') to server subjectId if necessary
      const matchedServerSubject = serverSubjects.find(
        (s) =>
          s.id === subjectId ||
          s.name.toLowerCase() === subjectId.toLowerCase() ||
          s.code?.toLowerCase() === subjectId.toLowerCase()
      );

      const targetSubjectId = matchedServerSubject ? matchedServerSubject.id : subjectId;

      // Map status to server outcome
      let outcome: 'attended' | 'absent' | 'cancelled' = 'attended';
      let sessionStatus: 'conducted' | 'cancelled' = 'conducted';

      if (status === 'Absent') {
        outcome = 'absent';
      } else if (status === 'Cancelled') {
        outcome = 'cancelled';
        sessionStatus = 'cancelled';
      }

      // Determine period slot from timetable entry or scheduleId
      const matchingEntry =
        serverTimetable.find((t) => t.id === scheduleId) ||
        localTimetable.find((t) => t.id === scheduleId);
      const periodMatch = scheduleId.match(/-(\d+)$/);
      const periodNumber =
        matchingEntry?.periodNumber || (periodMatch ? parseInt(periodMatch[1], 10) : 1);

      // Optimistically update serverSessions
      setServerSessions((prev) => {
        const idx = prev.findIndex(
          (s) =>
            s.subjectId === targetSubjectId &&
            s.sessionDate === dateStr &&
            s.periodNumber === periodNumber
        );
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            outcome,
            status: sessionStatus,
          };
          return updated;
        }
        const optimisticSession: ServerSession = {
          id: crypto.randomUUID(),
          subjectId: targetSubjectId,
          subjectName: matchedServerSubject?.name,
          subjectCode: matchedServerSubject?.code,
          subjectType: matchedServerSubject?.type,
          sessionDate: dateStr,
          periodNumber,
          startTime: matchingEntry?.startTime,
          endTime: matchingEntry?.endTime,
          status: sessionStatus,
          outcome,
          units: matchedServerSubject?.unitWeight || 1,
        };
        return [optimisticSession, ...prev];
      });

      try {
        await api.post('/api/sessions', {
          subjectId: targetSubjectId,
          sessionDate: dateStr,
          periodNumber,
          startTime: matchingEntry?.startTime,
          endTime: matchingEntry?.endTime,
          status: sessionStatus,
          outcome,
        });

        // Refresh authoritative server stats
        await refreshData();
      } catch (err) {
        console.error('Failed to persist session to server, rolling back optimistic state:', err);
        // Roll back state on failure
        setLocalLogs(prevLocalLogs);
        setServerSessions(prevServerSessions);
        throw err;
      }
    }
  };

  /**
   * Timetable CRUD operations
   */
  const createTimetableEntry = async (entry: {
    semesterId: string;
    subjectId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    room?: string | null;
    sessionType?: 'Theory' | 'Lab' | 'Tutorial' | 'Seminar';
    periodNumber?: number;
    notes?: string | null;
  }) => {
    if (user) {
      try {
        let finalSubjectId = entry.subjectId;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.subjectId);
        if (!isUuid) {
          const matched = serverSubjects.find(
            (s) =>
              s.id === entry.subjectId ||
              s.name.toLowerCase() === entry.subjectId.toLowerCase() ||
              (s.code && s.code.toLowerCase() === entry.subjectId.toLowerCase()) ||
              entry.subjectId.toLowerCase().includes(s.name.toLowerCase()) ||
              s.name.toLowerCase().includes(entry.subjectId.toLowerCase())
          );
          if (matched) {
            finalSubjectId = matched.id;
          } else {
            return {
              success: false,
              error: 'Selected subject is invalid or does not exist in this semester.',
            };
          }
        }

        await api.post('/api/timetable', { ...entry, subjectId: finalSubjectId });
        await refreshData(entry.semesterId);
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err.message || 'Failed to create timetable entry' };
      }
    } else {
      const newEntry: ServerTimetableEntry = {
        id: crypto.randomUUID(),
        ...entry,
        day: entry.dayOfWeek,
        sessionType: entry.sessionType || 'Theory',
        periodNumber: entry.periodNumber || 1,
      };
      setLocalTimetable((prev) => [...prev, newEntry]);
      return { success: true };
    }
  };

  const updateTimetableEntry = async (
    id: string,
    entry: {
      semesterId?: string;
      subjectId?: string;
      dayOfWeek?: number;
      startTime?: string;
      endTime?: string;
      room?: string | null;
      sessionType?: 'Theory' | 'Lab' | 'Tutorial' | 'Seminar';
      periodNumber?: number;
      notes?: string | null;
    }
  ) => {
    if (user) {
      try {
        let payload = { ...entry };
        if (entry.subjectId) {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.subjectId);
          if (!isUuid) {
            const matched = serverSubjects.find(
              (s) =>
                s.id === entry.subjectId ||
                s.name.toLowerCase() === entry.subjectId.toLowerCase() ||
                (s.code && s.code.toLowerCase() === entry.subjectId.toLowerCase()) ||
                entry.subjectId.toLowerCase().includes(s.name.toLowerCase()) ||
                s.name.toLowerCase().includes(entry.subjectId.toLowerCase())
            );
            if (matched) {
              payload.subjectId = matched.id;
            } else {
              return {
                success: false,
                error: 'Selected subject is invalid or does not exist in this semester.',
              };
            }
          }
        }
        await api.put(`/api/timetable/${id}`, payload);
        await refreshData(entry.semesterId || activeSemesterId || undefined);
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err.message || 'Failed to update timetable entry' };
      }
    } else {
      setLocalTimetable((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...entry, day: entry.dayOfWeek ?? t.day } : t))
      );
      return { success: true };
    }
  };

  const deleteTimetableEntry = async (id: string) => {
    if (user) {
      try {
        await api.delete(`/api/timetable/${id}`);
        await refreshData(activeSemesterId || undefined);
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err.message || 'Failed to delete timetable entry' };
      }
    } else {
      setLocalTimetable((prev) => prev.filter((t) => t.id !== id));
      return { success: true };
    }
  };

  /**
   * Deletes a log entry.
   */
  const deleteLog = async (id: string) => {
    setLocalLogs((prev) => prev.filter((log) => log.id !== id));
    if (user) {
      try {
        await api.delete(`/api/sessions/${id}`);
        await refreshData(activeSemesterId || undefined);
      } catch (err) {
        console.error('Failed to delete session:', err);
      }
    }
  };

  /**
   * Updates baseline for a subject on the server.
   */
  const updateSubjectBase = async (
    subjectId: string,
    attended: number,
    total: number,
    effectiveDate: string = format(new Date(), 'yyyy-MM-dd')
  ) => {
    // Update local state
    setLocalSubjects((prev) =>
      prev.map((s) => (s.id === subjectId ? { ...s, baseAttended: attended, baseTotal: total } : s))
    );

    // If authenticated, persist baseline to server
    if (user) {
      try {
        const matchedServerSubject = serverSubjects.find(
          (s) => s.id === subjectId || s.name.toLowerCase() === subjectId.toLowerCase()
        );
        const targetId = matchedServerSubject ? matchedServerSubject.id : subjectId;

        await api.post(`/api/subjects/${targetId}/baselines`, {
          baselineMethod: 'exact_counts',
          effectiveDate,
          attendedUnits: attended,
          conductedUnits: total,
          sourceType: 'manual_entry',
          confidenceLevel: 'verified',
        });

        await refreshData();
      } catch (err) {
        console.error('Failed to update baseline on server:', err);
      }
    }
  };

  /**
   * Saves a percentage-only baseline.
   */
  const savePercentageBaseline = async (
    subjectId: string,
    reportedPercentage: number,
    effectiveDate: string = format(new Date(), 'yyyy-MM-dd')
  ) => {
    if (user) {
      const matched = serverSubjects.find(
        (s) => s.id === subjectId || s.name.toLowerCase() === subjectId.toLowerCase()
      );
      const targetId = matched ? matched.id : subjectId;

      await api.post(`/api/subjects/${targetId}/baselines`, {
        baselineMethod: 'percentage_only',
        effectiveDate,
        reportedPercentage,
        sourceType: 'portal_import',
        confidenceLevel: 'estimated',
      });

      await refreshData();
    }
  };

  /**
   * Resets data cleanly without destroying subject configuration.
   */
  const resetAllData = async () => {
    setLocalLogs([]);
    setLocalSubjects((prev) => prev.map((s) => ({ ...s, baseAttended: 0, baseTotal: 0 })));

    if (user && serverSubjects.length > 0) {
      const todayStr = format(new Date(), 'yyyy-MM-dd');
      for (const subj of serverSubjects) {
        try {
          await api.post(`/api/subjects/${subj.id}/baselines`, {
            baselineMethod: 'start_from_today',
            effectiveDate: todayStr,
            notes: 'User requested reset to start from today',
          });
        } catch (err) {
          console.error(`Error resetting subject ${subj.id}:`, err);
        }
      }
      await refreshData();
    }
  };

  /**
   * One-time non-destructive migration of existing localStorage data to the server account.
   */
  const migrateLocalDataToServer = async (): Promise<{ success: boolean; message: string }> => {
    if (!user) {
      return { success: false, message: 'You must be signed in to sync local data.' };
    }

    try {
      setIsLoading(true);
      let migratedLogsCount = 0;

      // 1. Ensure active semester exists
      let semesterId = activeSemesterId;
      if (!semesterId) {
        const semRes = await api.get<{ semesters: Array<{ id: string }> }>('/api/semesters');
        if (semRes.semesters.length > 0) {
          semesterId = semRes.semesters[0].id;
        }
      }

      if (!semesterId) {
        return { success: false, message: 'No active academic semester found to sync records.' };
      }

      // 2. Sync local subjects if not present on server
      const serverMap = new Map<string, string>(); // localId/name -> serverId
      serverSubjects.forEach((s) => {
        serverMap.set(s.name.toLowerCase(), s.id);
        serverMap.set(s.id, s.id);
      });

      for (const localSubj of localSubjects) {
        let serverSubjId = serverMap.get(localSubj.name.toLowerCase());
        if (!serverSubjId) {
          const created = await api.post<{ subject: ServerSubject }>('/api/subjects', {
            semesterId,
            name: localSubj.name,
            type: localSubj.type,
            requiredThreshold: 75.0,
            unitWeight: localSubj.type === 'Lab' ? 2 : 1,
          });
          serverSubjId = created.subject.id;
          serverMap.set(localSubj.name.toLowerCase(), serverSubjId);
          serverMap.set(localSubj.id, serverSubjId);

          // Record its baseline
          if (localSubj.baseTotal > 0) {
            await api.post(`/api/subjects/${serverSubjId}/baselines`, {
              baselineMethod: 'exact_counts',
              effectiveDate: format(new Date(), 'yyyy-MM-dd'),
              attendedUnits: localSubj.baseAttended,
              conductedUnits: localSubj.baseTotal,
              sourceType: 'manual_entry',
            });
          }
        }
      }

      // 3. Migrate historical logs
      for (const log of localLogs) {
        const localSubject = localSubjects.find((s) => s.id === log.subjectId);
        const subjectKey = localSubject ? localSubject.name.toLowerCase() : log.subjectId.toLowerCase();
        const serverSubjId = serverMap.get(subjectKey);

        if (serverSubjId) {
          const periodMatch = log.scheduleId.match(/-(\d+)$/);
          const periodNumber = periodMatch ? parseInt(periodMatch[1], 10) : 1;

          await api.post('/api/sessions', {
            subjectId: serverSubjId,
            sessionDate: log.date,
            periodNumber,
            status: log.status === 'Cancelled' ? 'cancelled' : 'conducted',
            outcome:
              log.status === 'Present'
                ? 'attended'
                : log.status === 'Absent'
                ? 'absent'
                : 'cancelled',
          });
          migratedLogsCount++;
        }
      }

      await refreshData();

      // Clear local storage only after verified successful migration
      localStorage.removeItem('attendance_logs');
      setLocalLogs([]);

      return {
        success: true,
        message: `Successfully migrated ${migratedLogsCount} attendance logs and verified subjects to your account.`,
      };
    } catch (err: any) {
      console.error('Migration error:', err);
      return {
        success: false,
        message: err.message || 'Failed to migrate local attendance records.',
      };
    } finally {
      setIsLoading(false);
    }
  };

  const createSubject = async (payload: {
    semesterId: string;
    name: string;
    code?: string;
    type?: string;
    requiredThreshold?: number;
    personalTarget?: number;
    unitWeight?: number;
    instructor?: string;
    room?: string;
  }): Promise<{ success: boolean; subject?: ServerSubject; error?: string }> => {
    try {
      const res = await api.post<{ subject: ServerSubject }>('/api/subjects', payload);
      await refreshData(payload.semesterId);
      return { success: true, subject: res.subject };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to create subject' };
    }
  };

  const updateSubject = async (
    id: string,
    updates: {
      name?: string;
      code?: string | null;
      type?: string;
      requiredThreshold?: number;
      personalTarget?: number | null;
      unitWeight?: number;
      instructor?: string | null;
      room?: string | null;
    }
  ): Promise<{ success: boolean; subject?: ServerSubject; error?: string }> => {
    try {
      const res = await api.put<{ subject: ServerSubject }>(`/api/subjects/${id}`, updates);
      await refreshData(activeSemesterId || undefined);
      return { success: true, subject: res.subject };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update subject' };
    }
  };

  const archiveSubject = async (
    id: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      await api.delete(`/api/subjects/${id}`);
      if (selectedSubjectId === id) {
        setSelectedSubjectId(null);
      }
      await refreshData(activeSemesterId || undefined);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to archive subject' };
    }
  };

  /**
   * Computes statistics for dashboard and UI.
   * If authenticated, returns authoritative server-side deterministic stats.
   * If unauthenticated, uses local calculation engine as preview fallback.
   */
  const getSubjectStats = (): SubjectStats[] => {
    if (user) {
      return serverStats;
    }

    // Offline / Preview fallback: uses the local subjects and logs
    return localSubjects.map((subject) => {
      const subjectLogs = localLogs.filter((log) => log.subjectId === subject.id);
      let attended = subject.baseAttended;
      let total = subject.baseTotal;

      subjectLogs.forEach((log) => {
        if (log.status === 'Present') {
          attended += 1;
          total += 1;
        } else if (log.status === 'Absent') {
          total += 1;
        }
      });

      const percentage = total === 0 ? 100 : (attended / total) * 100;
      const targetPercentage = 75; // Configurable default
      const needed = Math.max(0, Math.ceil((targetPercentage * total - 100 * attended) / (100 - targetPercentage)));
      const canMiss = Math.max(0, Math.floor((100 * attended - targetPercentage * total) / targetPercentage));

      let status: 'safe' | 'warning' | 'danger' = 'safe';
      if (percentage < targetPercentage) status = 'danger';
      else if (percentage - targetPercentage < 5) status = 'warning';

      return {
        id: subject.id,
        name: subject.name,
        type: subject.type,
        requiredThreshold: targetPercentage,
        unitWeight: subject.type === 'Lab' ? 2 : 1,
        attended,
        total,
        percentage,
        targetPercentage,
        needed,
        canMiss,
        status,
        confidence: 'unverified',
        warnings: [],
      };
    });
  };

  // Convert server sessions into local log format so Today & History views render seamlessly
  const effectiveLogs: AttendanceLog[] = useMemo(() => {
    if (user) {
      return serverSessions.map((s) => {
        const localSubject = localSubjects.find(
          (ls) => ls.id === s.subjectId || ls.name.toLowerCase() === s.subjectId.toLowerCase()
        );
        const resolvedName = s.subjectName || localSubject?.name;
        return {
          id: s.id,
          date: s.sessionDate,
          scheduleId: `sched-${s.periodNumber}`,
          subjectId: localSubject ? localSubject.id : s.subjectId,
          subjectName: resolvedName || undefined,
          subjectCode: s.subjectCode || undefined,
          periodNumber: s.periodNumber,
          status: s.outcome === 'attended' ? 'Present' : s.outcome === 'absent' ? 'Absent' : 'Cancelled',
          timestamp: new Date(s.sessionDate).getTime(),
        };
      });
    }
    return localLogs.map((log) => {
      const localSubj = localSubjects.find((ls) => ls.id === log.subjectId);
      return {
        ...log,
        subjectName: localSubj?.name || log.subjectName,
      };
    });
  }, [user, serverSessions, localSubjects, localLogs]);

  const effectiveSubjects: LocalSubject[] = useMemo(() => {
    if (user) {
      return serverSubjects.map((ss) => {
        const stat = serverStats.find((st) => st.id === ss.id);
        return {
          id: ss.id,
          name: ss.name,
          type: (ss.type === 'Lab' ? 'Lab' : 'Theory') as 'Theory' | 'Lab',
          baseAttended: stat ? stat.attended : 0,
          baseTotal: stat ? stat.total : 0,
        };
      });
    }
    return localSubjects;
  }, [user, serverSubjects, serverStats, localSubjects]);

  return (
    <AttendanceContext.Provider
      value={{
        logs: effectiveLogs,
        subjects: effectiveSubjects,
        serverSubjects,
        semesters,
        activeSemester,
        timetable: user ? serverTimetable : localTimetable,
        isLoading,
        hasLocalDataToMigrate,
        activeSemesterId,
        activeSemesterName,
        selectedSubjectId,
        setSelectedSubjectId,
        selectSemester,
        archiveSemester,
        createSubject,
        updateSubject,
        archiveSubject,
        createTimetableEntry,
        updateTimetableEntry,
        deleteTimetableEntry,
        logAttendance,
        deleteLog,
        getSubjectStats,
        updateSubjectBase,
        savePercentageBaseline,
        resetAllData,
        migrateLocalDataToServer,
        refreshData,
      }}
    >
      {children}
    </AttendanceContext.Provider>
  );
}

export function useAttendance() {
  const context = useContext(AttendanceContext);
  if (!context) throw new Error('useAttendance must be used within AttendanceProvider');
  return context;
}
