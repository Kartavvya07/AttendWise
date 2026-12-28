import { eq, and, or, isNull, isNotNull, lte, gte } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  calendarEvents,
  timetableEntries,
  subjects,
  semesters,
} from '../db/schema/index.js';

export interface ExpectedSession {
  timetableEntryId: string;
  semesterId: string;
  subjectId: string;
  subjectName: string;
  subjectCode?: string | null;
  dayOfWeek: number;
  periodNumber: number;
  startTime: string;
  endTime: string;
  room?: string | null;
  sessionType: string;
}

/**
 * Checks whether a given calendar date is suppressed (full-day holiday or no-class day)
 * for a specific user and semester, supporting both single-day and date-range events.
 */
export async function isDateSuppressed(
  userId: string,
  semesterId: string,
  dateStr: string
): Promise<{ suppressed: boolean; reason?: string; type?: string }> {
  const [semester] = await db.select({ cutoff: semesters.lastWorkingDay }).from(semesters)
    .where(and(eq(semesters.id, semesterId), eq(semesters.userId, userId)));
  if (semester?.cutoff && dateStr > semester.cutoff) {
    return { suppressed: true, reason: 'After the last working day', type: 'semester_ended' };
  }
  const [event] = await db
    .select()
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.userId, userId),
        eq(calendarEvents.semesterId, semesterId),
        or(
          and(isNull(calendarEvents.endDate), eq(calendarEvents.eventDate, dateStr)),
          and(
            isNotNull(calendarEvents.endDate),
            lte(calendarEvents.eventDate, dateStr),
            gte(calendarEvents.endDate, dateStr)
          ),
          eq(calendarEvents.eventDate, dateStr)
        ),
        or(
          eq(calendarEvents.eventType, 'holiday'),
          eq(calendarEvents.eventType, 'no_class_day')
        )
      )
    )
    .limit(1);

  if (event) {
    return {
      suppressed: true,
      reason: event.name,
      type: event.eventType,
    };
  }

  return { suppressed: false };
}

async function getClassCancellations(
  userId: string,
  semesterId: string,
  dateStr: string
) {
  return db
    .select({
      timetableEntryId: calendarEvents.timetableEntryId,
      subjectId: calendarEvents.subjectId,
      periodNumber: calendarEvents.periodNumber,
    })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.userId, userId),
        eq(calendarEvents.semesterId, semesterId),
        or(
          and(isNull(calendarEvents.endDate), eq(calendarEvents.eventDate, dateStr)),
          and(
            isNotNull(calendarEvents.endDate),
            lte(calendarEvents.eventDate, dateStr),
            gte(calendarEvents.endDate, dateStr)
          ),
          eq(calendarEvents.eventDate, dateStr)
        ),
        eq(calendarEvents.eventType, 'class_cancellation')
      )
    );
}

/**
 * Calculates timetable-derived expected sessions for a specific date,
 * respecting holidays, no-class days, and individual slot cancellations.
 */
export async function getExpectedSessionsForDate(
  userId: string,
  semesterId: string,
  dateStr: string
): Promise<ExpectedSession[]> {
  // 1. Check full-day suppression
  const suppression = await isDateSuppressed(userId, semesterId, dateStr);
  if (suppression.suppressed) {
    return [];
  }

  // 2. Derive day of week (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
  const d = new Date(dateStr + 'T00:00:00Z');
  const dayOfWeek = d.getUTCDay();

  // 3. Fetch slot and subject cancellations for this date
  const cancellations = await getClassCancellations(userId, semesterId, dateStr);

  // 4. Fetch timetable entries for this day
  const entries = await db
    .select({
      timetableEntryId: timetableEntries.id,
      semesterId: timetableEntries.semesterId,
      subjectId: timetableEntries.subjectId,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      dayOfWeek: timetableEntries.dayOfWeek,
      periodNumber: timetableEntries.periodNumber,
      startTime: timetableEntries.startTime,
      endTime: timetableEntries.endTime,
      room: timetableEntries.room,
      sessionType: timetableEntries.sessionType,
      isSubjectArchived: subjects.isArchived,
    })
    .from(timetableEntries)
    .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
    .where(
      and(
        eq(timetableEntries.userId, userId),
        eq(timetableEntries.semesterId, semesterId),
        eq(timetableEntries.dayOfWeek, dayOfWeek)
      )
    )
    .orderBy(timetableEntries.startTime);

  // Exclude cancelled timetable entries and archived subjects
  return entries
    .filter((e) => !e.isSubjectArchived && !cancellations.some(c =>
      c.timetableEntryId ? c.timetableEntryId === e.timetableEntryId :
        c.subjectId === e.subjectId && (!c.periodNumber || c.periodNumber === e.periodNumber)
    ))
    .map((e) => ({
      timetableEntryId: e.timetableEntryId,
      semesterId: e.semesterId,
      subjectId: e.subjectId,
      subjectName: e.subjectName,
      subjectCode: e.subjectCode,
      dayOfWeek: e.dayOfWeek,
      periodNumber: e.periodNumber,
      startTime: e.startTime,
      endTime: e.endTime,
      room: e.room,
      sessionType: e.sessionType,
    }));
}

