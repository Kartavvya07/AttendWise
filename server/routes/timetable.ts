import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { eq, and, desc, asc, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { timetableEntries, semesters, subjects } from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';

export const timetableRouter = Router();

// Enforce authentication across all timetable endpoints
timetableRouter.use(requireAuth);

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const createTimetableSchema = z
  .object({
    semesterId: z.string().uuid(),
    subjectId: z.string().uuid(),
    dayOfWeek: z.number().int().min(0).max(6), // 0 = Sun, 1 = Mon, ..., 6 = Sat
    startTime: z.string().regex(timeRegex, 'Must be HH:mm (e.g. 08:55)'),
    endTime: z.string().regex(timeRegex, 'Must be HH:mm (e.g. 09:50)'),
    room: z.string().trim().max(50).optional().nullable(),
    sessionType: z.enum(['Theory', 'Lab', 'Tutorial', 'Seminar']).default('Theory'),
    periodNumber: z.number().int().min(1).max(20).default(1),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

const updateTimetableSchema = z
  .object({
    semesterId: z.string().uuid().optional(),
    subjectId: z.string().uuid().optional(),
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    startTime: z.string().regex(timeRegex, 'Must be HH:mm').optional(),
    endTime: z.string().regex(timeRegex, 'Must be HH:mm').optional(),
    room: z.string().trim().max(50).optional().nullable(),
    sessionType: z.enum(['Theory', 'Lab', 'Tutorial', 'Seminar']).optional(),
    periodNumber: z.number().int().min(1).max(20).optional(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine(
    (data) => {
      if (data.startTime && data.endTime) {
        return data.endTime > data.startTime;
      }
      return true;
    },
    {
      message: 'End time must be after start time',
      path: ['endTime'],
    }
  );

/**
 * GET /api/timetable
 * Returns recurring timetable entries for the requested or active semester.
 */
timetableRouter.get('/', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const requestedSemesterId = req.query.semesterId as string | undefined;

  try {
    let targetSemesterId = requestedSemesterId;

    if (!targetSemesterId) {
      // Find active or latest semester
      const [activeSem] = await db
        .select()
        .from(semesters)
        .where(and(eq(semesters.userId, userId), eq(semesters.status, 'active')))
        .limit(1);

      if (activeSem) {
        targetSemesterId = activeSem.id;
      } else {
        const [latestSem] = await db
          .select()
          .from(semesters)
          .where(eq(semesters.userId, userId))
          .orderBy(desc(semesters.createdAt))
          .limit(1);
        if (latestSem) {
          targetSemesterId = latestSem.id;
        }
      }
    }

    if (!targetSemesterId) {
      return res.status(200).json({ timetable: [] });
    }

    // Verify semester belongs to user
    const [semester] = await db
      .select()
      .from(semesters)
      .where(and(eq(semesters.id, targetSemesterId), eq(semesters.userId, userId)))
      .limit(1);

    if (!semester) {
      return res.status(404).json({ error: 'Semester not found' });
    }

    // Join timetable entries with subjects
    const entries = await db
      .select({
        id: timetableEntries.id,
        semesterId: timetableEntries.semesterId,
        subjectId: timetableEntries.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        subjectType: subjects.type,
        dayOfWeek: timetableEntries.dayOfWeek,
        startTime: timetableEntries.startTime,
        endTime: timetableEntries.endTime,
        room: timetableEntries.room,
        sessionType: timetableEntries.sessionType,
        periodNumber: timetableEntries.periodNumber,
        notes: timetableEntries.notes,
        createdAt: timetableEntries.createdAt,
        updatedAt: timetableEntries.updatedAt,
      })
      .from(timetableEntries)
      .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .where(
        and(
          eq(timetableEntries.userId, userId),
          eq(timetableEntries.semesterId, targetSemesterId)
        )
      )
      .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.startTime));

    return res.status(200).json({ timetable: entries });
  } catch (error) {
    console.error('Error fetching timetable:', error);
    return res.status(500).json({ error: 'Failed to retrieve timetable' });
  }
});

/**
 * POST /api/timetable
 * Creates a recurring weekly timetable entry.
 * Validates ownership, semester-subject relation, time order, and schedule overlap.
 */
timetableRouter.post('/', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const parseResult = createTimetableSchema.safeParse(req.body);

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
      .select()
      .from(semesters)
      .where(and(eq(semesters.id, data.semesterId), eq(semesters.userId, userId)))
      .limit(1);

    if (!semester) {
      return res.status(404).json({ error: 'Semester not found or access denied' });
    }

    // 2. Verify subject belongs to user and matches semester
    const [subject] = await db
      .select()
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
        error: 'Selected subject does not exist or does not belong to the selected semester',
      });
    }

    // 3. Overlap validation
    // An existing slot [S_e, E_e) overlaps [S_n, E_n) if S_e < E_n AND E_e > S_n
    const existingEntries = await db
      .select({
        id: timetableEntries.id,
        startTime: timetableEntries.startTime,
        endTime: timetableEntries.endTime,
        subjectName: subjects.name,
      })
      .from(timetableEntries)
      .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .where(
        and(
          eq(timetableEntries.userId, userId),
          eq(timetableEntries.semesterId, data.semesterId),
          eq(timetableEntries.dayOfWeek, data.dayOfWeek)
        )
      );

    const conflicting = existingEntries.find(
      (entry) => entry.startTime < data.endTime && entry.endTime > data.startTime
    );

    if (conflicting) {
      return res.status(409).json({
        error: `Schedule conflict: overlaps with ${conflicting.subjectName} (${conflicting.startTime} - ${conflicting.endTime})`,
        conflict: conflicting,
      });
    }

    // 4. Insert entry
    const [newEntry] = await db
      .insert(timetableEntries)
      .values({
        userId,
        semesterId: data.semesterId,
        subjectId: data.subjectId,
        dayOfWeek: data.dayOfWeek,
        startTime: data.startTime,
        endTime: data.endTime,
        room: data.room || subject.room || null,
        sessionType: data.sessionType,
        periodNumber: data.periodNumber,
        notes: data.notes || null,
      })
      .returning();

    return res.status(201).json({
      entry: {
        ...newEntry,
        subjectName: subject.name,
        subjectCode: subject.code,
        subjectType: subject.type,
      },
    });
  } catch (error) {
    console.error('Error creating timetable entry:', error);
    return res.status(500).json({ error: 'Failed to create timetable entry' });
  }
});

