import { attendanceToday } from './attendanceDate.js';
import { z } from 'zod';

const percentage = z.number().min(0).max(100);
const count = z.number().int().min(0).max(1_000_000);

export const onboardingSubjectSchema = z.object({
  name: z.string().trim().min(1, 'Enter a subject name').max(100),
  code: z.string().trim().max(50).optional(),
  type: z.enum(['Theory', 'Lab', 'Tutorial', 'Seminar']).optional(),
  requiredThreshold: percentage.optional(),
  attended: count.optional(),
  total: count.optional(),
  percentage: percentage.optional(),
}).superRefine(({ attended, total }, ctx) => {
  if ((attended === undefined) !== (total === undefined)) {
    ctx.addIssue({ code: 'custom', path: ['total'], message: 'Enter both attendance counts or leave both blank' });
  } else if (attended !== undefined && total !== undefined && attended > total) {
    ctx.addIssue({ code: 'custom', path: ['attended'], message: 'Attended classes cannot exceed total classes' });
  }
});

const semesterSchema = z.object({
  name: z.string().trim().min(1, 'Enter a semester name').max(100),
  institutionName: z.string().trim().max(200).optional(),
  academicYear: z.string().trim().min(4, 'Enter an academic year').max(50),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
});

export const onboardingSchema = z.object({
  semester: semesterSchema.refine((term) => term.endDate > term.startDate, {
    path: ['endDate'],
    message: 'End date must be after start date',
  }),
  asOf: z.iso.date().refine(date => date <= attendanceToday(), 'Cannot import future attendance.'),
  source: z.enum(['manual', 'file', 'screenshots']),
  subjects: z.array(onboardingSubjectSchema).min(1, 'Add at least one subject').max(100),
});

export const importedAttendanceSchema = z.object({
  semester: semesterSchema.partial().optional(),
  asOf: z.iso.date().optional(),
  subjects: z.array(onboardingSubjectSchema).min(1, 'No subject rows were found').max(100),
});

export type ImportedAttendance = z.infer<typeof importedAttendanceSchema>;

export function onboardingIssue(error: z.ZodError) {
  const [issue] = error.issues;
  const row = issue.path[0] === 'subjects' && typeof issue.path[1] === 'number'
    ? 'Subject ' + (issue.path[1] + 1) + '. '
    : '';
  return row + issue.message;
}
