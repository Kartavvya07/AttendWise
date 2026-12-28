import { expect, it } from 'vitest';
import { withCertificates, type CertificateSession } from './certificateAttendance';
import type { SubjectStats } from './useAttendance';

const subject = { id: 'math', attended: 6, total: 10, percentage: 60, targetPercentage: 75 } as SubjectStats;
const item: CertificateSession = { subjectId: 'math', subjectName: 'Math', sessionId: 'a', units: 2,
  certificateId: 'one', date: '2026-10-05', eligible: true, status: 'pending' };

it('moves weighted units from projected to granted without counting duplicate links', () => {
  expect(withCertificates(subject, [item, item])).toMatchObject({ percentage: 60, projected: 80 });
  const grant = { ...item, certificateId: 'two', status: 'student_reported_approved' as const };
  expect(withCertificates(subject, [grant, item, {...item, sessionId: 'b', units: 1}]))
    .toMatchObject({ percentage: 80, projected: 90, attended: 8, pending: 1, granted: 2 });
  expect(subject.attended).toBe(6);
});
it('skips rejected, baseline-covered and unrelated sessions', () => {
  expect(withCertificates(subject, [{...item, eligible: false}, {...item, status: 'rejected'}, {...item, subjectId: 'other'}]))
    .toMatchObject({ percentage: 60, projected: 60, pending: 0 });
});