/**
 * PUT /api/timetable/:id
 * Updates an existing timetable entry.
 */
timetableRouter.put('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  const parseResult = updateTimetableSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const updates = parseResult.data;

  try {
    // 1. Fetch existing entry
    const [existing] = await db
      .select()
      .from(timetableEntries)
      .where(and(eq(timetableEntries.id, id), eq(timetableEntries.userId, userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Timetable entry not found' });
    }

    const targetSemesterId = updates.semesterId || existing.semesterId;
    const targetSubjectId = updates.subjectId || existing.subjectId;
    const targetDayOfWeek = updates.dayOfWeek !== undefined ? updates.dayOfWeek : existing.dayOfWeek;
    const targetStartTime = updates.startTime || existing.startTime;
    const targetEndTime = updates.endTime || existing.endTime;

    if (targetEndTime <= targetStartTime) {
      return res.status(400).json({ error: 'End time must be after start time' });
    }

    // 2. Validate subject and semester ownership if changed
    if (updates.subjectId || updates.semesterId) {
      const [subject] = await db
        .select()
        .from(subjects)
        .where(
          and(
            eq(subjects.id, targetSubjectId),
            eq(subjects.userId, userId),
            eq(subjects.semesterId, targetSemesterId)
          )
        )
        .limit(1);

      if (!subject) {
        return res.status(400).json({
          error: 'Subject does not belong to the selected semester',
        });
      }
    }

    // 3. Overlap check against other entries on the same day
    const otherEntries = await db
      .select({
        id: timetableEntries.id,
        startTime: timetableEntries.startTime,
        endTime: timetableEntries.endTime,
        subjectName: subjects.name,
      })
      .from(timetableEntries)
      .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .where(
        and(
          eq(timetableEntries.userId, userId),
          eq(timetableEntries.semesterId, targetSemesterId),
          eq(timetableEntries.dayOfWeek, targetDayOfWeek),
          ne(timetableEntries.id, id)
        )
      );

    const conflicting = otherEntries.find(
      (entry) => entry.startTime < targetEndTime && entry.endTime > targetStartTime
    );

    if (conflicting) {
      return res.status(409).json({
        error: `Schedule conflict: overlaps with ${conflicting.subjectName} (${conflicting.startTime} - ${conflicting.endTime})`,
        conflict: conflicting,
      });
    }

    // 4. Update
    const [updated] = await db
      .update(timetableEntries)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(timetableEntries.id, id))
      .returning();

    // Fetch joined subject info
    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, updated.subjectId))
      .limit(1);

    return res.status(200).json({
      entry: {
        ...updated,
        subjectName: subject?.name,
        subjectCode: subject?.code,
        subjectType: subject?.type,
      },
    });
  } catch (error) {
    console.error('Error updating timetable entry:', error);
    return res.status(500).json({ error: 'Failed to update timetable entry' });
  }
});

/**
 * DELETE /api/timetable/:id
 * Deletes a timetable entry.
 */
timetableRouter.delete('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const [existing] = await db
      .select()
      .from(timetableEntries)
      .where(and(eq(timetableEntries.id, id), eq(timetableEntries.userId, userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Timetable entry not found' });
    }

    await db.delete(timetableEntries).where(eq(timetableEntries.id, id));

    return res.status(200).json({
      success: true,
      message: 'Timetable entry deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting timetable entry:', error);
    return res.status(500).json({ error: 'Failed to delete timetable entry' });
  }
});
