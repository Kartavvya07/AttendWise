import { attendanceToday } from '../../lib/attendanceDate.js';
import { matchingEvent, duplicateMessage } from '../../lib/certificateDuplicate.js';
import { eq, and, desc, gt, gte, lt, lte, inArray, ne, notExists, or, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  users,
  certificates,
  certificateDocuments,
  attendanceBaselines,
  attendanceClaims,
  attendanceClaimItems,
  claimAuditLogs,
  subjects,
  semesters,
  classSessions,
  type Certificate,
  type AttendanceClaim,
} from '../db/schema/index.js';
import { computeSubjectAttendance } from './attendance.service.js';
import { calculatePercentage } from '../../core/attendance/calculator.js';

export interface CoverageDetectionInput {
  startTime?: string | null;
  endTime?: string | null;
  wording?: string | null;
}

export type CoverageType = 'time_slot' | 'full_day' | 'unspecified';

/**
 * Detects certificate coverage according to strict product rules:
 * - Explicit start and end times -> suggest time_slot.
 * - Explicit full-day wording -> suggest full_day.
 * - Date alone without timing or explicit wording -> unspecified (requires student confirmation).
 * - Never automatically assume full-day coverage merely because a date exists.
 */
export function detectCoverageType(input: CoverageDetectionInput): CoverageType {
  const { startTime, endTime, wording } = input;

  if (startTime && endTime && startTime.trim().length > 0 && endTime.trim().length > 0) {
    return 'time_slot';
  }

  if (wording) {
    const lower = wording.toLowerCase();
    if (
      lower.includes('full day') ||
      lower.includes('all day') ||
      lower.includes('whole day') ||
      lower.includes('entire day')
    ) {
      return 'full_day';
    }
  }

  return 'unspecified';
}

export interface CreateCertificateInput {
  userId: string;
  eventName: string;
  activityPoints?: number | null;
  organizer?: string | null;
  recipientName?: string | null;
  issueDate?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  credentialId?: string | null;
  documentPath?: string | null;
  documentOriginalName?: string | null;
  documentMimeType?: string | null;
  documentSizeBytes?: number | null;
  coverageType?: CoverageType;
  notes?: string | null;
}

type VaultTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class DuplicateCertificateError extends Error {}

const eventFields = {
  eventName: certificates.eventName, startDate: certificates.startDate, endDate: certificates.endDate,
};

export async function checkDocument(userId: string, content: Buffer, store: typeof db | VaultTransaction = db) {
  const [match] = await store.select(eventFields).from(certificates)
    .innerJoin(certificateDocuments, eq(certificateDocuments.certificateId, certificates.id))
    .where(and(eq(certificates.userId, userId), eq(certificates.documentSizeBytes, content.length),
      eq(certificateDocuments.content, content))).limit(1);
  if (match) throw new DuplicateCertificateError(duplicateMessage(match));
}

export async function createCertificate(data: CreateCertificateInput, store?: VaultTransaction, content?: Buffer): Promise<Certificate> {
  if (!store) return db.transaction(tx => createCertificate(data, tx, content));
  // Serialize checks and inserts for this account, including simultaneous uploads from different tabs.
  await store.select({ id: users.id }).from(users).where(eq(users.id, data.userId)).for('update');
  if (content) await checkDocument(data.userId, content, store);
  const saved = await store.select(eventFields).from(certificates).where(eq(certificates.userId, data.userId));
  const match = matchingEvent(saved, data);
  if (match) throw new DuplicateCertificateError(duplicateMessage(match));

  const coverage = data.coverageType || detectCoverageType({
    startTime: data.startTime,
    endTime: data.endTime,
    wording: data.notes,
  });

  const [cert] = await store
    .insert(certificates)
    .values({
      userId: data.userId,
      eventName: data.eventName,
      activityPoints: data.activityPoints?.toFixed(2) ?? null,
      organizer: data.organizer || null,
      recipientName: data.recipientName || null,
      issueDate: data.issueDate || null,
      startDate: data.startDate || null,
      endDate: data.endDate || null,
      startTime: data.startTime || null,
      endTime: data.endTime || null,
      credentialId: data.credentialId || null,
      documentPath: data.documentPath || null,
      documentOriginalName: data.documentOriginalName || null,
      documentMimeType: data.documentMimeType || null,
      documentSizeBytes: data.documentSizeBytes || null,
      coverageType: coverage,
      notes: data.notes || null,
    })
    .returning();

  return cert;
}

