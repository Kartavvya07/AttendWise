import { Router, type Request, type Response } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getPlannerOverview, projectSchedulePeriod } from '../services/planner.service.js';
import { db } from '../db/client.js';
import { semesters } from '../db/schema/index.js';
import { eq, and } from 'drizzle-orm';

export const plannerRouter = Router();

plannerRouter.use(requireAuth);

/**
 * GET /api/planner/overview
 * Returns risk analysis, recovery targets, and next-class impact scenarios for all subjects.
 */
plannerRouter.get('/overview', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { semesterId } = req.query;

  try {
    let targetSemesterId = semesterId as string | undefined;

    if (!targetSemesterId) {
      const [active] = await db
        .select({ id: semesters.id })
        .from(semesters)
        .where(and(eq(semesters.userId, userId), eq(semesters.status, 'active')))
        .limit(1);
      targetSemesterId = active?.id;
    }

    if (!targetSemesterId) {
      return res.status(200).json({ subjects: [], overallStatus: 'safe' });
    }

    // Verify ownership
    const [semester] = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(and(eq(semesters.id, targetSemesterId), eq(semesters.userId, userId)))
      .limit(1);

    if (!semester) {
      return res.status(404).json({ error: 'Semester not found' });
    }

    const overview = await getPlannerOverview(userId, targetSemesterId);
    return res.status(200).json(overview);
  } catch (error) {
    console.error('Error in planner overview:', error);
    return res.status(500).json({ error: 'Failed to generate planner overview' });
  }
});

/**
 * GET /api/planner/project
 * Projects attendance forward over a calendar date range simulating timetable, holidays, and cancellations.
 */
plannerRouter.get('/project', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { semesterId, startDate, endDate } = req.query;

  if (!semesterId || typeof semesterId !== 'string') {
    return res.status(400).json({ error: 'semesterId query parameter is required' });
  }

  if (!startDate || typeof startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return res.status(400).json({ error: 'Valid startDate (YYYY-MM-DD) is required' });
  }

  if (!endDate || typeof endDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return res.status(400).json({ error: 'Valid endDate (YYYY-MM-DD) is required' });
  }

  try {
    // Verify ownership
    const [semester] = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(and(eq(semesters.id, semesterId), eq(semesters.userId, userId)))
      .limit(1);

    if (!semester) {
      return res.status(404).json({ error: 'Semester not found' });
    }

    const result = await projectSchedulePeriod(userId, semesterId, startDate, endDate);
    return res.status(200).json(result);
  } catch (error: any) {
    console.error('Error in planner projection:', error);
    return res.status(400).json({ error: error.message || 'Failed to project schedule period' });
  }
});

