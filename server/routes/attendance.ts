import { attendanceToday } from '../../lib/attendanceDate.js';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { eq, and, desc, inArray, or, sql, ne, lte, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  subjects,
  attendanceBaselines,
  classSessions,
  sessionAuditLogs,
  semesters,
} from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';
import { computeSubjectAttendance, afterLastWorkingDay } from '../services/attendance.service.js';

export const attendanceRouter = Router();

// Enforce authentication across all attendance endpoints
attendanceRouter.use(requireAuth);

/* -------------------------------------------------------------------------- */
/* Validation Schemas                                                         */
/* -------------------------------------------------------------------------- */

const createSubjectSchema = z
  .object({
    semesterId: z.string().uuid(),
    name: z.string().trim().min(1, 'Subject name is required').max(100),
    code: z.string().trim().max(50).optional(),
    type: z.enum(['Theory', 'Lab', 'Seminar', 'Tutorial']).default('Theory'),
    requiredThreshold: z.coerce.number().min(1).max(100).default(75.0),
    personalTarget: z.coerce.number().min(1).max(100).optional(),
    unitWeight: z.coerce.number().int().min(1).max(10).default(1),
    instructor: z.string().trim().max(100).optional(),
    room: z.string().trim().max(50).optional(),
  })
  .refine(
    (data) => !data.personalTarget || data.personalTarget >= data.requiredThreshold,
    {
      message: 'Personal target cannot be lower than the required threshold',
      path: ['personalTarget'],
    }
  );

const updateSubjectSchema = z
  .object({
    name: z.string().trim().min(1, 'Subject name cannot be empty').max(100).optional(),
    code: z.string().trim().max(50).optional().nullable(),
    type: z.enum(['Theory', 'Lab', 'Seminar', 'Tutorial']).optional(),
    requiredThreshold: z.coerce.number().min(1).max(100).optional(),
    personalTarget: z.coerce.number().min(1).max(100).optional().nullable(),
    unitWeight: z.coerce.number().int().min(1).max(10).optional(),
    expectedClasses: z.number().int().positive().max(10000).nullable().optional(),
    checkpointEstimate: z.object({
      date: z.iso.date(),
      total: z.number().int().positive().max(10000),
    }).nullable().optional(),
    instructor: z.string().trim().max(100).optional().nullable(),
    room: z.string().trim().max(50).optional().nullable(),
  })
  .refine(
    (data) => {
      if (
        data.personalTarget !== undefined &&
        data.personalTarget !== null &&
        data.requiredThreshold !== undefined
      ) {
        return data.personalTarget >= data.requiredThreshold;
      }
      return true;
    },
    {
      message: 'Personal target cannot be lower than the required threshold',
      path: ['personalTarget'],
    }
  );

const createBaselineSchema = z.object({
  baselineMethod: z.enum([
    'exact_counts',
    'percentage_only',
    'historical_reconstruction',
    'start_from_today',
  ]),
  effectiveDate: z.iso.date().refine(date => date <= attendanceToday(), 'Cannot use a future baseline.'),
  attendedUnits: z.coerce.number().int().min(0).optional(),
  conductedUnits: z.coerce.number().int().min(0).optional(),
  reportedPercentage: z.coerce.number().min(0).max(100).optional(),
  sourceType: z.enum(['manual_entry', 'portal_import', 'estimate']).default('manual_entry'),
  confidenceLevel: z.enum(['verified', 'estimated', 'unverified']).default('verified'),
  notes: z.string().max(500).optional(),
});

const logSessionSchema = z.object({
  subjectId: z.string().uuid(),
  sessionDate: z.iso.date().refine(date => date <= attendanceToday(), 'Cannot record future attendance.'),
  periodNumber: z.coerce.number().int().min(1).max(20).default(1),
  status: z.enum(['scheduled', 'conducted', 'cancelled']).default('conducted'),
  outcome: z.enum(['attended', 'absent', 'cancelled', 'unknown']).default('attended'),
  units: z.coerce.number().int().min(1).max(10).optional(),
  startTime: z.string().max(10).optional(),
  endTime: z.string().max(10).optional(),
  notes: z.string().max(500).optional(),
});

const correctSessionSchema = z.object({
  outcome: z.enum(['attended', 'absent', 'cancelled', 'unknown']),
  status: z.enum(['scheduled', 'conducted', 'cancelled']).optional(),
  reason: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : 'Attendance status updated by student')),
});

/* -------------------------------------------------------------------------- */
/* Subject Endpoints                                                          */
/* -------------------------------------------------------------------------- */

