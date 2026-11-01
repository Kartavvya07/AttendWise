import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { classSessions, sessionAuditLogs } from '../db/schema/index.js';
import { eq, and } from 'drizzle-orm';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Workstream 2: Attendance Engine and Data Integrity Integration Tests', () => {
  const ts = Date.now();
  const user1 = {
    displayName: 'Attendance Student',
    email: `att_${ts}@test.edu`,
    password: 'Password123!',
  };
  const user2 = {
    displayName: 'Intruder Student',
    email: `intruder_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookie1: string;
  let cookie2: string;
  let semesterId: string;
  let subjectId: string;

  beforeAll(async () => {
    // Register User 1
    const res1 = await request(app).post('/api/auth/register').send(user1);
    const cookies1 = res1.headers['set-cookie'];
    const cookieArray1 = Array.isArray(cookies1) ? cookies1 : [cookies1 || ''];
    cookie1 = cookieArray1.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // Register User 2
    const res2 = await request(app).post('/api/auth/register').send(user2);
    const cookies2 = res2.headers['set-cookie'];
    const cookieArray2 = Array.isArray(cookies2) ? cookies2 : [cookies2 || ''];
    cookie2 = cookieArray2.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // Get active semester
    const semRes = await request(app).get('/api/semesters').set('Cookie', cookie1);
    semesterId = semRes.body.semesters[0].id;

    // Create a subject with 75% required threshold
    const subRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie1)
      .send({
        semesterId,
        name: 'Calculus and Linear Algebra',
        code: 'MATH101',
        type: 'Theory',
        requiredThreshold: 75.0,
        personalTarget: 80.0,
      });
    subjectId = subRes.body.subject.id;
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('Authoritative Calculations & Boundary Conditions', () => {
    it('handles zero conducted classes correctly (100% default, 0 needed)', async () => {
      const statsRes = await request(app)
        .get(`/api/subjects/${subjectId}/stats`)
        .set('Cookie', cookie1);

      expect(statsRes.status).toBe(200);
      expect(statsRes.body.summary.attendedUnits).toBe(0);
      expect(statsRes.body.summary.conductedUnits).toBe(0);
      expect(statsRes.body.summary.currentPercentage).toBe(100.0);
      expect(statsRes.body.summary.neededToReachTarget).toBe(0);
      expect(statsRes.body.summary.isSatisfied).toBe(true);
    });

    it('distinguishes canceled classes (does not count as absence or increment conducted)', async () => {
      // Log a cancelled session
      const cancelRes = await request(app)
        .post('/api/sessions')
        .set('Cookie', cookie1)
        .send({
          subjectId,
          sessionDate: '2026-11-02',
          periodNumber: 1,
          status: 'cancelled',
          outcome: 'cancelled',
          notes: 'Professor on academic leave',
        });
      expect(cancelRes.status).toBe(201);

      // Verify stats: conducted remains 0
      const statsRes = await request(app)
        .get(`/api/subjects/${subjectId}/stats`)
        .set('Cookie', cookie1);

      expect(statsRes.body.summary.conductedUnits).toBe(0);
      expect(statsRes.body.summary.attendedUnits).toBe(0);
      expect(statsRes.body.summary.currentPercentage).toBe(100.0);
    });

    it('records attended classes and maintains exact math', async () => {
      // Log 3 attended classes
      for (let period = 2; period <= 4; period++) {
        await request(app)
          .post('/api/sessions')
          .set('Cookie', cookie1)
          .send({
            subjectId,
            sessionDate: '2026-11-02',
            periodNumber: period,
            status: 'conducted',
            outcome: 'attended',
          });
      }

      const statsRes = await request(app)
        .get(`/api/subjects/${subjectId}/stats`)
        .set('Cookie', cookie1);

      expect(statsRes.body.summary.conductedUnits).toBe(3);
      expect(statsRes.body.summary.attendedUnits).toBe(3);
      expect(statsRes.body.summary.currentPercentage).toBe(100.0);
      expect(statsRes.body.summary.isSatisfied).toBe(true);
      // At 3/3, target 75%: floor((300 - 75*3) / 75) = floor(75 / 75) = 1 bunk allowed
      expect(statsRes.body.summary.canMissWithoutDropping).toBe(1);
    });

    it('records absence and calculates recovery classes needed', async () => {
      // Log 2 absences
      for (let period = 5; period <= 6; period++) {
        await request(app)
          .post('/api/sessions')
          .set('Cookie', cookie1)
          .send({
            subjectId,
            sessionDate: '2026-11-02',
            periodNumber: period,
            status: 'conducted',
            outcome: 'absent',
          });
      }

      // Now 3 attended / 5 conducted = 60.0% (target 75%)
      const statsRes = await request(app)
        .get(`/api/subjects/${subjectId}/stats`)
        .set('Cookie', cookie1);

      expect(statsRes.body.summary.conductedUnits).toBe(5);
      expect(statsRes.body.summary.attendedUnits).toBe(3);
      expect(statsRes.body.summary.currentPercentage).toBe(60.0);
      expect(statsRes.body.summary.isSatisfied).toBe(false);
      expect(statsRes.body.summary.status).toBe('danger');
      // Needed math: ceil((75*5 - 100*3) / 25) = ceil((375 - 300) / 25) = 3
      expect(statsRes.body.summary.neededToReachTarget).toBe(3);
      expect(statsRes.body.summary.canMissWithoutDropping).toBe(0);
    });
  });

  describe('Duplicate Prevention and Upsert Guarantees', () => {
    it('upsert updates existing session without creating duplicate rows', async () => {
      // Re-posting session for period 2 on 2026-11-02 as 'absent' instead of 'attended'
      const upsertRes = await request(app)
        .post('/api/sessions')
        .set('Cookie', cookie1)
        .send({
          subjectId,
          sessionDate: '2026-11-02',
          periodNumber: 2,
          status: 'conducted',
          outcome: 'absent',
          notes: 'Marked absent by teacher',
        });

      expect(upsertRes.status).toBe(200);
      expect(upsertRes.body.updated).toBe(true);

      // Verify no duplicate row in DB
      const sessions = await db
        .select()
        .from(classSessions)
        .where(
          and(
            eq(classSessions.subjectId, subjectId),
            eq(classSessions.sessionDate, '2026-11-02'),
            eq(classSessions.periodNumber, 2)
          )
        );
      expect(sessions.length).toBe(1);

      // Audit log must record the outcome_change
      const [audit] = await db
        .select()
        .from(sessionAuditLogs)
        .where(eq(sessionAuditLogs.classSessionId, upsertRes.body.session.id));
      expect(audit).toBeDefined();
      expect(audit.action).toBe('outcome_change');
      expect(audit.previousOutcome).toBe('attended');
      expect(audit.newOutcome).toBe('absent');
    });
  });

  describe('Audited Historical Corrections', () => {
    let sessionToCorrectId: string;

    beforeAll(async () => {
      // Find session for period 2
      const [sess] = await db
        .select()
        .from(classSessions)
        .where(
          and(
            eq(classSessions.subjectId, subjectId),
            eq(classSessions.sessionDate, '2026-11-02'),
            eq(classSessions.periodNumber, 2)
          )
        );
      sessionToCorrectId = sess.id;
    });

    it('corrects session outcome and preserves complete audit trail with original and new values', async () => {
      const correctRes = await request(app)
        .post(`/api/sessions/${sessionToCorrectId}/correct`)
        .set('Cookie', cookie1)
        .send({
          outcome: 'attended',
          reason: 'Corrected attendance error',
        });

      expect(correctRes.status).toBe(200);
      expect(correctRes.body.corrected).toBe(true);
      expect(correctRes.body.session.outcome).toBe('attended');

      // Verify audit log has complete historical trail
      const auditLogs = await db
        .select()
        .from(sessionAuditLogs)
        .where(eq(sessionAuditLogs.classSessionId, sessionToCorrectId));

      const correctionEntry = auditLogs.find((a) => a.action === 'correction');
      expect(correctionEntry).toBeDefined();
      expect(correctionEntry!.previousOutcome).toBe('absent');
      expect(correctionEntry!.newOutcome).toBe('attended');
      expect(correctionEntry!.reason).toBe('Corrected attendance error');
    });

    it('allows correction without requiring manual reason (defaults gracefully)', async () => {
      const correctRes = await request(app)
        .post(`/api/sessions/${sessionToCorrectId}/correct`)
        .set('Cookie', cookie1)
        .send({
          outcome: 'absent',
          // No reason supplied
        });

      expect(correctRes.status).toBe(200);
      expect(correctRes.body.corrected).toBe(true);

      const auditLogs = await db
        .select()
        .from(sessionAuditLogs)
        .where(eq(sessionAuditLogs.classSessionId, sessionToCorrectId));

      const latestCorrection = auditLogs[auditLogs.length - 1];
      expect(latestCorrection.reason).toContain('student');
    });
  });

  describe('Temporal Baseline Horizon & Double-Counting Prevention', () => {
    let baselineSubjectId: string;

    beforeAll(async () => {
      const sub = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId,
          name: 'Physics II',
          code: 'PHY102',
          requiredThreshold: 75.0,
        });
      baselineSubjectId = sub.body.subject.id;

      // 1. Log a historical session on 2026-10-01 (attended)
      await request(app)
        .post('/api/sessions')
        .set('Cookie', cookie1)
        .send({
          subjectId: baselineSubjectId,
          sessionDate: '2026-10-01',
          periodNumber: 1,
          outcome: 'attended',
        });

      // 2. Set exact counts baseline through horizon 2026-10-15: 10 attended / 12 conducted
      await request(app)
        .post(`/api/subjects/${baselineSubjectId}/baselines`)
        .set('Cookie', cookie1)
        .send({
          baselineMethod: 'exact_counts',
          effectiveDate: '2026-10-15',
          attendedUnits: 10,
          conductedUnits: 12,
        });

      // 3. Log a new session after horizon on 2026-10-20 (attended)
      await request(app)
        .post('/api/sessions')
        .set('Cookie', cookie1)
        .send({
          subjectId: baselineSubjectId,
          sessionDate: '2026-10-20',
          periodNumber: 1,
          outcome: 'attended',
        });
    });

    it('sessions on or before effectiveDate are covered by baseline and strictly not double-counted', async () => {
      const statsRes = await request(app)
        .get(`/api/subjects/${baselineSubjectId}/stats`)
        .set('Cookie', cookie1);

      expect(statsRes.status).toBe(200);
      // Baseline: 10/12.
      // Historical session (2026-10-01) is <= 2026-10-15 -> covered, excluded from active session tally.
      // Active session (2026-10-20) is > 2026-10-15 -> added (+1/+1).
      // Total: 11 / 13 = 84.6%
      expect(statsRes.body.summary.attendedUnits).toBe(11);
      expect(statsRes.body.summary.conductedUnits).toBe(13);
      expect(statsRes.body.coveredHistoricalSessionsCount).toBe(1);
      expect(statsRes.body.activeSessionsCount).toBe(1);
    });
  });

  describe('Authorization & Tenant Isolation', () => {
    it('User 2 cannot view or correct User 1 sessions', async () => {
      const sessionsRes = await request(app)
        .get('/api/sessions')
        .set('Cookie', cookie1);
      const user1SessionId = sessionsRes.body.sessions[0].id;

      // User 2 attempts to correct User 1 session
      const correctRes = await request(app)
        .post(`/api/sessions/${user1SessionId}/correct`)
        .set('Cookie', cookie2)
        .send({ outcome: 'cancelled' });

      expect(correctRes.status).toBe(404);

      // User 2 attempts to delete User 1 session
      const delRes = await request(app)
        .delete(`/api/sessions/${user1SessionId}`)
        .set('Cookie', cookie2);

      expect(delRes.status).toBe(404);
    });
  });
});
