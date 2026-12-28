export type Subject = {
  id: string;
  name: string;
  type: 'Theory' | 'Lab';
  baseAttended: number;
  baseTotal: number;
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
