import { describe, it, expect } from 'vitest';
import {
  calculatePercentage,
  calculateNeededClasses,
  calculateBunkAllowance,
  projectFutureAttendance,
  calculateAttendanceSummary,
  calculatePercentageOnlySummary,
} from './calculator.js';

describe('Deterministic Attendance Calculation Engine', () => {
  describe('calculatePercentage', () => {
    it('calculates 26/32 as exactly 81.25%', () => {
      const result = calculatePercentage(26, 32);
      expect(result).toBe(81.25);
    });

    it('returns 100.0% when conducted units is 0 (clean semester start)', () => {
      expect(calculatePercentage(0, 0)).toBe(100.0);
    });

    it('returns 0.0% when attended is 0 and conducted is > 0', () => {
      expect(calculatePercentage(0, 10)).toBe(0.0);
    });

    it('handles floating point precision properly without artificial rounding in engine', () => {
      // 1 / 3 = 33.333333333333336
      const result = calculatePercentage(1, 3);
      expect(result).toBeCloseTo(33.3333, 4);
    });

    it('throws when attended exceeds conducted', () => {
      expect(() => calculatePercentage(10, 8)).toThrow(
        'Attended units cannot exceed conducted units'
      );
    });

    it('throws on negative inputs', () => {
      expect(() => calculatePercentage(-1, 5)).toThrow('Attendance units cannot be negative');
      expect(() => calculatePercentage(5, -2)).toThrow('Attendance units cannot be negative');
    });
  });

  describe('projectFutureAttendance', () => {
    it('correctly simulates attending 4 and missing 2 from 26/32 -> 30/38 (~78.95%)', () => {
      const projection = projectFutureAttendance(26, 32, {
        futureAttendedUnits: 4,
        futureAbsentUnits: 2,
        futureCancelledUnits: 1, // Cancelled must have zero impact
      });

      expect(projection.projectedAttended).toBe(30);
      expect(projection.projectedConducted).toBe(38);
      // 30 / 38 = 0.78947368... (~78.95%)
      expect(projection.projectedPercentage).toBeCloseTo(78.947, 3);
    });

    it('ignores cancelled classes during future projection', () => {
      const base = projectFutureAttendance(20, 25, {
        futureAttendedUnits: 2,
        futureAbsentUnits: 1,
        futureCancelledUnits: 0,
      });

      const withCancelled = projectFutureAttendance(20, 25, {
        futureAttendedUnits: 2,
        futureAbsentUnits: 1,
        futureCancelledUnits: 5, // 5 classes cancelled
      });

      expect(withCancelled.projectedAttended).toBe(base.projectedAttended);
      expect(withCancelled.projectedConducted).toBe(base.projectedConducted);
      expect(withCancelled.projectedPercentage).toBe(base.projectedPercentage);
    });

    it('handles multi-unit laboratory sessions (2 units per class)', () => {
      // Current 10/12. Two labs attended (4 units), one lab absent (2 units)
      const projection = projectFutureAttendance(10, 12, {
        futureAttendedUnits: 4,
        futureAbsentUnits: 2,
      });

      expect(projection.projectedAttended).toBe(14);
      expect(projection.projectedConducted).toBe(18);
      expect(projection.projectedPercentage).toBeCloseTo(77.778, 3);
    });
  });

  describe('calculateBunkAllowance (Permissible Absences)', () => {
    it('verifies exact PRD case: 2 absences from 26/32 at 75% target leaves 26/34 (~76.47%), a 3rd drops to 26/35 (~74.29%)', () => {
      // Current: 26/32 = 81.25%, target: 75%
      const maxBunks = calculateBunkAllowance(26, 32, 75);
      expect(maxBunks).toBe(2);

      // Verify 2 absences: 26/34 = 76.4705...% >= 75%
      const pWith2 = calculatePercentage(26, 32 + 2);
      expect(pWith2).toBeCloseTo(76.471, 3);
      expect(pWith2 >= 75).toBe(true);

      // Verify 3 absences: 26/35 = 74.2857...% < 75%
      const pWith3 = calculatePercentage(26, 32 + 3);
      expect(pWith3).toBeCloseTo(74.286, 3);
      expect(pWith3 >= 75).toBe(false);
    });

    it('returns 0 when student is already below the target percentage', () => {
      // 10 / 20 = 50%, target = 75%
      expect(calculateBunkAllowance(10, 20, 75)).toBe(0);
    });

    it('returns 0 when attended is 0 and target > 0', () => {
      expect(calculateBunkAllowance(0, 5, 75)).toBe(0);
      expect(calculateBunkAllowance(0, 0, 75)).toBe(0);
    });

    it('returns Infinity when target is 0%', () => {
      expect(calculateBunkAllowance(10, 20, 0)).toBe(Number.POSITIVE_INFINITY);
    });

    it('handles exact target boundary (e.g. 75.000% exactly)', () => {
      // 15/20 is exactly 75.000%. Any absence drops it below 75%.
      expect(calculateBunkAllowance(15, 20, 75)).toBe(0);
    });
  });

  describe('calculateNeededClasses', () => {
    it('returns 0 when already satisfied', () => {
      // 26 / 32 = 81.25% >= 75%
      const res = calculateNeededClasses(26, 32, 75);
      expect(res.needed).toBe(0);
      expect(res.isImpossible).toBe(false);
    });

    it('calculates classes needed to recover from below target', () => {
      // Current: 10 / 20 = 50.0%. Target: 75%.
      // (10 + x) / (20 + x) >= 0.75
      // 10 + x >= 15 + 0.75x
      // 0.25x >= 5
      // x >= 20.
      // Check: (10 + 20) / (20 + 20) = 30 / 40 = 75.0%.
      const res = calculateNeededClasses(10, 20, 75);
      expect(res.needed).toBe(20);
      expect(res.isImpossible).toBe(false);

      const recovered = calculatePercentage(10 + 20, 20 + 20);
      expect(recovered).toBe(75.0);
    });

    it('calculates fractional recovery with ceiling', () => {
      // Current: 14 / 20 = 70.0%. Target: 75%.
      // (14 + x) / (20 + x) >= 0.75 => x >= (75*20 - 100*14) / 25 = (1500 - 1400) / 25 = 100 / 25 = 4
      expect(calculateNeededClasses(14, 20, 75).needed).toBe(4);
      // (14 + 4) / (20 + 4) = 18 / 24 = 75.0%

      // Current: 13 / 20 = 65.0%. Target: 75%.
      // (75*20 - 1300) / 25 = 200 / 25 = 8
      expect(calculateNeededClasses(13, 20, 75).needed).toBe(8);
      // (13 + 8) / (20 + 8) = 21 / 28 = 75.0%
    });

    it('handles 100% target correctly when absences exist (mathematically impossible)', () => {
      // 19 / 20 = 95%. Target: 100%. Missed 1 class.
      const res = calculateNeededClasses(19, 20, 100);
      expect(res.needed).toBeNull();
      expect(res.isImpossible).toBe(true);
    });

    it('handles 100% target when 0 classes missed', () => {
      // 10 / 10 = 100%. Target: 100%.
      const res = calculateNeededClasses(10, 10, 100);
      expect(res.needed).toBe(0);
      expect(res.isImpossible).toBe(false);
    });

    it('handles 0% target', () => {
      expect(calculateNeededClasses(0, 10, 0).needed).toBe(0);
    });
  });

  describe('calculateAttendanceSummary & Unknown Sessions', () => {
    it('computes verified summary when unknownUnits is 0', () => {
      const summary = calculateAttendanceSummary({
        attendedUnits: 26,
        conductedUnits: 32,
        targetPercentage: 75,
        unknownUnits: 0,
      });

      expect(summary.currentPercentage).toBe(81.25);
      expect(summary.isSatisfied).toBe(true);
      expect(summary.status).toBe('safe');
      expect(summary.neededToReachTarget).toBe(0);
      expect(summary.canMissWithoutDropping).toBe(2);
      expect(summary.hasUnresolvedSessions).toBe(false);
      expect(summary.confidence).toBe('verified');
      expect(summary.percentageRange).toBeUndefined();
    });

    it('computes bounded range when unknown sessions exist', () => {
      // 20 attended, 25 conducted, 3 unknown.
      // Verified: 20 / 25 = 80.0%
      // Worst case (all 3 missed): 20 / (25 + 3) = 20 / 28 = 71.428%
      // Best case (all 3 attended): (20 + 3) / 28 = 23 / 28 = 82.143%
      const summary = calculateAttendanceSummary({
        attendedUnits: 20,
        conductedUnits: 25,
        targetPercentage: 75,
        unknownUnits: 3,
      });

      expect(summary.currentPercentage).toBe(80.0);
      expect(summary.hasUnresolvedSessions).toBe(true);
      expect(summary.confidence).toBe('estimated');
      expect(summary.percentageRange).toBeDefined();
      expect(summary.percentageRange!.worstCasePercentage).toBeCloseTo(71.429, 3);
      expect(summary.percentageRange!.bestCasePercentage).toBeCloseTo(82.143, 3);
      expect(summary.warnings.length).toBeGreaterThan(0);
      expect(summary.warnings[0]).toContain('3 unresolved session(s) pending');
    });

    it('classifies status properly: safe, warning (<5% buffer), danger (<target)', () => {
      // Danger: below target (70% < 75%)
      expect(
        calculateAttendanceSummary({ attendedUnits: 7, conductedUnits: 10, targetPercentage: 75 }).status
      ).toBe('danger');

      // Warning: 76% (within 5% buffer of 75%)
      expect(
        calculateAttendanceSummary({ attendedUnits: 76, conductedUnits: 100, targetPercentage: 75 }).status
      ).toBe('warning');

      // Safe: 85% (>= 75% + 5%)
      expect(
        calculateAttendanceSummary({ attendedUnits: 85, conductedUnits: 100, targetPercentage: 75 }).status
      ).toBe('safe');
    });

    it('handles floating point threshold comparison without premature rounding', () => {
      // 74.999% must NOT be treated as satisfying 75.000%
      const summary = calculateAttendanceSummary({
        attendedUnits: 74999,
        conductedUnits: 100000,
        targetPercentage: 75,
      });

      expect(summary.currentPercentage).toBeCloseTo(74.999, 4);
      expect(summary.isSatisfied).toBe(false);
      expect(summary.status).toBe('danger');
    });
  });

  describe('Percentage-Only Baselines', () => {
    it('returns estimated status and warning without fabricating integer counts', () => {
      const summary = calculatePercentageOnlySummary(78.5, 75.0);

      expect(summary.reportedPercentage).toBe(78.5);
      expect(summary.targetPercentage).toBe(75.0);
      expect(summary.isSatisfied).toBe(true);
      expect(summary.status).toBe('warning'); // 78.5 - 75 = 3.5% (< 5% buffer)
      expect(summary.confidence).toBe('estimated');
      expect(summary.warning).toContain('Exact classes needed or permissible absences cannot be computed');
    });
  });
});
