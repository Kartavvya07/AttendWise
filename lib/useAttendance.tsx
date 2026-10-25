import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { AttendanceLog, AttendanceStatus, initialSubjects, Subject, ClassSchedule, timetable as initialTimetable } from './data';
import { format } from 'date-fns';

type SubjectStats = Subject & {
  attended: number;
  total: number;
  percentage: number;
  needed: number;
  canMiss: number;
  status: 'safe' | 'risk' | 'danger';
};

type AttendanceContextType = {
  logs: AttendanceLog[];
  subjects: Subject[];
  timetable: ClassSchedule[];
  logAttendance: (scheduleId: string, subjectId: string, status: AttendanceStatus, date?: Date) => void;
  deleteLog: (id: string) => void;
  getSubjectStats: () => SubjectStats[];
  updateSubjectBase: (id: string, attended: number, total: number) => void;
  addOrUpdateSubject: (name: string, attended: number, total: number) => void;
  resetAllData: () => void;
  overwriteSetup: (newSubjects: Subject[], newTimetable: ClassSchedule[]) => void;
};

const AttendanceContext = createContext<AttendanceContextType | null>(null);

export function AttendanceProvider({ children }: { children: ReactNode }) {
  const [logs, setLogs] = useState<AttendanceLog[]>(() => {
    const saved = localStorage.getItem('attendance_logs');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse logs', e);
        return [];
      }
    }
    return [];
  });

  const [subjects, setSubjects] = useState<Subject[]>(() => {
    const saved = localStorage.getItem('attendance_subjects');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse subjects', e);
        return initialSubjects;
      }
    }
    return initialSubjects;
  });

  const [timetable, setTimetable] = useState<ClassSchedule[]>(() => {
    const saved = localStorage.getItem('attendance_timetable');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse timetable', e);
        return initialTimetable;
      }
    }
    return initialTimetable;
  });

  useEffect(() => {
    localStorage.setItem('attendance_logs', JSON.stringify(logs));
  }, [logs]);

  useEffect(() => {
    localStorage.setItem('attendance_subjects', JSON.stringify(subjects));
  }, [subjects]);

  useEffect(() => {
    localStorage.setItem('attendance_timetable', JSON.stringify(timetable));
  }, [timetable]);

  const logAttendance = (
    scheduleId: string,
    subjectId: string,
    status: AttendanceStatus,
    date: Date = new Date()
  ) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    
    setLogs((prev) => {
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
        const newLogs = [...prev];
        newLogs[existingIndex] = newLog;
        return newLogs;
      }

      return [...prev, newLog];
    });
  };

  const deleteLog = (id: string) => {
    setLogs((prev) => prev.filter((log) => log.id !== id));
  };

  const updateSubjectBase = (id: string, attended: number, total: number) => {
    setSubjects(prev => prev.map(s => s.id === id ? { ...s, baseAttended: attended, baseTotal: total } : s));
  };

  const addOrUpdateSubject = (name: string, attended: number, total: number) => {
    setSubjects(prev => {
      const existing = prev.find(s => s.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        return prev.map(s => s.id === existing.id ? { ...s, baseAttended: attended, baseTotal: total } : s);
      }
      const newSubject: Subject = {
        id: name.toLowerCase().replace(/[^a-z0-9]/g, '-'),
        name,
        type: 'Theory', // Default type
        baseAttended: attended,
        baseTotal: total
      };
      return [...prev, newSubject];
    });
  };

  const resetAllData = () => {
    setLogs([]);
    setSubjects(prev => prev.map(s => ({ ...s, baseAttended: 0, baseTotal: 0 })));
  };

  const overwriteSetup = (newSubjects: Subject[], newTimetable: ClassSchedule[]) => {
    setSubjects(newSubjects);
    setTimetable(newTimetable);
    setLogs([]); // Reset logs because schedule IDs and subject IDs will change
  };

  const getSubjectStats = () => {
    return subjects.map((subject) => {
      const subjectLogs = logs.filter((log) => log.subjectId === subject.id);
      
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
      const needed = Math.max(0, Math.ceil((0.85 * total - attended) / 0.15));
      const canMiss = Math.max(0, Math.floor((attended - 0.85 * total) / 0.85));

      let status: 'safe' | 'risk' | 'danger' = 'safe';
      if (percentage < 75) status = 'danger';
      else if (percentage < 85) status = 'risk';

      return {
        ...subject,
        attended,
        total,
        percentage,
        needed,
        canMiss,
        status,
      };
    });
  };

  return (
    <AttendanceContext.Provider value={{ logs, subjects, timetable, logAttendance, deleteLog, getSubjectStats, updateSubjectBase, addOrUpdateSubject, resetAllData, overwriteSetup }}>
      {children}
    </AttendanceContext.Provider>
  );
}

export function useAttendance() {
  const context = useContext(AttendanceContext);
  if (!context) throw new Error('useAttendance must be used within AttendanceProvider');
  return context;
}