export interface CreateClaimInput {
  userId: string;
  certificateId: string;
  semesterId: string;
  claimNotes?: string | null;
  items: Array<{
    subjectId: string;
    sessionDate: string;
    periodNumber?: number;
    timetableEntryId?: string | null;
    units?: number;
  }>;
}

export async function saveUploadedCertificate(
  data: CreateCertificateInput,
  attendance?: { semesterId: string; sessionIds: string[] },
  content?: Buffer,
) {
  return db.transaction(async (tx) => {
    const certificate = await createCertificate(data, tx, content);
    if (content) await tx.insert(certificateDocuments).values({ certificateId: certificate.id, content });
    if (!attendance?.sessionIds.length || !certificate.startDate) {
      return { certificate, claim: null, claimedDates: [] };
    }

    return linkSessions(tx, data.userId, certificate, attendance);
  });
}

type EventDates = { eventName?: string; startDate: string; endDate: string | null };

export async function changeCertificate(userId: string, id: string, dates: EventDates | null, unlink: boolean) {
  return db.transaction(async tx => {
    // Use the same lock as uploads so a date change cannot introduce a duplicate.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
    const [cert] = await tx.select().from(certificates)
      .where(and(eq(certificates.userId, userId), eq(certificates.id, id))).for('update');
    if (!cert) return { error: 'Certificate not found', status: 404 };
    if (dates) {
      const others = await tx.select(eventFields).from(certificates)
        .where(and(eq(certificates.userId, userId), ne(certificates.id, id)));
      const match = matchingEvent(others, { eventName: cert.eventName, ...dates });
      if (match) return { error: duplicateMessage(match), status: 409 };
    }
    const claims = await tx.select().from(attendanceClaims)
      .where(eq(attendanceClaims.certificateId, id)).orderBy(attendanceClaims.id).for('update');
    if (claims.length && !unlink) {
      return { error: 'Cannot delete certificate with existing attendance claims. Confirm removal of linked attendance first.', status: 400 };
    }
    const items = claims.length ? await tx.select().from(attendanceClaimItems)
      .where(inArray(attendanceClaimItems.claimId, claims.map(c => c.id))).for('update') : [];
    const removed = items.filter(item => !dates || item.sessionDate < dates.startDate ||
      item.sessionDate > (dates.endDate || dates.startDate));
    const verified = 'institution_verified_approved';
    if (removed.some(item => item.status === verified) ||
        claims.some(c => c.status === verified && (!dates || removed.some(i => i.claimId === c.id)))) {
      return { error: 'This change would remove institution-verified attendance.', status: 409 };
    }
    if (removed.length) await tx.delete(attendanceClaimItems).where(inArray(attendanceClaimItems.id, removed.map(i => i.id)));
    for (const claim of claims) {
      const kept = items.filter(i => i.claimId === claim.id && !removed.includes(i));
      if (!kept.length) await tx.delete(attendanceClaims).where(eq(attendanceClaims.id, claim.id));
      else if (removed.some(i => i.claimId === claim.id)) {
        const status = kept.every(i => i.status === kept[0].status) ? kept[0].status : 'pending';
        await tx.update(attendanceClaims).set({ status, updatedAt: new Date() }).where(eq(attendanceClaims.id, claim.id));
      }
    }
    if (!dates) {
      await tx.delete(certificates).where(eq(certificates.id, id));
      return { certificate: cert };
    }
    const [updated] = await tx.update(certificates).set({ ...dates, updatedAt: new Date() })
      .where(eq(certificates.id, id)).returning();
    return { certificate: updated };
  });
}

export async function linkCertificate(userId: string, id: string, attendance: { semesterId: string; sessionIds: string[] }) {
  return db.transaction(async tx => {
    const [certificate] = await tx.select().from(certificates)
      .where(and(eq(certificates.userId, userId), eq(certificates.id, id))).for('update');
    if (!certificate?.startDate) return null;
    return linkSessions(tx, userId, certificate, attendance);
  });
}

