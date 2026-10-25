/**
 * Pure, deterministic attendance calculation engine for AttendWise.
 * 
 * Strict architectural constraints:
 * - Zero external framework, database, or network imports.
 * - Deterministic, floating-point safe mathematical comparisons.
 * - Integer-based attendance counting units.
 * - Disallows inventing data from percentage-only baselines.
 */

export interface AttendanceInput {
  attendedUnits: number;
  conductedUnits: number;
  targetPercentage: number;
  unknownUnits?: number;
}

export interface SimulationInput {
  futureAttendedUnits: number;
  futureAbsentUnits: number;
  futureCancelledUnits?: number;
}

export interface AttendanceSummary {
  attendedUnits: number;
  conductedUnits: number;
  currentPercentage: number;
  targetPercentage: number;
  isSatisfied: boolean;
  status: 'safe' | 'warning' | 'danger';
  neededToReachTarget: number | null; // null if mathematically impossible (e.g., target 100% when already missed a class)
  is100PercentImpossible: boolean;
  canMissWithoutDropping: number; // Maximum absences permitted before falling below target
  unknownUnits: number;
  hasUnresolvedSessions: boolean;
  percentageRange?: {
    worstCasePercentage: number;
    bestCasePercentage: number;
  };
  confidence: 'verified' | 'estimated' | 'unverified';
  warnings: string[];
}

export interface PercentageOnlySummary {
  reportedPercentage: number;
  targetPercentage: number;
  isSatisfied: boolean;
  status: 'safe' | 'warning' | 'danger';
  confidence: 'estimated';
  warning: string;
}

/**
 * Calculates current exact attendance percentage.
 * When conducted units is 0, returns 100.0 (no classes have taken place yet).
 */
export function calculatePercentage(attendedUnits: number, conductedUnits: number): number {
  if (conductedUnits < 0 || attendedUnits < 0) {
    throw new Error('Attendance units cannot be negative');
  }
  if (attendedUnits > conductedUnits) {
    throw new Error('Attended units cannot exceed conducted units');
  }
  if (conductedUnits === 0) {
    return 100.0;
  }
  return (attendedUnits / conductedUnits) * 100;
}

/**
 * Calculates minimum additional attended units needed to reach or exceed target percentage.
 * 
 * Math:
 * (A + x) / (C + x) >= T / 100
 * 100(A + x) >= T(C + x)
 * 100A + 100x >= TC + Tx
 * x(100 - T) >= TC - 100A
 * x >= (TC - 100A) / (100 - T)
 * 
 * Returns smallest non-negative integer x satisfying the inequality.
 * If target is 100% and student has missed at least one class (A < C), returns null.
 */
export function calculateNeededClasses(
  attendedUnits: number,
  conductedUnits: number,
  targetPercentage: number
): { needed: number | null; isImpossible: boolean } {
  if (targetPercentage < 0 || targetPercentage > 100) {
    throw new Error('Target percentage must be between 0 and 100');
  }
  if (conductedUnits < 0 || attendedUnits < 0 || attendedUnits > conductedUnits) {
    throw new Error('Invalid attended or conducted counts');
  }

  // If already at or above target (or 0 conducted), 0 additional classes needed
  const currentRatio = conductedUnits === 0 ? 1 : attendedUnits / conductedUnits;
  const targetRatio = targetPercentage / 100;

  if (currentRatio >= targetRatio) {
    return { needed: 0, isImpossible: false };
  }

  // Edge case: Target is exactly 100%
  if (targetPercentage === 100) {
    // If student missed any class (A < C), they can never achieve 100% again
    if (attendedUnits < conductedUnits) {
      return { needed: null, isImpossible: true };
    }
    return { needed: 0, isImpossible: false };
  }

  // Target 0%: Always 0 needed
  if (targetPercentage === 0) {
    return { needed: 0, isImpossible: false };
  }

  // Formula: ceil((T * C - 100 * A) / (100 - T))
  const numerator = targetPercentage * conductedUnits - 100 * attendedUnits;
  const denominator = 100 - targetPercentage;
  const needed = Math.max(0, Math.ceil(numerator / denominator));

  return { needed, isImpossible: false };
}

/**
 * Calculates maximum additional absences permitted before dropping below the target percentage.
 * 
 * Math:
 * A / (C + k) >= T / 100
 * 100A >= T(C + k)
 * 100A >= TC + Tk
 * Tk <= 100A - TC
 * k <= (100A - TC) / T
 * 
 * Returns largest valid non-negative integer k where one exists.
 * If already below target percentage, returns 0.
 */
