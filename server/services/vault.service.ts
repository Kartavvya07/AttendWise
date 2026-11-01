import { eq, and, desc } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  certificates,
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

/**
 * Creates certificate metadata.
 */
export async function createCertificate(data: CreateCertificateInput): Promise<Certificate> {
  const coverage = data.coverageType || detectCoverageType({
    startTime: data.startTime,
    endTime: data.endTime,
    wording: data.notes,
  });

  const [cert] = await db
    .insert(certificates)
    .values({
      userId: data.userId,
      eventName: data.eventName,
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
    .select({ id: semesters.id })
    .from(semesters)
    .where(and(eq(semesters.id, data.semesterId), eq(semesters.userId, data.userId)))
    .limit(1);

  if (!sem) {
    throw new Error('Semester not found or access denied');
  }

  // 3. Create claim in 'pending' status
  const [claim] = await db
    .insert(attendanceClaims)
    .values({
      userId: data.userId,
      certificateId: data.certificateId,
      semesterId: data.semesterId,
      status: 'pending',
      claimNotes: data.claimNotes || null,
    })
    .returning();

  // 4. Create claim items
  for (const item of data.items) {
    await db.insert(attendanceClaimItems).values({
      claimId: claim.id,
      subjectId: item.subjectId,
      sessionDate: item.sessionDate,
      periodNumber: item.periodNumber || 1,
      timetableEntryId: item.timetableEntryId || null,
      units: item.units || 1,
      status: 'pending',
    });
  }

  // 5. Initial audit log
  await db.insert(claimAuditLogs).values({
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
    .where(
      and(
        eq(attendanceClaims.userId, userId),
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