async function linkSessions(tx: VaultTransaction, userId: string, certificate: Certificate,
  attendance: { semesterId: string; sessionIds: string[] }) {
  const [semester] = await tx.select({ id: semesters.id, cutoff: semesters.lastWorkingDay }).from(semesters)
    .where(and(eq(semesters.id, attendance.semesterId), eq(semesters.userId, userId)))
    .for('update');
  if (!semester) throw new Error('Semester not found or access denied');

  const sessions = await tx.select({
    subjectId: classSessions.subjectId,
    sessionDate: classSessions.sessionDate,
    periodNumber: classSessions.periodNumber,
    units: classSessions.units,
  }).from(classSessions)
    .innerJoin(subjects, eq(subjects.id, classSessions.subjectId))
    .where(and(
      inArray(classSessions.id, attendance.sessionIds),
      lte(classSessions.sessionDate, attendanceToday()),
      semester.cutoff ? lte(classSessions.sessionDate, semester.cutoff) : undefined,
      eq(classSessions.userId, userId),
      eq(subjects.semesterId, semester.id),
      eq(classSessions.status, 'conducted'),
      eq(classSessions.outcome, 'absent'),
      gte(classSessions.sessionDate, certificate.startDate),
      lte(classSessions.sessionDate, certificate.endDate || certificate.startDate!),
      certificate.startTime && certificate.endTime ? and(
        lt(classSessions.startTime, certificate.endTime),
        gt(classSessions.endTime, certificate.startTime),
      ) : undefined,
      notExists(tx.select({ id: attendanceClaimItems.id }).from(attendanceClaimItems)
        .innerJoin(attendanceClaims, eq(attendanceClaims.id, attendanceClaimItems.claimId))
        .where(and(
          eq(attendanceClaims.userId, userId),
          ne(attendanceClaimItems.status, 'rejected'),
          eq(attendanceClaimItems.subjectId, classSessions.subjectId),
          eq(attendanceClaimItems.sessionDate, classSessions.sessionDate),
          eq(attendanceClaimItems.periodNumber, classSessions.periodNumber),
        ))),
    ));

  const claim = sessions.length ? await insertClaim(tx, {
    userId,
    certificateId: certificate.id,
    semesterId: semester.id,
    items: sessions,
  }) : null;
  return { certificate, claim, claimedDates: [...new Set(sessions.map((session) => session.sessionDate))].sort() };
}

/**
 * Creates an attendance claim with claim items and initializes the audit trail.
 */
export async function submitClaim(data: CreateClaimInput): Promise<AttendanceClaim> {
  // 1. Verify certificate belongs to user
  const [cert] = await db
    .select({ id: certificates.id })
    .from(certificates)
    .where(and(eq(certificates.id, data.certificateId), eq(certificates.userId, data.userId)))
    .limit(1);

  if (!cert) {
    throw new Error('Certificate not found or access denied');
  }

  // 2. Verify semester belongs to user
  const [sem] = await db
    .select({ id: semesters.id, cutoff: semesters.lastWorkingDay })
    .from(semesters)
    .where(and(eq(semesters.id, data.semesterId), eq(semesters.userId, data.userId)))
    .limit(1);

  if (!sem) {
    throw new Error('Semester not found or access denied');
  }

  if (data.items.some(item => item.sessionDate > attendanceToday())) throw new Error('Cannot claim future attendance.');
  if (sem.cutoff && data.items.some(item => item.sessionDate > sem.cutoff!)) {
    throw new Error('Attendance tracking ends on the last working day.');
  }
  return db.transaction((tx) => insertClaim(tx, data));
}

async function insertClaim(tx: VaultTransaction, data: CreateClaimInput) {
  const [claim] = await tx
    .insert(attendanceClaims)
    .values({
      userId: data.userId,
      certificateId: data.certificateId,
      semesterId: data.semesterId,
      status: 'pending',
      claimNotes: data.claimNotes || null,
    })
    .returning();

  await tx.insert(attendanceClaimItems).values(data.items.map((item) => ({
    claimId: claim.id,
    subjectId: item.subjectId,
    sessionDate: item.sessionDate,
    periodNumber: item.periodNumber || 1,
    timetableEntryId: item.timetableEntryId || null,
    units: item.units || 1,
    status: 'pending',
  })));

  await tx.insert(claimAuditLogs).values({
    claimId: claim.id,
    userId: data.userId,
    previousStatus: null,
    newStatus: 'pending',
    changedByRole: 'student',
    reason: 'Claim submitted by student',
  });

  return claim;
}

/**
 * Claim governance status transition.
 * Enforces:
 * - A student CANNOT independently grant 'institution_verified_approved'.
 * - Students can transition: 'pending' -> 'student_reported_approved' or 'pending' -> 'rejected'.
 * - Only 'institution_verified_approved' can ever affect official attendance calculations.
 */
