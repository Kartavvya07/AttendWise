import { eq, and, gt, gte, desc } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  subjects,
  attendanceBaselines,
  classSessions,
  type Subject,
  type AttendanceBaseline,
  type ClassSession,
} from '../db/schema/index.js';
import {
  calculateAttendanceSummary,
  calculatePercentageOnlySummary,
  type AttendanceSummary,
  type PercentageOnlySummary,
} from '../../core/attendance/calculator.js';

export interface SubjectStatsResponse {
  subject: Subject;
  baseline: AttendanceBaseline | null;
  summary: AttendanceSummary | PercentageOnlySummary;
  activeSessionsCount: number;
  coveredHistoricalSessionsCount: number;
}

/**
 * Computes deterministic attendance summary for a subject, respecting
 * the baseline effective date horizon to strictly prevent double-counting.
 */
export async function computeSubjectAttendance(
  subjectId: string,
  userId: string
): Promise<SubjectStatsResponse> {
  // 1. Verify subject ownership
  const [subject] = await db
    .select()
    .from(subjects)
    .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
    .limit(1);

  if (!subject) {
    throw new Error('Subject not found');
  }

  const targetPercentage = Number(subject.requiredThreshold);

  // 2. Fetch the latest baseline for the subject
  const [latestBaseline] = await db
    .select()
    .from(attendanceBaselines)
    .where(and(eq(attendanceBaselines.subjectId, subjectId), eq(attendanceBaselines.userId, userId)))
    .orderBy(desc(attendanceBaselines.effectiveDate), desc(attendanceBaselines.createdAt))
    .limit(1);

  // Fetch all sessions for this subject
  const allSessions = await db
    .select()
    .from(classSessions)
    .where(and(eq(classSessions.subjectId, subjectId), eq(classSessions.userId, userId)))
    .orderBy(classSessions.sessionDate, classSessions.periodNumber);

  // Case A: No baseline exists (treat as clean start from 0)
  if (!latestBaseline) {
    let attended = 0;
    let conducted = 0;
    let unknown = 0;

    for (const session of allSessions) {
      if (session.status === 'cancelled' || session.outcome === 'cancelled') {
        continue;
      }
      const units = session.units || 1;
      if (session.outcome === 'attended') {
        attended += units;
        conducted += units;
      } else if (session.outcome === 'absent') {
        conducted += units;
      } else if (session.outcome === 'unknown') {
        unknown += units;
      }
    }

    const summary = calculateAttendanceSummary({
      attendedUnits: attended,
      conductedUnits: conducted,
      targetPercentage,
      unknownUnits: unknown,
    });

    return {
      subject,
      baseline: null,
      summary,
      activeSessionsCount: allSessions.length,
      coveredHistoricalSessionsCount: 0,
    };
  }

  // Case B: Percentage-only baseline
  if (latestBaseline.baselineMethod === 'percentage_only') {
    const reportedPercentage = latestBaseline.reportedPercentage
      ? Number(latestBaseline.reportedPercentage)
      : 100.0;

    const summary = calculatePercentageOnlySummary(reportedPercentage, targetPercentage);

    return {
      subject,
      baseline: latestBaseline,
      summary,
      activeSessionsCount: 0,
      coveredHistoricalSessionsCount: allSessions.length,
    };
  }

  // Case C: Date-aware Exact Counts or Start from Today or Reconstruction
  let baseAttended = 0;
  let baseConducted = 0;
  const effectiveDate = latestBaseline.effectiveDate;

  if (latestBaseline.baselineMethod === 'exact_counts') {
    baseAttended = latestBaseline.attendedUnits || 0;
    baseConducted = latestBaseline.conductedUnits || 0;
  } else if (latestBaseline.baselineMethod === 'start_from_today') {
    baseAttended = 0;
    baseConducted = 0;
  } else if (latestBaseline.baselineMethod === 'historical_reconstruction') {
    baseAttended = 0;
    baseConducted = 0;
  }

  let activeAttended = baseAttended;
  let activeConducted = baseConducted;
  let unknown = 0;
  let activeSessionsCount = 0;
  let coveredHistoricalCount = 0;

  for (const session of allSessions) {
    // If reconstruction: all sessions are active
    if (latestBaseline.baselineMethod === 'historical_reconstruction') {
      if (session.status === 'cancelled' || session.outcome === 'cancelled') {
        continue;
      }
      activeSessionsCount++;
      const units = session.units || 1;
      if (session.outcome === 'attended') {
        activeAttended += units;
        activeConducted += units;
      } else if (session.outcome === 'absent') {
        activeConducted += units;
      } else if (session.outcome === 'unknown') {
        unknown += units;
      }
      continue;
    }

    // Horizon Rule: Sessions on or before effectiveDate are covered by the baseline
    if (session.sessionDate <= effectiveDate) {
      coveredHistoricalCount++;
      // Strictly excluded from active tally to prevent double counting
      continue;
    }

    // Sessions after effectiveDate are added to the baseline
    activeSessionsCount++;
    if (session.status === 'cancelled' || session.outcome === 'cancelled') {
      continue;
    }
    const units = session.units || 1;
    if (session.outcome === 'attended') {
      activeAttended += units;
      activeConducted += units;
    } else if (session.outcome === 'absent') {
      activeConducted += units;
    } else if (session.outcome === 'unknown') {
      unknown += units;
    }
  }

  const summary = calculateAttendanceSummary({
    attendedUnits: activeAttended,
    conductedUnits: activeConducted,
    targetPercentage,
    unknownUnits: unknown,
  });

  return {
    subject,
    baseline: latestBaseline,
    summary,
    activeSessionsCount,
    coveredHistoricalSessionsCount: coveredHistoricalCount,
  };
}
