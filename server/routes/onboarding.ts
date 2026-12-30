import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { attendanceBaselines, semesters, sessionAuditLogs, subjects, users } from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';
import { onboardingIssue, onboardingSchema } from '../../lib/onboarding.js';

export const onboardingRouter = Router();
onboardingRouter.use(requireAuth);

onboardingRouter.get('/', async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const [account] = await db.select({ pending: users.onboardingPending }).from(users).where(eq(users.id, userId));
    if (!account?.pending) return res.json({ pending: false });
    const [semester] = await db.select().from(semesters)
      .where(and(eq(semesters.userId, userId), eq(semesters.status, 'active'))).limit(1);
    return res.json({ pending: true, semester: semester ?? null });
  } catch (error) {
    next(error);
  }
});

onboardingRouter.post('/skip', async (req, res, next) => {
  try {
    await db.update(users).set({ onboardingPending: false }).where(eq(users.id, req.user!.id));
    return res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

onboardingRouter.post('/', async (req, res, next) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: onboardingIssue(parsed.error) });

  const userId = req.user!.id;
  const { semester, asOf, subjects: rows, source } = parsed.data;
  try {
    const result = await db.transaction(async (tx) => {
      const [account] = await tx.select({ pending: users.onboardingPending }).from(users)
        .where(eq(users.id, userId)).for('update');
      if (!account?.pending) return { conflict: 'Setup is already closed. Open your dashboard to continue.' };

      const [existing] = await tx.select().from(semesters)
        .where(and(eq(semesters.userId, userId), eq(semesters.status, 'active'))).limit(1).for('update');
      if (existing) {
        const [subject] = await tx.select({ id: subjects.id }).from(subjects)
          .where(and(eq(subjects.userId, userId), eq(subjects.semesterId, existing.id))).limit(1);
        if (subject) return { conflict: 'Your semester already has subjects. Skip setup to keep using it.' };
      }

      const values = { ...semester, institutionName: semester.institutionName || null };
      const [saved] = existing
        ? await tx.update(semesters).set({ ...values, updatedAt: new Date() })
          .where(eq(semesters.id, existing.id)).returning({ id: semesters.id })
        : await tx.insert(semesters).values({ ...values, userId }).returning({ id: semesters.id });

      for (const row of rows) {
        const [subject] = await tx.insert(subjects).values({
          userId,
          semesterId: saved.id,
          name: row.name,
          code: row.code || null,
          type: row.type,
          unitWeight: row.type === 'Lab' ? 2 : 1,
          requiredThreshold: row.requiredThreshold?.toFixed(2),
        }).returning({ id: subjects.id });

        const hasCounts = row.attended !== undefined && row.total !== undefined;
        if (!hasCounts && row.percentage === undefined) continue;
        const baselineMethod = hasCounts ? 'exact_counts' : 'percentage_only';
        await tx.insert(attendanceBaselines).values({
          subjectId: subject.id,
          userId,
          baselineMethod,
          effectiveDate: asOf,
          attendedUnits: row.attended,
          conductedUnits: row.total,
          reportedPercentage: hasCounts ? undefined : row.percentage?.toFixed(2),
          sourceType: source === 'manual' ? 'manual_entry' : 'portal_import',
          confidenceLevel: hasCounts ? 'verified' : 'unverified',
        });
        await tx.insert(sessionAuditLogs).values({
          subjectId: subject.id,
          userId,
          action: 'baseline_created',
          reason: 'Created during onboarding, effective ' + asOf,
        });
      }

      await tx.update(users).set({ onboardingPending: false }).where(eq(users.id, userId));
      return { semesterId: saved.id };
    });
    if (result.conflict) return res.status(409).json({ error: result.conflict });
    return res.status(201).json({ semesterId: result.semesterId });
  } catch (error) {
    next(error);
  }
});