// One statement updates the entire active list, independent of UI filters.
attendanceRouter.patch('/subjects/requirement', async (req: Request, res: Response) => {
  const parsed = z.object({
    semesterId: z.string().uuid(),
    requiredThreshold: z.number().min(1).max(100),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a percentage from 1 to 100.' });
  const {semesterId, requiredThreshold} = parsed.data;
  const updated = await db.update(subjects).set({
    requiredThreshold: requiredThreshold.toFixed(2), personalTarget: null, updatedAt: new Date(),
  }).where(and(eq(subjects.userId, req.user!.id), eq(subjects.semesterId, semesterId),
    eq(subjects.isArchived, false))).returning({id: subjects.id});
  if (!updated.length) return res.status(404).json({error: 'No active subjects found in this semester.'});
  return res.json({count: updated.length});
});

/**
 * GET /api/subjects - List subjects for user (optionally filtered by semester and archival status)
 */
attendanceRouter.get('/subjects', async (req: Request, res: Response) => {
  const { semesterId, includeArchived } = req.query;

  try {
    const shouldIncludeArchived = includeArchived === 'true' || includeArchived === '1';
    const conditions = [eq(subjects.userId, req.user!.id)];

    if (!shouldIncludeArchived) {
      conditions.push(eq(subjects.isArchived, false));
    }

    if (semesterId && typeof semesterId === 'string') {
      conditions.push(eq(subjects.semesterId, semesterId));
    }

    const result = await db
      .select()
      .from(subjects)
      .where(and(...conditions))
      .orderBy(subjects.name);

    return res.status(200).json({ subjects: result });
  } catch (error) {
    console.error('Error fetching subjects:', error);
    return res.status(500).json({ error: 'Failed to retrieve subjects' });
  }
});

/**
 * POST /api/subjects - Create a new subject with configurable threshold
 */
attendanceRouter.post('/subjects', async (req: Request, res: Response) => {
  const parseResult = createSubjectSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  try {
    // Verify semester belongs to authenticated user
    const [semester] = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(and(eq(semesters.id, data.semesterId), eq(semesters.userId, req.user!.id)))
      .limit(1);

    if (!semester) {
      return res.status(404).json({ error: 'Semester not found or unauthorized' });
    }

    // Check for duplicate active subjects with the same name or code in this semester
    const trimmedName = data.name.trim();
    const trimmedCode = data.code ? data.code.trim() : null;

    const duplicateCheckConditions = [
      eq(subjects.userId, req.user!.id),
      eq(subjects.semesterId, data.semesterId),
      eq(subjects.isArchived, false),
    ];

    if (trimmedCode && trimmedCode.length > 0) {
      duplicateCheckConditions.push(
        or(
          sql`LOWER(${subjects.name}) = LOWER(${trimmedName})`,
          sql`LOWER(${subjects.code}) = LOWER(${trimmedCode})`
        )!
      );
    } else {
      duplicateCheckConditions.push(sql`LOWER(${subjects.name}) = LOWER(${trimmedName})`);
    }

    const duplicateCheck = await db
      .select({ id: subjects.id, name: subjects.name, code: subjects.code })
      .from(subjects)
      .where(and(...duplicateCheckConditions))
      .limit(1);

    if (duplicateCheck.length > 0) {
      return res.status(409).json({
        error: 'An active subject with this name or code already exists in this semester',
      });
    }

    const [newSubject] = await db
      .insert(subjects)
      .values({
        semesterId: data.semesterId,
        userId: req.user!.id,
        name: trimmedName,
        code: trimmedCode || undefined,
        type: data.type,
        requiredThreshold: data.requiredThreshold.toFixed(2),
        personalTarget: data.personalTarget ? data.personalTarget.toFixed(2) : undefined,
        unitWeight: data.unitWeight,
        instructor: data.instructor ? data.instructor.trim() : undefined,
        room: data.room ? data.room.trim() : undefined,
      })
      .returning();

    return res.status(201).json({ subject: newSubject });
  } catch (error) {
    console.error('Error creating subject:', error);
    return res.status(500).json({ error: 'Failed to create subject' });
  }
});

/**
 * GET /api/subjects/:id - Retrieve subject details
 */
attendanceRouter.get('/subjects/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const [subject] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .limit(1);

    if (!subject) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    return res.status(200).json({ subject });
  } catch (error) {
    console.error('Error retrieving subject:', error);
    return res.status(500).json({ error: 'Failed to retrieve subject' });
  }
});

