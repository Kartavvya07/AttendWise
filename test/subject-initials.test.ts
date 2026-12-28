import { expect, it } from 'vitest';
import { subjectInitials } from '../lib/subjectInitials';

it('uses portal abbreviations and distinguishes weekly session types', () => {
  expect(subjectInitials('Data Structures', 'Lab')).toBe('DS Lab');
  expect(subjectInitials('Discrete Mathematics and Statistics', 'Tutorial')).toBe('DMS T');
  expect(subjectInitials('Digital Logic and Computer Organization')).toBe('DLC');
  expect(subjectInitials('Object-oriented Java Programming Laboratory', 'Lab')).toBe('OOP Lab');
  expect(subjectInitials('Database Management Systems')).toBe('DBMS');
  expect(subjectInitials('DBMS')).toBe('DBMS');
});
