import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { eq, and, desc } from 'drizzle-orm';
import { db } from '../db/client.js';
import { semesters } from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';
import { attendanceToday } from '../../lib/attendanceDate.js';
import { timesError } from '../../lib/periodTimes.js';

export const semestersRouter = Router();

// Enforce authentication across all semester operations
semestersRouter.use(requireAuth);

const createSemesterSchema = z.object({
  institutionName: z.string().trim().max(200).optional(),
  academicYear: z.string().trim().min(4).max(50),
  name: z.string().trim().min(1).max(100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  status: z.enum(['active', 'upcoming', 'archived']).default('active'),
}).refine(data => data.endDate > data.startDate, {
  message: 'End date must be after start date',
  path: ['endDate'],
});

/**
 * GET /api/semesters - List user's semesters (user-scoped)
 */
semestersRouter.get('/', async (req: Request, res: Response) => {
  try {
    const userSemesters = await db
      .select()
      .from(semesters)
      .where(eq(semesters.userId, req.user!.id))
      .orderBy(desc(semesters.createdAt));

    return res.status(200).json({ semesters: userSemesters });
  } catch (error) {
    console.error('Error fetching semesters:', error);
    return res.status(500).json({ error: 'Failed to retrieve semesters' });
  }
});

/**
 * POST /api/semesters - Create a new semester for the authenticated user
 */
semestersRouter.post('/', async (req: Request, res: Response) => {
  const parseResult = createSemesterSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  try {
    // If new semester is active, archive any currently active semesters for this user
    if (data.status === 'active') {
      await db
        .update(semesters)
        .set({ status: 'archived', updatedAt: new Date() })
        .where(and(eq(semesters.userId, req.user!.id), eq(semesters.status, 'active')));
    }

    const [newSemester] = await db
      .insert(semesters)
      .values({
        userId: req.user!.id,
        institutionName: data.institutionName,
        academicYear: data.academicYear,
        name: data.name,
        startDate: data.startDate,
        endDate: data.endDate,
        status: data.status,
      })
      .returning();

    return res.status(201).json({ semester: newSemester });
  } catch (error) {
    console.error('Error creating semester:', error);
    return res.status(500).json({ error: 'Failed to create semester' });
  }
});

/**
 * PATCH /api/semesters/:id - Update or activate a semester
 */
semestersRouter.patch('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  const updateSemesterSchema = z.object({
    institutionName: z.string().trim().max(200).optional(),
    academicYear: z.string().trim().min(4).max(50).optional(),
    name: z.string().trim().min(1).max(100).optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    lastWorkingDay: z.iso.date().nullable().optional(),
    nextCheckpoint: z.iso.date().nullable().optional(),
    periodTimes: z.array(z.object({
      kind: z.enum(['period', 'break']),
      start: z.iso.time({ precision: -1 }),
      end: z.iso.time({ precision: -1 }),
    })).refine(times => !timesError(times), 'Invalid period times').optional(),
    status: z.enum(['active', 'upcoming', 'archived']).optional(),
  });

  const parseResult = updateSemesterSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  try {
    // Verify ownership
    const [existing] = await db
      .select()
      .from(semesters)
      .where(and(eq(semesters.id, id), eq(semesters.userId, req.user!.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Semester not found' });
    }

    const cutoff = data.lastWorkingDay === undefined ? existing.lastWorkingDay : data.lastWorkingDay;
    if (data.nextCheckpoint && (data.nextCheckpoint < attendanceToday() ||
      data.nextCheckpoint < (data.startDate ?? existing.startDate) ||
      data.nextCheckpoint > (cutoff ?? data.endDate ?? existing.endDate))) {
      return res.status(400).json({ error: 'Choose a current or future checkpoint within the teaching term.' });
    }
    if (cutoff && cutoff < (data.startDate ?? existing.startDate)) {
      return res.status(400).json({ error: 'The last working day must be on or after the semester starts.' });
    }

    // If activating this semester, archive any other active semesters
    if (data.status === 'active') {
      await db
        .update(semesters)
        .set({ status: 'archived', updatedAt: new Date() })
        .where(and(eq(semesters.userId, req.user!.id), eq(semesters.status, 'active')));
    }

    const [updated] = await db
      .update(semesters)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(eq(semesters.id, id))
      .returning();

    return res.status(200).json({ semester: updated });
  } catch (error) {
    console.error('Error updating semester:', error);
    return res.status(500).json({ error: 'Failed to update semester' });
  }
});

/**
 * GET /api/semesters/:id - Get a specific semester (verifying ownership)
 */
semestersRouter.get('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const [semester] = await db
      .select()
      .from(semesters)
      .where(and(eq(semesters.id, id), eq(semesters.userId, req.user!.id)))
      .limit(1);

    if (!semester) {
      return res.status(404).json({ error: 'Semester not found' });
    }

    return res.status(200).json({ semester });
  } catch (error) {
    console.error('Error fetching semester:', error);
    return res.status(500).json({ error: 'Failed to retrieve semester' });
  }
});
