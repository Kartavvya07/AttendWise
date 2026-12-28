import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { eq, and, asc, desc, getTableColumns, or, isNull, lte } from 'drizzle-orm';
import { db } from '../db/client.js';
import { calendarEvents, semesters, timetableEntries, subjects } from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';
import {
  isDateSuppressed,
  getExpectedSessionsForDate,
} from '../services/calendar.service.js';

export const calendarRouter = Router();

calendarRouter.use(requireAuth);

const createEventSchema = z
  .object({
    semesterId: z.string().uuid({ message: 'Valid semester UUID is required' }),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
    name: z.string().trim().min(1, 'Event or holiday name is required').max(100),
    eventType: z.enum(['holiday', 'no_class_day', 'class_cancellation', 'academic_event']).default('holiday'),
    timetableEntryId: z.string().uuid().optional().nullable(),
    subjectId: z.string().uuid().optional().nullable(),
    periodNumber: z.coerce.number().int().min(1).max(20).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine(
    (data) => !data.endDate || data.endDate >= data.eventDate,
    { message: 'endDate cannot be before eventDate', path: ['endDate'] }
  );

const updateEventSchema = z.object({
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  name: z.string().trim().min(1, 'Name cannot be empty').max(100).optional(),
  eventType: z.enum(['holiday', 'no_class_day', 'class_cancellation', 'academic_event']).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

/**
 * GET /api/calendar/events
 * List calendar events for the user in the selected semester.
 */
calendarRouter.get('/events', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { semesterId } = req.query;

  try {
    const conditions = [eq(calendarEvents.userId, userId)];

    if (semesterId && typeof semesterId === 'string') {
      conditions.push(eq(calendarEvents.semesterId, semesterId));
    }

    const events = await db
      .select(getTableColumns(calendarEvents))
      .from(calendarEvents)
      .innerJoin(semesters, eq(semesters.id, calendarEvents.semesterId))
      .where(and(...conditions, or(isNull(semesters.lastWorkingDay), lte(calendarEvents.eventDate, semesters.lastWorkingDay))))
      .orderBy(asc(calendarEvents.eventDate));

    return res.status(200).json({ events });
  } catch (error) {
    console.error('Error fetching calendar events:', error);
    return res.status(500).json({ error: 'Failed to retrieve calendar events' });
  }
});

/**
 * POST /api/calendar/events
 * Creates a holiday, no-class day, or individual class cancellation.
 */
calendarRouter.post('/events', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const parseResult = createEventSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  try {
    // 1. Verify semester belongs to user
    const [semester] = await db
      .select({ id: semesters.id, cutoff: semesters.lastWorkingDay })
      .from(semesters)
      .where(and(eq(semesters.id, data.semesterId), eq(semesters.userId, userId)))
      .limit(1);

    if (!semester) {
      return res.status(404).json({ error: 'Semester not found or access denied' });
    }

    if (semester.cutoff && (data.endDate || data.eventDate) > semester.cutoff) {
      return res.status(400).json({ error: 'Events cannot extend past the last working day.' });
    }

    // 2. If timetableEntryId is provided, verify it belongs to user & semester
    if (data.timetableEntryId) {
      const [entry] = await db
        .select({ id: timetableEntries.id })
        .from(timetableEntries)
        .where(
          and(
            eq(timetableEntries.id, data.timetableEntryId),
            eq(timetableEntries.userId, userId),
            eq(timetableEntries.semesterId, data.semesterId)
          )
        )
        .limit(1);

      if (!entry) {
        return res.status(400).json({
          error: 'Specified timetable entry does not exist in this semester',
        });
      }
    }

    // 3. If subjectId is provided, verify it belongs to user & semester
    if (data.subjectId) {
      const [subject] = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(
          and(
            eq(subjects.id, data.subjectId),
            eq(subjects.userId, userId),
            eq(subjects.semesterId, data.semesterId)
          )
        )
        .limit(1);

      if (!subject) {
        return res.status(400).json({
          error: 'Specified subject does not exist in this semester',
        });
      }
    }

    const [newEvent] = await db
      .insert(calendarEvents)
      .values({
        userId,
        semesterId: data.semesterId,
        eventDate: data.eventDate,
        endDate: data.endDate || null,
        name: data.name,
        eventType: data.eventType,
        timetableEntryId: data.timetableEntryId || null,
        subjectId: data.subjectId || null,
        periodNumber: data.periodNumber || null,
        notes: data.notes || null,
      })
      .returning();

    return res.status(201).json({ event: newEvent });
  } catch (error) {
    console.error('Error creating calendar event:', error);
    return res.status(500).json({ error: 'Failed to create calendar event' });
  }
});

/**
 * PUT /api/calendar/events/:id
 * Updates a calendar event.
 */
calendarRouter.put('/events/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  const parseResult = updateEventSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const updates = parseResult.data;

  try {
    const [existing] = await db
      .select()
      .from(calendarEvents)
      .where(and(eq(calendarEvents.id, id), eq(calendarEvents.userId, userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Calendar event not found' });
    }

    const [term] = await db.select({ cutoff: semesters.lastWorkingDay }).from(semesters)
      .where(eq(semesters.id, existing.semesterId));
    const start = updates.eventDate ?? existing.eventDate;
    const end = updates.endDate === undefined ? existing.endDate : updates.endDate;
    if ((end && end < start) || (term?.cutoff && (end || start) > term.cutoff)) {
      return res.status(400).json({ error: 'Check the event dates and last working day.' });
    }
    const [updated] = await db
      .update(calendarEvents)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(calendarEvents.id, id))
      .returning();

    return res.status(200).json({ event: updated });
  } catch (error) {
    console.error('Error updating calendar event:', error);
    return res.status(500).json({ error: 'Failed to update calendar event' });
  }
});

/**
 * DELETE /api/calendar/events/:id
 * Deletes a calendar event.
 */
calendarRouter.delete('/events/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const [existing] = await db
      .select()
      .from(calendarEvents)
      .where(and(eq(calendarEvents.id, id), eq(calendarEvents.userId, userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Calendar event not found' });
    }

    await db.delete(calendarEvents).where(eq(calendarEvents.id, id));

    return res.status(200).json({ success: true, message: 'Calendar event deleted' });
  } catch (error) {
    console.error('Error deleting calendar event:', error);
    return res.status(500).json({ error: 'Failed to delete calendar event' });
  }
});

/**
 * GET /api/calendar/expected-sessions
 * Evaluates timetable-derived expected sessions for a specific date,
 * respecting holidays, no-class days, and individual class cancellations.
 */
calendarRouter.get('/expected-sessions', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { semesterId, date } = req.query;

  if (!semesterId || typeof semesterId !== 'string') {
    return res.status(400).json({ error: 'semesterId query parameter is required' });
  }

  if (!date || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Valid date query parameter (YYYY-MM-DD) is required' });
  }

  try {
    const expected = await getExpectedSessionsForDate(userId, semesterId, date);
    const suppression = await isDateSuppressed(userId, semesterId, date);

    return res.status(200).json({
      date,
      semesterId,
      isSuppressed: suppression.suppressed,
      suppressionReason: suppression.reason || null,
      suppressionType: suppression.type || null,
      expectedSessions: expected,
    });
  } catch (error) {
    console.error('Error computing expected sessions:', error);
    return res.status(500).json({ error: 'Failed to compute expected sessions' });
  }
});

