import { calculateAttendanceSummary, calculatePercentage } from '@/core/attendance/calculator';
import type { SubjectStats } from './useAttendance';

export interface CertificateSession {
  certificateId: string;
  date: string;
  sessionId: string;
  subjectId: string;
  subjectName: string;
  units: number;
  eligible: boolean;
  status: 'pending' | 'student_reported_approved' | 'institution_verified_approved' | 'rejected';
}

export function withCertificates(subject: SubjectStats, items: CertificateSession[]) {
  const sessions = new Map<string, CertificateSession>();
  for (const item of items) {
    if (item.subjectId !== subject.id || !item.eligible || item.status === 'rejected') continue;
    if (!sessions.has(item.sessionId) || item.status !== 'pending') sessions.set(item.sessionId, item);
  }
  let pending = 0, granted = 0;
  for (const item of sessions.values()) {
    if (item.status === 'pending') pending += item.units;
    else granted += item.units;
  }
  const available = subject.isPercentageOnly ? 0 : Math.max(0, subject.total - subject.attended);
  granted = Math.min(granted, available);
  pending = Math.min(pending, available - granted);
  const attended = subject.attended + granted;
  const summary = granted ? calculateAttendanceSummary({
    attendedUnits: attended, conductedUnits: subject.total, targetPercentage: subject.targetPercentage,
  }) : null;
  const percentage = summary?.currentPercentage ?? subject.percentage;
  return { ...subject, attended, percentage, pending, granted,
    projected: pending ? calculatePercentage(attended + pending, subject.total) : percentage,
    needed: summary ? summary.neededToReachTarget : subject.needed,
    canMiss: summary ? summary.canMissWithoutDropping ?? 0 : subject.canMiss,
    status: summary?.status ?? subject.status,
  };
}