export async function updateClaimStatus(
  userId: string,
  claimId: string,
  newStatus: 'pending' | 'student_reported_approved' | 'institution_verified_approved' | 'rejected',
  reason?: string,
  role: 'student' | 'institution' = 'student'
): Promise<AttendanceClaim> {
  const [claim] = await db
    .select()
    .from(attendanceClaims)
    .where(and(eq(attendanceClaims.id, claimId), eq(attendanceClaims.userId, userId)))
    .limit(1);

  if (!claim) {
    throw new Error('Claim not found or access denied');
  }

  // Strict Governance Gate: Students cannot grant institution verification
  if (newStatus === 'institution_verified_approved' && role === 'student') {
    throw new Error('Students cannot independently grant institution-verified attendance credit');
  }

  const previousStatus = claim.status;

  const [updated] = await db
    .update(attendanceClaims)
    .set({
      status: newStatus,
      reviewedBy: role === 'institution' ? 'Authorized Institutional Official' : undefined,
      reviewedAt: new Date(),
      rejectionReason: newStatus === 'rejected' ? reason || 'Claim rejected' : null,
      updatedAt: new Date(),
    })
    .where(eq(attendanceClaims.id, claimId))
    .returning();

  // Update claim items status
  await db
    .update(attendanceClaimItems)
    .set({ status: newStatus, updatedAt: new Date() })
    .where(eq(attendanceClaimItems.claimId, claimId));

  // Record audit log
  await db.insert(claimAuditLogs).values({
    claimId,
    userId,
    previousStatus,
    newStatus,
    changedByRole: role,
    reason: reason || `Status changed from ${previousStatus} to ${newStatus}`,
  });

  return updated;
}

/**
 * Computes provisional attendance separating official actuals from student-reported provisional credits.
 */
export async function getProvisionalAttendanceSummary(
  userId: string,
  subjectId: string
) {
  // Official attendance
  const official = await computeSubjectAttendance(subjectId, userId);

  let officialAttended = 0;
  let officialConducted = 0;
  let officialPct = 100.0;

  if ('attendedUnits' in official.summary && official.summary.conductedUnits !== undefined) {
    officialAttended = official.summary.attendedUnits;
    officialConducted = official.summary.conductedUnits;
    officialPct = official.summary.currentPercentage;
  }

  // Gather claims items for this subject
  const claimItems = await db
    .select({
      id: attendanceClaimItems.id,
      units: attendanceClaimItems.units,
      status: attendanceClaimItems.status,
    })
    .from(attendanceClaimItems)
    .innerJoin(attendanceClaims, eq(attendanceClaimItems.claimId, attendanceClaims.id))
    .innerJoin(semesters, eq(semesters.id, attendanceClaims.semesterId))
    .where(
      and(
        eq(attendanceClaims.userId, userId),
        lte(attendanceClaimItems.sessionDate, attendanceToday()),
        or(isNull(semesters.lastWorkingDay), lte(attendanceClaimItems.sessionDate, semesters.lastWorkingDay)),
        eq(attendanceClaimItems.subjectId, subjectId)
      )
    );

  let studentReportedUnits = 0;
  let institutionVerifiedUnits = 0;
  let pendingUnits = 0;

  for (const item of claimItems) {
    if (item.status === 'student_reported_approved') {
      studentReportedUnits += item.units;
    } else if (item.status === 'institution_verified_approved') {
      institutionVerifiedUnits += item.units;
    } else if (item.status === 'pending') {
      pendingUnits += item.units;
    }
  }

  // Official attendance does NOT include studentReportedUnits
  // Provisional simulation includes studentReportedUnits clearly labeled
  const provisionalAttended = officialAttended + studentReportedUnits;
  const provisionalPct = calculatePercentage(provisionalAttended, officialConducted);

  return {
    subjectId,
    subjectName: official.subject.name,
    requiredThreshold: Number(official.subject.requiredThreshold),
    official: {
      attendedUnits: officialAttended,
      conductedUnits: officialConducted,
      percentage: officialPct,
    },
    provisionalWithStudentReportedClaims: {
      studentReportedUnits,
      provisionalAttendedUnits: provisionalAttended,
      conductedUnits: officialConducted,
      projectedPercentage: provisionalPct,
      percentageGain: +(provisionalPct - officialPct).toFixed(2),
      isProvisional: true,
      notice: 'Provisional projection only: student-reported claims do not modify official attendance.',
    },
    pendingClaimsUnits: pendingUnits,
  };
}