/**
 * PUT /api/subjects/:id - Update subject details
 */
attendanceRouter.put('/subjects/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const parseResult = updateSubjectSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  try {
    // 1. Verify existence and ownership
    const [existingSubject] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .limit(1);

    if (!existingSubject) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    // 2. Cross-field threshold validation against existing record
    const effectiveRequired =
      data.requiredThreshold !== undefined
        ? data.requiredThreshold
        : Number(existingSubject.requiredThreshold);

    const effectivePersonal =
      data.personalTarget !== undefined
        ? data.personalTarget
        : existingSubject.personalTarget
        ? Number(existingSubject.personalTarget)
        : null;

    if (
      effectivePersonal !== null &&
      effectivePersonal !== undefined &&
      effectivePersonal < effectiveRequired
    ) {
      return res.status(400).json({
        error: 'Personal target cannot be lower than the required threshold',
        details: {
          personalTarget: ['Personal target cannot be lower than the required threshold'],
        },
      });
    }

    // 3. Duplicate check if name or code is being modified
    const targetName = data.name !== undefined ? data.name.trim() : existingSubject.name;
    const targetCode =
      data.code !== undefined
        ? data.code ? data.code.trim() : null
        : existingSubject.code;

    const duplicateCheckConditions = [
      eq(subjects.userId, req.user!.id),
      eq(subjects.semesterId, existingSubject.semesterId),
      eq(subjects.isArchived, false),
      ne(subjects.id, id),
    ];

    if (targetCode && targetCode.length > 0) {
      duplicateCheckConditions.push(
        or(
          sql`LOWER(${subjects.name}) = LOWER(${targetName})`,
          sql`LOWER(${subjects.code}) = LOWER(${targetCode})`
        )!
      );
    } else {
      duplicateCheckConditions.push(sql`LOWER(${subjects.name}) = LOWER(${targetName})`);
    }

    const duplicate = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(...duplicateCheckConditions))
      .limit(1);

    if (duplicate.length > 0) {
      return res.status(409).json({
        error: 'An active subject with this name or code already exists in this semester',
      });
    }

    // 4. Build update payload
    const updatePayload: Partial<typeof subjects.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) updatePayload.name = data.name.trim();
    if (data.code !== undefined) updatePayload.code = data.code ? data.code.trim() : null;
    if (data.type !== undefined) updatePayload.type = data.type;
    if (data.requiredThreshold !== undefined)
      updatePayload.requiredThreshold = data.requiredThreshold.toFixed(2);
    if (data.personalTarget !== undefined)
      updatePayload.personalTarget = data.personalTarget ? data.personalTarget.toFixed(2) : null;
    if (data.unitWeight !== undefined) updatePayload.unitWeight = data.unitWeight;
    if (data.expectedClasses !== undefined) updatePayload.expectedClasses = data.expectedClasses;
    if (data.checkpointEstimate !== undefined) updatePayload.checkpointEstimate = data.checkpointEstimate;
    if (data.instructor !== undefined)
      updatePayload.instructor = data.instructor ? data.instructor.trim() : null;
    if (data.room !== undefined) updatePayload.room = data.room ? data.room.trim() : null;

    const [updatedSubject] = await db
      .update(subjects)
      .set(updatePayload)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .returning();

    return res.status(200).json({ subject: updatedSubject });
  } catch (error) {
    console.error('Error updating subject:', error);
    return res.status(500).json({ error: 'Failed to update subject' });
  }
});

/**
 * DELETE /api/subjects/:id - Safe non-destructive subject archival
 * Preserves historical sessions, baselines, and audit logs.
 */
attendanceRouter.delete('/subjects/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const [existing] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    const [archivedSubject] = await db
      .update(subjects)
      .set({
        isArchived: true,
        updatedAt: new Date(),
      })
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .returning();

    return res.status(200).json({
      success: true,
      message: 'Subject safely archived',
      subject: archivedSubject,
    });
  } catch (error) {
    console.error('Error archiving subject:', error);
    return res.status(500).json({ error: 'Failed to archive subject' });
  }
});

/**
 * PATCH /api/subjects/:id/archive - Explicit subject archival
 */
attendanceRouter.patch('/subjects/:id/archive', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const [existing] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    const [archivedSubject] = await db
      .update(subjects)
      .set({
        isArchived: true,
        updatedAt: new Date(),
      })
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .returning();

    return res.status(200).json({
      success: true,
      message: 'Subject safely archived',
      subject: archivedSubject,
    });
  } catch (error) {
    console.error('Error archiving subject:', error);
    return res.status(500).json({ error: 'Failed to archive subject' });
  }
});