export function calculateBunkAllowance(
  attendedUnits: number,
  conductedUnits: number,
  targetPercentage: number
): number {
  if (targetPercentage < 0 || targetPercentage > 100) {
    throw new Error('Target percentage must be between 0 and 100');
  }
  if (conductedUnits < 0 || attendedUnits < 0 || attendedUnits > conductedUnits) {
    throw new Error('Invalid attended or conducted counts');
  }

  // Target 0%: Can miss indefinitely
  if (targetPercentage === 0) {
    return Number.POSITIVE_INFINITY;
  }

  // If 0 attended or already below target, cannot miss any classes
  if (attendedUnits === 0) {
    return 0;
  }

  const currentPercentage = conductedUnits === 0 ? 100 : (attendedUnits / conductedUnits) * 100;
  if (currentPercentage < targetPercentage) {
    return 0;
  }

  // Formula: floor((100 * A - T * C) / T)
  const numerator = 100 * attendedUnits - targetPercentage * conductedUnits;
  if (numerator < 0) {
    return 0;
  }

  return Math.max(0, Math.floor(numerator / targetPercentage));
}

/**
 * Simulates projected attendance after a given number of future attended, absent, and cancelled units.
 */
export function projectFutureAttendance(
  currentAttended: number,
  currentConducted: number,
  simulation: SimulationInput
): {
  projectedAttended: number;
  projectedConducted: number;
  projectedPercentage: number;
} {
  const futureAttended = Math.max(0, simulation.futureAttendedUnits);
  const futureAbsent = Math.max(0, simulation.futureAbsentUnits);
  // Cancelled units affect neither attended nor conducted counts

  const projectedAttended = currentAttended + futureAttended;
  const projectedConducted = currentConducted + futureAttended + futureAbsent;
  const projectedPercentage = calculatePercentage(projectedAttended, projectedConducted);

  return {
    projectedAttended,
    projectedConducted,
    projectedPercentage,
  };
}

/**
 * Computes full attendance summary with boundary checks, risk classification, and uncertainty ranges.
 */
export function calculateAttendanceSummary(input: AttendanceInput): AttendanceSummary {
  const { attendedUnits, conductedUnits, targetPercentage, unknownUnits = 0 } = input;

  if (targetPercentage < 1 || targetPercentage > 100) {
    throw new Error('Attendance target must be between 1% and 100%');
  }

  const currentPercentage = calculatePercentage(attendedUnits, conductedUnits);
  const isSatisfied = currentPercentage >= targetPercentage;

  const { needed, isImpossible } = calculateNeededClasses(
    attendedUnits,
    conductedUnits,
    targetPercentage
  );
  const canMiss = calculateBunkAllowance(attendedUnits, conductedUnits, targetPercentage);

  // Status classification relative to target
  let status: 'safe' | 'warning' | 'danger' = 'safe';
  if (currentPercentage < targetPercentage) {
    status = 'danger';
  } else if (currentPercentage - targetPercentage < 5.0) {
    // Within 5% buffer of falling below target
    status = 'warning';
  }

  const warnings: string[] = [];

  // Uncertainty analysis when unknown sessions exist
  let percentageRange: AttendanceSummary['percentageRange'] = undefined;
  if (unknownUnits > 0) {
    const totalPotentialConducted = conductedUnits + unknownUnits;
    const worstCasePercentage = calculatePercentage(attendedUnits, totalPotentialConducted);
    const bestCasePercentage = calculatePercentage(
      attendedUnits + unknownUnits,
      totalPotentialConducted
    );

    percentageRange = {
      worstCasePercentage,
      bestCasePercentage,
    };

    warnings.push(
      `${unknownUnits} unresolved session(s) pending. Actual attendance is between ${worstCasePercentage.toFixed(
        1
      )}% and ${bestCasePercentage.toFixed(1)}%.`
    );
  }

  if (isImpossible) {
    warnings.push(
      `Target of ${targetPercentage}% is mathematically unreachable because unexcused absences have already occurred.`
    );
  }

  return {
    attendedUnits,
    conductedUnits,
    currentPercentage,
    targetPercentage,
    isSatisfied,
    status,
    neededToReachTarget: needed,
    is100PercentImpossible: isImpossible,
    canMissWithoutDropping: canMiss,
    unknownUnits,
    hasUnresolvedSessions: unknownUnits > 0,
    percentageRange,
    confidence: unknownUnits > 0 ? 'estimated' : 'verified',
    warnings,
  };
}

/**
 * Safe summary for percentage-only baselines where conducted and attended counts are unknown.
 * Explicitly guards against fabricating synthetic counts.
 */
export function calculatePercentageOnlySummary(
  reportedPercentage: number,
  targetPercentage: number
): PercentageOnlySummary {
  if (reportedPercentage < 0 || reportedPercentage > 100) {
    throw new Error('Reported percentage must be between 0 and 100');
  }

  const isSatisfied = reportedPercentage >= targetPercentage;
  let status: 'safe' | 'warning' | 'danger' = 'safe';
  if (reportedPercentage < targetPercentage) {
    status = 'danger';
  } else if (reportedPercentage - targetPercentage < 5.0) {
    status = 'warning';
  }

  return {
    reportedPercentage,
    targetPercentage,
    isSatisfied,
    status,
    confidence: 'estimated',
    warning:
      'Exact classes needed or permissible absences cannot be computed from a percentage-only baseline without verified conducted class counts.',
  };
}
