import { describe, expect, it } from 'vitest';
import { advice, attendanceLevel, level, levels } from '../components/ui/attendance';
import type { SubjectStats } from '../lib/useAttendance';

const example: SubjectStats = {
  id: 'math', name: 'Math', type: 'Theory', requiredThreshold: 75, unitWeight: 1,
  attended: 13, total: 20, percentage: 65, targetPercentage: 75, needed: 8, canMiss: 0,
  status: 'danger', confidence: 'verified', warnings: [],
};
describe('Attendance presentation across pages', () => {
  it('keeps the below-target filter and recovery count together', () => {
    expect(levels[level(example)].label).toBe('Below target');
    expect(advice(example)).toContain('next 8 classes');
  });
  it('marks the threshold and the five-point buffer consistently', () => {
    expect(attendanceLevel(75, 75)).toBe('warning');
    expect(attendanceLevel(79.99, 75)).toBe('warning');
    expect(attendanceLevel(80, 75)).toBe('safe');
    expect(attendanceLevel(82, 75, 85)).toBe('warning');
  });
  it('distinguishes no data from a percentage-only import', () => {
    expect(level({...example, total: 0})).toBe('unknown');
    const imported = {...example, total: 0, isPercentageOnly: true};
    expect(level(imported)).toBe('danger');
    expect(advice(imported)).toBe('Estimated percentage');
    expect(advice({...example, total: 0})).toBe('No records yet');
  });
  it('converts required units and allowance to whole weighted classes', () => {
    expect(advice({...example, unitWeight: 2, needed: 7})).toContain('next 4 classes');
    expect(advice({...example, percentage: 90, unitWeight: 2, needed: 0, canMiss: 5})).toContain('miss 2 classes');
  });
});