/**
 * PATCH /api/subjects/:id/unarchive - Unarchive subject
 */
attendanceRouter.patch('/subjects/:id/unarchive', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const [existing] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    if (!existing.isArchived) {
      return res.status(200).json({
        success: true,
        message: 'Subject is already active',
        subject: existing,
      });
    }

    // Check duplicate among active subjects in semester
    const duplicateConditions = [
      eq(subjects.userId, req.user!.id),
      eq(subjects.semesterId, existing.semesterId),
      eq(subjects.isArchived, false),
      ne(subjects.id, id),
    ];

    if (existing.code && existing.code.trim().length > 0) {
      duplicateConditions.push(
        or(
          sql`LOWER(${subjects.name}) = LOWER(${existing.name.trim()})`,
          sql`LOWER(${subjects.code}) = LOWER(${existing.code.trim()})`
        )!
      );
    } else {
      duplicateConditions.push(sql`LOWER(${subjects.name}) = LOWER(${existing.name.trim()})`);
    }

    const duplicate = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(...duplicateConditions))
      .limit(1);

    if (duplicate.length > 0) {
      return res.status(409).json({
        error: 'Cannot unarchive: an active subject with this name or code already exists in this semester',
      });
    }

    const [unarchivedSubject] = await db
      .update(subjects)
      .set({
        isArchived: false,
        updatedAt: new Date(),
      })
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.user!.id)))
      .returning();

    return res.status(200).json({
      success: true,
      message: 'Subject unarchived successfully',
      subject: unarchivedSubject,
    });
  } catch (error) {
    console.error('Error unarchiving subject:', error);
    return res.status(500).json({ error: 'Failed to unarchive subject' });
  }
});

/* -------------------------------------------------------------------------- */
/* Baseline Endpoints                                                         */
/* -------------------------------------------------------------------------- */

/**
 * POST /api/subjects/:subjectId/baselines - Create an attendance baseline
 */
attendanceRouter.post('/subjects/:subjectId/baselines', async (req: Request, res: Response) => {
  const { subjectId } = req.params;
  const parseResult = createBaselineSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  // Validate exact counts rule
  if (data.baselineMethod === 'exact_counts') {
    if (data.attendedUnits === undefined || data.conductedUnits === undefined) {
      return res.status(400).json({
        error: 'Exact counts baseline requires both attendedUnits and conductedUnits',
      });
    }
    if (data.attendedUnits > data.conductedUnits) {
      return res.status(400).json({
        error: 'Attended units cannot exceed conducted units',
      });
    }
  }

  try {
    // Verify subject ownership
    const [subject] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, req.user!.id)))
      .limit(1);

    if (!subject) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    if (await afterLastWorkingDay(subjectId, req.user!.id, data.effectiveDate)) {
      return res.status(400).json({ error: 'Attendance tracking ends on the last working day.' });
    }

    const [newBaseline] = await db
      .insert(attendanceBaselines)
      .values({
        subjectId,
        userId: req.user!.id,
        baselineMethod: data.baselineMethod,
        effectiveDate: data.effectiveDate,
        attendedUnits: data.attendedUnits,
        conductedUnits: data.conductedUnits,
        reportedPercentage: data.reportedPercentage ? data.reportedPercentage.toFixed(2) : undefined,
        sourceType: data.sourceType,
        confidenceLevel: data.confidenceLevel,
        notes: data.notes,
      })
      .returning();

    // Log baseline creation in audit trail
    await db.insert(sessionAuditLogs).values({
      subjectId,
      userId: req.user!.id,
      action: 'baseline_created',
      reason: `Created ${data.baselineMethod} baseline effective ${data.effectiveDate}`,
    });

    return res.status(201).json({ baseline: newBaseline });
  } catch (error) {
    console.error('Error creating baseline:', error);
    return res.status(500).json({ error: 'Failed to record attendance baseline' });
  }
});

/* -------------------------------------------------------------------------- */
/* Class Session Ledger Endpoints                                             */
/* -------------------------------------------------------------------------- */

/**
 * GET /api/sessions - List class sessions with filters
 */