export async function certificateAttendance(userId: string, semesterId: string) {
  const rows = await db.select({
    certificateId: certificates.id, subjectId: subjects.id, subjectName: subjects.name,
    sessionId: classSessions.id, date: classSessions.sessionDate, units: classSessions.units,
    status: attendanceClaimItems.status,
  }).from(attendanceClaimItems)
    .innerJoin(attendanceClaims, eq(attendanceClaims.id, attendanceClaimItems.claimId))
    .innerJoin(certificates, eq(certificates.id, attendanceClaims.certificateId))
    .innerJoin(subjects, eq(subjects.id, attendanceClaimItems.subjectId))
    .innerJoin(semesters, eq(semesters.id, subjects.semesterId))
    .innerJoin(classSessions, and(
      eq(classSessions.subjectId, subjects.id),
      eq(classSessions.sessionDate, attendanceClaimItems.sessionDate),
      eq(classSessions.periodNumber, attendanceClaimItems.periodNumber)))
    .where(and(eq(attendanceClaims.userId, userId), eq(certificates.userId, userId),
      eq(classSessions.userId, userId), eq(subjects.semesterId, semesterId),
      lte(classSessions.sessionDate, attendanceToday()),
      or(isNull(semesters.lastWorkingDay), lte(classSessions.sessionDate, semesters.lastWorkingDay)),
      eq(attendanceClaims.semesterId, semesterId), eq(classSessions.status, 'conducted'),
      eq(classSessions.outcome, 'absent'))).orderBy(classSessions.sessionDate);
  if (!rows.length) return [];
  const baselines = await db.selectDistinctOn([attendanceBaselines.subjectId], {
    id: attendanceBaselines.subjectId, date: attendanceBaselines.effectiveDate, method: attendanceBaselines.baselineMethod,
  }).from(attendanceBaselines)
    .innerJoin(subjects, eq(subjects.id, attendanceBaselines.subjectId))
    .innerJoin(semesters, eq(semesters.id, subjects.semesterId))
    .where(and(eq(attendanceBaselines.userId, userId), eq(semesters.id, semesterId),
      or(isNull(semesters.lastWorkingDay), lte(attendanceBaselines.effectiveDate, semesters.lastWorkingDay),
        eq(attendanceBaselines.baselineMethod, 'historical_reconstruction'))))
    .orderBy(attendanceBaselines.subjectId, desc(attendanceBaselines.effectiveDate), desc(attendanceBaselines.createdAt));
  return rows.map(row => {
    const baseline = baselines.find(b => b.id === row.subjectId);
    const eligible = !baseline || baseline.method === 'historical_reconstruction' ||
      (baseline.method !== 'percentage_only' && row.date > baseline.date);
    return { ...row, eligible };
  });
}

export async function updateCertificateDay(userId: string, certificateId: string, semesterId: string,
  date: string, status: 'pending' | 'student_reported_approved' | 'rejected', subjectId?: string) {
  return db.transaction(async tx => {
    const [term] = await tx.select({ cutoff: semesters.lastWorkingDay }).from(semesters)
      .where(and(eq(semesters.userId, userId), eq(semesters.id, semesterId)));
    if (!term || (term.cutoff && date > term.cutoff)) return false;
    const links = await tx.select().from(attendanceClaims).where(and(
      eq(attendanceClaims.userId, userId), eq(attendanceClaims.certificateId, certificateId),
      eq(attendanceClaims.semesterId, semesterId))).orderBy(attendanceClaims.id).for('update');
    let found = false;
    for (const link of links) {
      const items = await tx.select().from(attendanceClaimItems).where(eq(attendanceClaimItems.claimId, link.id));
      const day = items.filter(i => i.sessionDate === date && (!subjectId || i.subjectId === subjectId) && i.status !== 'institution_verified_approved');
      if (!day.length) continue;
      found = true;
      const updatedAt = new Date();
      await tx.update(attendanceClaimItems).set({ status, updatedAt })
        .where(inArray(attendanceClaimItems.id, day.map(i => i.id)));
      const uniform = items.every(i => day.includes(i) || i.status === status);
      await tx.update(attendanceClaims).set({ status: uniform ? status : 'pending', updatedAt })
        .where(eq(attendanceClaims.id, link.id));
      await tx.insert(claimAuditLogs).values({ claimId: link.id, userId, previousStatus: day[0].status,
        newStatus: status, changedByRole: 'student', reason: 'Certificate attendance for ' + date + (subjectId ? ' · ' + subjectId : '') });
    }
    return found;
  });
}
