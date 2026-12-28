import { eq, and } from 'drizzle-orm';
import { db } from '../db/client.js';
import { subjects, semesters } from '../db/schema/index.js';
import { computeSubjectAttendance } from './attendance.service.js';
import { getExpectedSessionsForDate, isDateSuppressed } from './calendar.service.js';
import {
  calculatePercentage,
  calculateNeededClasses,
  calculateBunkAllowance,
  projectFutureAttendance,
} from '../../core/attendance/calculator.js';

export interface SubjectRiskAnalysis {
  subjectId: string;
  subjectName: string;
  subjectCode?: string | null;
  requiredThreshold: number;
  personalTarget?: number | null;
  classCounts?: { attended: number; total: number };
  currentAttended: number;
  currentConducted: number;
  currentPercentage: number;
  riskLevel: 'critical' | 'at_risk' | 'safe';
  canMissWithoutDropping: number;
  neededToRecover: number | null;
  canMissBeforePersonalTarget?: number | null;
  neededForPersonalTarget?: number | null;
  isRecoveryImpossible: boolean;
  nextClassScenarios: {
    ifAttended: {
      projectedPercentage: number;
      percentageDelta: number;
    };
    ifMissed: {
      projectedPercentage: number;
      percentageDelta: number;
      wouldDropBelowThreshold: boolean;
    };
  };
}

export interface PeriodProjectionResult {
  startDate: string;
  endDate: string;
  totalCalendarDays: number;
  totalHolidayDays: number;
  subjectProjections: Array<{
    subjectId: string;
    subjectName: string;
    subjectCode?: string | null;
    requiredThreshold: number;
    personalTarget?: number | null;
    currentActual: {
      attendedUnits: number;
      conductedUnits: number;
      percentage: number;
    };
    upcomingClassesCount: number;
    scenarios: {
      attendAll: {
        projectedAttended: number;
        projectedConducted: number;
        projectedPercentage: number;
        meetsTarget: boolean;
        meetsRequiredThreshold: boolean;
        meetsPersonalTarget: boolean | null;
      };
      missAll: {
        projectedAttended: number;
        projectedConducted: number;
        projectedPercentage: number;
        meetsTarget: boolean;
        meetsRequiredThreshold: boolean;
        meetsPersonalTarget: boolean | null;
      };
    };
  }>;
}

/**
 * Computes deterministic risk analysis and next-class impact for all active subjects in a semester.
 */
export async function getPlannerOverview(
  userId: string,
  semesterId: string
): Promise<{ subjects: SubjectRiskAnalysis[]; overallStatus: 'critical' | 'at_risk' | 'safe' }> {
  const activeSubjects = await db
    .select()
    .from(subjects)
    .where(
      and(
        eq(subjects.userId, userId),
        eq(subjects.semesterId, semesterId),
        eq(subjects.isArchived, false)
      )
    )
    .orderBy(subjects.name);

  const analyses: SubjectRiskAnalysis[] = [];
  let worstRisk: 'critical' | 'at_risk' | 'safe' = 'safe';

  for (const sub of activeSubjects) {
    const stats = await computeSubjectAttendance(sub.id, userId);
    const summary = stats.summary;

    const threshold = Number(sub.requiredThreshold);
    const pTarget = sub.personalTarget ? Number(sub.personalTarget) : null;
    const effectiveTarget = pTarget || threshold;

    let attended = 0;
    let conducted = 0;
    let currentPct = 100.0;
    let canMiss = 0;
    let needed: number | null = 0;
    let isImpossible = false;

    if ('attendedUnits' in summary && summary.conductedUnits !== undefined) {
      attended = summary.attendedUnits;
      conducted = summary.conductedUnits;
      currentPct = summary.currentPercentage;
      canMiss = summary.canMissWithoutDropping;
      needed = summary.neededToReachTarget;
      isImpossible = summary.is100PercentImpossible;
    } else if ('reportedPercentage' in summary) {
      currentPct = summary.reportedPercentage;
    }

    // Risk classification
    let riskLevel: 'critical' | 'at_risk' | 'safe' = 'safe';
    if (currentPct < threshold) {
      riskLevel = 'critical';
      worstRisk = 'critical';
    } else if (currentPct - threshold < 5.0 || (pTarget && currentPct < pTarget)) {
      riskLevel = 'at_risk';
      if (worstRisk !== 'critical') worstRisk = 'at_risk';
    }

    // Next class scenario calculations (assuming standard class unit weight = sub.unitWeight)
    const weight = sub.unitWeight || 1;

    // Next class attended
    const ifAttendedPct = calculatePercentage(attended + weight, conducted + weight);
    // Next class missed
    const ifMissedPct = calculatePercentage(attended, conducted + weight);

    let canMissPersonal: number | null = null;
    let neededPersonal: number | null = null;
    if (pTarget !== null && conducted > 0) {
      canMissPersonal = calculateBunkAllowance(attended, conducted, pTarget);
      neededPersonal = calculateNeededClasses(attended, conducted, pTarget).needed;
    }

    analyses.push({
      subjectId: sub.id,
      subjectName: sub.name,
      subjectCode: sub.code,
      requiredThreshold: threshold,
      personalTarget: pTarget,
      classCounts: stats.classCounts,
      currentAttended: attended,
      currentConducted: conducted,
      currentPercentage: currentPct,
      riskLevel,
      canMissWithoutDropping: canMiss,
      neededToRecover: needed,
      canMissBeforePersonalTarget: canMissPersonal,
      neededForPersonalTarget: neededPersonal,
      isRecoveryImpossible: isImpossible,
      nextClassScenarios: {
        ifAttended: {
          projectedPercentage: ifAttendedPct,
          percentageDelta: +(ifAttendedPct - currentPct).toFixed(2),
        },
        ifMissed: {
          projectedPercentage: ifMissedPct,
          percentageDelta: +(ifMissedPct - currentPct).toFixed(2),
          wouldDropBelowThreshold: ifMissedPct < threshold,
        },
      },
    });
  }

  return { subjects: analyses, overallStatus: worstRisk };
}