attendanceRouter.get('/sessions', async (req: Request, res: Response) => {
  const { subjectId, date, startDate, endDate } = req.query;

  try {
    const conditions = [eq(classSessions.userId, req.user!.id)];

    if (subjectId && typeof subjectId === 'string') {
      conditions.push(eq(classSessions.subjectId, subjectId));
    }
    if (date && typeof date === 'string') {
      conditions.push(eq(classSessions.sessionDate, date));
    }

    const sessionsList = await db
      .select({
        id: classSessions.id,
        subjectId: classSessions.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        subjectType: subjects.type,
        sessionDate: classSessions.sessionDate,
        periodNumber: classSessions.periodNumber,
        startTime: classSessions.startTime,
        endTime: classSessions.endTime,
        status: classSessions.status,
        outcome: classSessions.outcome,
        units: classSessions.units,
        sourceType: classSessions.sourceType,
        notes: classSessions.notes,
        createdAt: classSessions.createdAt,
        updatedAt: classSessions.updatedAt,
      })
      .from(classSessions)
      .innerJoin(subjects, eq(classSessions.subjectId, subjects.id))
      .innerJoin(semesters, eq(subjects.semesterId, semesters.id))
      .where(and(...conditions, lte(classSessions.sessionDate, attendanceToday()), or(isNull(semesters.lastWorkingDay), lte(classSessions.sessionDate, semesters.lastWorkingDay))))
      .orderBy(desc(classSessions.sessionDate), desc(classSessions.periodNumber));

    return res.status(200).json({ sessions: sessionsList });
  } catch (error) {
    console.error('Error fetching sessions:', error);
    return res.status(500).json({ error: 'Failed to retrieve class sessions' });
  }
});

/**
 * DELETE /api/sessions/:id - Remove a session from the ledger
 */
attendanceRouter.delete('/sessions/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const [existing] = await db
      .select()
      .from(classSessions)
      .where(and(eq(classSessions.id, id), eq(classSessions.userId, req.user!.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Session not found' });
    }

    await db.delete(classSessions).where(eq(classSessions.id, id));
    return res.status(200).json({ success: true, message: 'Class session removed' });
  } catch (error) {
    console.error('Error deleting session:', error);
    return res.status(500).json({ error: 'Failed to delete session' });
  }
});

/**
 * POST /api/sessions - Record or upsert a class session
 */
attendanceRouter.post('/sessions', async (req: Request, res: Response) => {
  const parseResult = logSessionSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  try {
    // Verify subject ownership and retrieve unit weight
    const [subject] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, data.subjectId), eq(subjects.userId, req.user!.id)))
      .limit(1);

    if (!subject) {
      return res.status(404).json({ error: 'Subject not found' });
    }

    if (await afterLastWorkingDay(data.subjectId, req.user!.id, data.sessionDate)) {
      return res.status(400).json({ error: 'Attendance tracking ends on the last working day.' });
    }

    const units = data.units || subject.unitWeight;

    // Check if session already exists for this composite slot
    const [existing] = await db
      .select()
      .from(classSessions)
      .where(
        and(
          eq(classSessions.userId, req.user!.id),
          eq(classSessions.subjectId, data.subjectId),
          eq(classSessions.sessionDate, data.sessionDate),
          eq(classSessions.periodNumber, data.periodNumber)
        )
      )
      .limit(1);

    if (existing) {
      // Update existing session and log audit record if outcome changed
      const [updatedSession] = await db
        .update(classSessions)
        .set({
          status: data.status,
          outcome: data.outcome,
          units,
          startTime: data.startTime || existing.startTime,
          endTime: data.endTime || existing.endTime,
          notes: data.notes || existing.notes,
          updatedAt: new Date(),
        })
        .where(eq(classSessions.id, existing.id))
        .returning();

      if (existing.outcome !== data.outcome) {
        await db.insert(sessionAuditLogs).values({
          classSessionId: existing.id,
          subjectId: data.subjectId,
          userId: req.user!.id,
          action: 'outcome_change',
          previousOutcome: existing.outcome,
          newOutcome: data.outcome,
          reason: 'Daily attendance update',
        });
      }

      return res.status(200).json({ session: updatedSession, updated: true });
    }

    // Insert fresh session
    const [newSession] = await db
      .insert(classSessions)
      .values({
        subjectId: data.subjectId,
        userId: req.user!.id,
        sessionDate: data.sessionDate,
        periodNumber: data.periodNumber,
        status: data.status,
        outcome: data.outcome,
        units,
        startTime: data.startTime,
        endTime: data.endTime,
        notes: data.notes,
      })
      .returning();

    return res.status(201).json({ session: newSession, created: true });
  } catch (error) {
    console.error('Error logging class session:', error);
    return res.status(500).json({ error: 'Failed to record attendance session' });
  }
});

