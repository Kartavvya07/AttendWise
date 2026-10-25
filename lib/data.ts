export type Subject = {
  id: string;
  name: string;
  type: 'Theory' | 'Lab';
  baseAttended: number;
  baseTotal: number;
};

export type ClassSchedule = {
  id: string;
  day: number; // 0 = Sunday, 1 = Monday, ..., 5 = Friday
  subjectId: string;
  startTime: string;
  endTime: string;
};

export type AttendanceStatus = 'Present' | 'Absent' | 'Cancelled';

export type AttendanceLog = {
  id: string;
  date: string; // YYYY-MM-DD
  scheduleId: string;
  subjectId: string;
  status: AttendanceStatus;
  timestamp: number;
  subjectName?: string;
  subjectCode?: string;
  periodNumber?: number;
};

export const initialSubjects: Subject[] = [
  { id: 'psc-lab', name: 'PSC (Lab)', type: 'Lab', baseAttended: 3, baseTotal: 4 },
  { id: 'psc-theory', name: 'PSC', type: 'Theory', baseAttended: 6, baseTotal: 8 },
  { id: 'phy-theory', name: 'PHY', type: 'Theory', baseAttended: 10, baseTotal: 11 },
  { id: 'phy-lab', name: 'PHY (Lab)', type: 'Lab', baseAttended: 5, baseTotal: 6 },
  { id: 'caed', name: 'CAED', type: 'Theory', baseAttended: 6, baseTotal: 9 },
  { id: 'mcs', name: 'MCS-2', type: 'Theory', baseAttended: 12, baseTotal: 16 },
  { id: 'idt', name: 'IDT', type: 'Theory', baseAttended: 1, baseTotal: 1 },
  { id: 'aec', name: 'AEC', type: 'Theory', baseAttended: 2, baseTotal: 3 },
  { id: 'kan', name: 'KAN', type: 'Theory', baseAttended: 1, baseTotal: 1 },
  { id: 'esc', name: 'ESC-2', type: 'Theory', baseAttended: 10, baseTotal: 15 },
];

export const timetable: ClassSchedule[] = [
  // Monday (1)
  { id: 'mon-1', day: 1, subjectId: 'esc', startTime: '11:15', endTime: '12:10' },
  { id: 'mon-2', day: 1, subjectId: 'phy-theory', startTime: '12:10', endTime: '13:05' },
  { id: 'mon-3', day: 1, subjectId: 'psc-theory', startTime: '14:00', endTime: '14:55' },
  { id: 'mon-4', day: 1, subjectId: 'mcs', startTime: '14:55', endTime: '15:50' },
  // Tuesday (2)
  { id: 'tue-1', day: 2, subjectId: 'phy-lab', startTime: '08:55', endTime: '10:45' },
  { id: 'tue-2', day: 2, subjectId: 'caed', startTime: '11:15', endTime: '13:05' },
  { id: 'tue-3', day: 2, subjectId: 'phy-theory', startTime: '14:00', endTime: '14:55' },
  { id: 'tue-4', day: 2, subjectId: 'mcs', startTime: '14:55', endTime: '15:50' },
  // Wednesday (3)
  { id: 'wed-1', day: 3, subjectId: 'psc-lab', startTime: '08:55', endTime: '10:45' },
  { id: 'wed-2', day: 3, subjectId: 'mcs', startTime: '11:15', endTime: '13:05' },
  { id: 'wed-3', day: 3, subjectId: 'esc', startTime: '14:00', endTime: '14:55' },
  // Thursday (4)
  { id: 'thu-1', day: 4, subjectId: 'psc-theory', startTime: '08:55', endTime: '09:50' },
  { id: 'thu-2', day: 4, subjectId: 'esc', startTime: '09:50', endTime: '10:45' },
  { id: 'thu-3', day: 4, subjectId: 'phy-theory', startTime: '11:15', endTime: '12:10' },
  { id: 'thu-4', day: 4, subjectId: 'mcs', startTime: '12:10', endTime: '13:05' },
  { id: 'thu-5', day: 4, subjectId: 'idt', startTime: '14:00', endTime: '14:55' },
  { id: 'thu-6', day: 4, subjectId: 'aec', startTime: '14:55', endTime: '15:50' },
  // Friday (5)
  { id: 'fri-1', day: 5, subjectId: 'psc-theory', startTime: '08:55', endTime: '09:50' },
  { id: 'fri-2', day: 5, subjectId: 'kan', startTime: '09:50', endTime: '10:45' },
  { id: 'fri-3', day: 5, subjectId: 'caed', startTime: '11:15', endTime: '14:00' },
];