/**
 * Projects attendance forward over a calendar date range [startDate, endDate],
 * dynamically simulating expected classes according to timetable, holidays, and cancellations.
 * Strictly leaves historical data unchanged.
 */
export async function projectSchedulePeriod(
  userId: string,
  semesterId: string,
  startDateStr: string,
  endDateStr: string
): Promise<PeriodProjectionResult> {
  const start = new Date(startDateStr + 'T00:00:00Z');
  const end = new Date(endDateStr + 'T00:00:00Z');

  if (end < start) {
    throw new Error('End date must be on or after start date');
  }

  // Count scheduled classes per subject during the period
  const subjectClassCounts = new Map<string, number>();
  let holidayDaysCount = 0;
  let totalDays = 0;

  const current = new Date(start);
  while (current <= end) {
    totalDays++;
    const dateStr = current.toISOString().slice(0, 10);

    const suppression = await isDateSuppressed(userId, semesterId, dateStr);
    if (suppression.suppressed) {
      holidayDaysCount++;
    } else {
      const expected = await getExpectedSessionsForDate(userId, semesterId, dateStr);
      for (const session of expected) {
        const count = subjectClassCounts.get(session.subjectId) || 0;
        subjectClassCounts.set(session.subjectId, count + 1);
      }
    }

    current.setUTCDate(current.getUTCDate() + 1);
  }

  // Fetch all active subjects and compute their baseline actuals
  const activeSubjects = await db
    .select()
    .from(subjects)
    .where(
      and(
        eq(subjects.userId, userId),
        eq(subjects.semesterId, semesterId),
        eq(subjects.isArchived, false)
      )
    )
    .orderBy(subjects.name);

  const subjectProjections = [];

  for (const sub of activeSubjects) {
    const stats = await computeSubjectAttendance(sub.id, userId);
    const summary = stats.summary;

    const threshold = Number(sub.requiredThreshold);
    let actualAttended = 0;
    let actualConducted = 0;
    let currentPct = 100.0;

    if ('attendedUnits' in summary && summary.conductedUnits !== undefined) {
      actualAttended = summary.attendedUnits;
      actualConducted = summary.conductedUnits;
      currentPct = summary.currentPercentage;
    } else if ('reportedPercentage' in summary) {
      currentPct = summary.reportedPercentage;
    }

    const upcomingCount = subjectClassCounts.get(sub.id) || 0;
    const upcomingUnits = upcomingCount * (sub.unitWeight || 1);

    // Scenario 1: Attend All Upcoming
    const attendAllProj = projectFutureAttendance(actualAttended, actualConducted, {
      futureAttendedUnits: upcomingUnits,
      futureAbsentUnits: 0,
    });

    // Scenario 2: Miss All Upcoming
    const missAllProj = projectFutureAttendance(actualAttended, actualConducted, {
      futureAttendedUnits: 0,
      futureAbsentUnits: upcomingUnits,
    });

    const pTarget = sub.personalTarget ? Number(sub.personalTarget) : null;

    subjectProjections.push({
      subjectId: sub.id,
      subjectName: sub.name,
      subjectCode: sub.code,
      requiredThreshold: threshold,
      personalTarget: pTarget,
      currentActual: {
        attendedUnits: actualAttended,
        conductedUnits: actualConducted,
        percentage: currentPct,
      },
      upcomingClassesCount: upcomingCount,
      scenarios: {
        attendAll: {
          projectedAttended: attendAllProj.projectedAttended,
          projectedConducted: attendAllProj.projectedConducted,
          projectedPercentage: attendAllProj.projectedPercentage,
          meetsTarget: attendAllProj.projectedPercentage >= threshold,
          meetsRequiredThreshold: attendAllProj.projectedPercentage >= threshold,
          meetsPersonalTarget: pTarget !== null ? attendAllProj.projectedPercentage >= pTarget : null,
        },
        missAll: {
          projectedAttended: missAllProj.projectedAttended,
          projectedConducted: missAllProj.projectedConducted,
          projectedPercentage: missAllProj.projectedPercentage,
          meetsTarget: missAllProj.projectedPercentage >= threshold,
          meetsRequiredThreshold: missAllProj.projectedPercentage >= threshold,
          meetsPersonalTarget: pTarget !== null ? missAllProj.projectedPercentage >= pTarget : null,
        },
      },
    });
  }

  return {
    startDate: startDateStr,
    endDate: endDateStr,
    totalCalendarDays: totalDays,
    totalHolidayDays: holidayDaysCount,
    subjectProjections,
  };
}