/**
 * POST /api/sessions/:id/correct - Audited correction of a previously recorded session
 */
attendanceRouter.post('/sessions/:id/correct', async (req: Request, res: Response) => {
  const { id } = req.params;
  const parseResult = correctSessionSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const { outcome, status, reason } = parseResult.data;

  try {
    const [existing] = await db
      .select()
      .from(classSessions)
      .where(and(eq(classSessions.id, id), eq(classSessions.userId, req.user!.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Session not found' });
    }

    if (existing.sessionDate > attendanceToday()) return res.status(400).json({ error: 'Cannot correct future attendance.' });
    if (await afterLastWorkingDay(existing.subjectId, req.user!.id, existing.sessionDate)) {
      return res.status(400).json({ error: 'Attendance tracking ends on the last working day.' });
    }

    const previousOutcome = existing.outcome;
    const previousStatus = existing.status;
    const newStatus = status || existing.status;

    const [updatedSession] = await db
      .update(classSessions)
      .set({
        outcome,
        status: newStatus,
        updatedAt: new Date(),
      })
      .where(eq(classSessions.id, id))
      .returning();

    // Record auditable correction
    await db.insert(sessionAuditLogs).values({
      classSessionId: existing.id,
      subjectId: existing.subjectId,
      userId: req.user!.id,
      action: 'correction',
      previousOutcome,
      newOutcome: outcome,
      previousStatus,
      newStatus,
      reason,
    });

    return res.status(200).json({ session: updatedSession, corrected: true });
  } catch (error) {
    console.error('Error correcting session:', error);
    return res.status(500).json({ error: 'Failed to record correction' });
  }
});

/* -------------------------------------------------------------------------- */
/* Calculation & Summary Endpoints                                            */
/* -------------------------------------------------------------------------- */

/**
 * GET /api/subjects/:subjectId/stats - Get deterministic calculation stats for a subject
 */
attendanceRouter.get('/subjects/:subjectId/stats', async (req: Request, res: Response) => {
  const { subjectId } = req.params;

  try {
    const stats = await computeSubjectAttendance(subjectId, req.user!.id);
    return res.status(200).json(stats);
  } catch (error: any) {
    if (error.message === 'Subject not found') {
      return res.status(404).json({ error: 'Subject not found' });
    }
    console.error('Error calculating subject stats:', error);
    return res.status(500).json({ error: 'Failed to calculate attendance statistics' });
  }
});

/**
 * GET /api/attendance/overview & GET /api/overview - Aggregated overview across all subjects in active semester
 */
attendanceRouter.get(['/overview', '/attendance/overview'], async (req: Request, res: Response) => {
  try {
    const { semesterId } = req.query;

    let targetSemester;
    if (semesterId && typeof semesterId === 'string') {
      [targetSemester] = await db
        .select()
        .from(semesters)
        .where(and(eq(semesters.id, semesterId), eq(semesters.userId, req.user!.id)))
        .limit(1);
    } else {
      [targetSemester] = await db
        .select()
        .from(semesters)
        .where(and(eq(semesters.userId, req.user!.id), eq(semesters.status, 'active')))
        .orderBy(desc(semesters.createdAt))
        .limit(1);

      // If no active semester found, fallback to latest created semester
      if (!targetSemester) {
        [targetSemester] = await db
          .select()
          .from(semesters)
          .where(eq(semesters.userId, req.user!.id))
          .orderBy(desc(semesters.createdAt))
          .limit(1);
      }
    }

    if (!targetSemester) {
      return res.status(200).json({ activeSemester: null, overview: [] });
    }

    // 2. Fetch subjects for target semester
    const userSubjects = await db
      .select()
      .from(subjects)
      .where(
        and(
          eq(subjects.userId, req.user!.id),
          eq(subjects.semesterId, targetSemester.id),
          eq(subjects.isArchived, false)
        )
      )
      .orderBy(subjects.name);

    // 3. Compute stats for each subject concurrently
    const statsPromises = userSubjects.map((s) =>
      computeSubjectAttendance(s.id, req.user!.id).catch((err) => {
        console.error(`Error computing stats for subject ${s.id}:`, err);
        return null;
      })
    );

    const statsResults = await Promise.all(statsPromises);
    const validStats = statsResults.filter(Boolean);

    return res.status(200).json({
      activeSemester: targetSemester,
      overview: validStats,
    });
  } catch (error) {
    console.error('Error generating attendance overview:', error);
    return res.status(500).json({ error: 'Failed to generate attendance overview' });
  }
});
