import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { db } from '../db/client.js';
import { semesters } from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';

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
      .orderBy(semesters.startDate);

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
