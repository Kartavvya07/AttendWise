import { expect, it } from 'vitest';
import { attendanceToday } from '../lib/attendanceDate';
import { certificateTitle } from '../lib/certificateTitle';
import { attendanceLevel } from '../components/ui/attendance';

it('changes the attendance day at midnight in India', () => {
  expect(attendanceToday(new Date('2026-12-25T18:29Z'))).toBe('2026-12-25');
  expect(attendanceToday(new Date('2026-12-25T18:30Z'))).toBe('2026-12-26');
});

it('uses whole classes for the warning when counts are known', () => {
  expect(attendanceLevel(86, 85, null, 2)).toBe('safe');
  expect(attendanceLevel(95, 85, null, 0)).toBe('warning');
});

it('cleans file titles without removing other names', () => {
  expect(certificateTitle('Alex Smith_Design Day.pdf', 'Alex Smith')).toBe('Design Day');
  expect(certificateTitle('sample workshop')).toBe('Sample workshop');
  expect(certificateTitle('Other_Name.JPG', 'Alex Smith')).toBe('Other_Name');
});
