import { it, expect } from 'vitest';
import { remainingClasses, termGuidance } from '../lib/termGuidance';
import { withCertificates } from '../lib/certificateAttendance';
import type { SubjectStats } from '../lib/useAttendance';

const cutoff = '2026-12-28';
const math = withCertificates({ id: 'm', name: 'Math', requiredThreshold: 75, targetPercentage: 75,
  attended: 7, total: 10, percentage: 70, unitWeight: 1, canMiss: 0 } as SubjectStats, []);
const schedule = [{ id: 'a', subjectId: 'm', dayOfWeek: 1, periodNumber: 1 }];
const advice = (left: number) => termGuidance('2026-12-01', cutoff, [math], new Map([['m', left]]));

it('counts the final day and excludes marked, cancelled and holiday slots', () => {
  const result = remainingClasses('2026-12-01', cutoff, schedule,
    [{ date: '2026-12-07', subjectId: 'm', periodNumber: 1 }],
    [{ eventType: 'holiday', eventDate: '2026-12-12', endDate: '2026-12-14' },
     { eventType: 'class_cancellation', eventDate: '2026-12-21', timetableEntryId: 'a' }]);
  expect(result.get('m')).toBe(1);
});
it('includes future absences in the final denominator', () => {
  expect(advice(6).detail).toContain('5 of the 6');
  expect(advice(2).detail).toContain('both remaining');
  expect(advice(1).detail).toContain('72.7%');
  expect(advice(0).detail).toContain('No unmarked');
});
it('distinguishes the last day from closed attendance and pending credits', () => {
  expect(termGuidance(cutoff, cutoff, [math], null).timing).toContain('Today');
  const closed = termGuidance('2026-12-29', cutoff, [{...math, pending: 1, projected: 80}], null);
  expect(closed.ended).toBe(true);
  expect(closed.detail).toContain('recorded absences');
  expect(closed.note).toContain('80%');
});
it('does not count missing records as a pass', () => {
  const safe = {...math, percentage: 90, attended: 9, canMiss: 2};
  expect(termGuidance(cutoff, cutoff, [safe], null).summary).toContain('You meet');
  expect(termGuidance(cutoff, cutoff, [safe, {...math, total: 0}], null).summary).toContain('1 subject has no records');
  expect(termGuidance(cutoff, cutoff, [], null).summary).toContain('No attendance');
});
