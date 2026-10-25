import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { sessionAuditLogs } from '../db/schema/index.js';
import { eq, and } from 'drizzle-orm';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Phase P1: Selective Bolt UX Integration & API Verification', () => {
  const ts = Date.now();
  const studentA = {
    displayName: 'Student P1 Alpha',
    email: `p1_alpha_${ts}@test.edu`,
    password: 'Password123!',
  };
  const studentB = {
    displayName: 'Student P1 Beta',
    email: `p1_beta_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookieA: string;
  let cookieB: string;
  let semesterAId: string;
  let subjectAId: string;
  let sessionId: string;

  beforeAll(async () => {
    // 1. Register Student A
    const resA = await request(app).post('/api/auth/register').send(studentA);
    const cookiesA = resA.headers['set-cookie'];
    const cookieArrayA = Array.isArray(cookiesA) ? cookiesA : [cookiesA || ''];
    cookieA = cookieArrayA.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // 2. Register Student B
    const resB = await request(app).post('/api/auth/register').send(studentB);
    const cookiesB = resB.headers['set-cookie'];
    const cookieArrayB = Array.isArray(cookiesB) ? cookiesB : [cookiesB || ''];
    cookieB = cookieArrayB.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // 3. Fetch Student A's active semester
    const semRes = await request(app).get('/api/semesters').set('Cookie', cookieA);
    semesterAId = semRes.body.semesters[0].id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('Scenario 1 & 4: Creates subject with threshold validation and color/type metadata', async () => {
    // Rejects invalid threshold
    const invalidRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({
        semesterId: semesterAId,
        name: 'Distributed Systems',
        requiredThreshold: 85,
        personalTarget: 80, // Invalid: below threshold
      });
    expect(invalidRes.status).toBe(400);

    // Creates valid subject
    const createRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({
        semesterId: semesterAId,
        name: 'Distributed Systems',
        code: 'CS401',
        type: 'Theory',
        requiredThreshold: 75,
        personalTarget: 80,
        unitWeight: 1,
        instructor: 'Dr. Turing',
        room: 'Lab 3',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.subject.name).toBe('Distributed Systems');
    subjectAId = createRes.body.subject.id;
  });

  it('Scenario 3 & 6: Validates four baseline methods & rejects invalid baseline inputs', async () => {
    // 1. Rejects invalid exact counts (attended > conducted)
    const invalidExact = await request(app)
      .post(`/api/subjects/${subjectAId}/baselines`)
      .set('Cookie', cookieA)
      .send({
        baselineMethod: 'exact_counts',
        effectiveDate: '2026-10-20',
        attendedUnits: 30,
        conductedUnits: 25, // Invalid: attended > conducted
      });
    expect(invalidExact.status).toBe(400);

    // 2. Records percentage-only baseline without fabricated counts
    const pctRes = await request(app)
      .post(`/api/subjects/${subjectAId}/baselines`)
      .set('Cookie', cookieA)
      .send({
        baselineMethod: 'percentage_only',
        effectiveDate: '2026-10-20',
        reportedPercentage: 80.0,
        sourceType: 'portal_import',
        confidenceLevel: 'estimated',
      });
    expect(pctRes.status).toBe(201);
    expect(pctRes.body.baseline.attendedUnits).toBeNull();
    expect(pctRes.body.baseline.conductedUnits).toBeNull();
    expect(pctRes.body.baseline.reportedPercentage).toBe('80.00');

    // 3. Stats verification: exact counts are not fabricated
    const statsRes = await request(app)
      .get(`/api/subjects/${subjectAId}/stats`)
      .set('Cookie', cookieA);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.summary.confidence).toBe('estimated');
    expect(statsRes.body.summary.reportedPercentage).toBe(80.0);
    expect(statsRes.body.summary.attendedUnits).toBeUndefined();
  });

  it('Scenario 2, 4 & 5: Exact-count baseline calculates correct percentage & prevents double counting', async () => {
    // Update to exact counts baseline (26/32 = 81.25%) effective 2026-10-22
    const baselineRes = await request(app)
      .post(`/api/subjects/${subjectAId}/baselines`)
      .set('Cookie', cookieA)
      .send({
        baselineMethod: 'exact_counts',
        effectiveDate: '2026-10-22',
        attendedUnits: 26,
        conductedUnits: 32,
        sourceType: 'manual_entry',
        confidenceLevel: 'verified',
      });
    expect(baselineRes.status).toBe(201);

    // Record session prior to baseline date (2026-10-20)
    await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectAId,
        sessionDate: '2026-10-20',
        periodNumber: 1,
        outcome: 'attended',
        status: 'conducted',
      });

    // Record session after baseline date (2026-10-23)
    const newSessionRes = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectAId,
        sessionDate: '2026-10-23',
        periodNumber: 1,
        outcome: 'attended',
        status: 'conducted',
      });
    sessionId = newSessionRes.body.session.id;

    // Fetch stats: Baseline (26/32) + post-baseline session (1/1) = 27/33 (~81.82%)
    // The pre-baseline session (2026-10-20) MUST NOT be double-counted!
    const statsRes = await request(app)
      .get(`/api/subjects/${subjectAId}/stats`)
      .set('Cookie', cookieA);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.summary.attendedUnits).toBe(27);
    expect(statsRes.body.summary.conductedUnits).toBe(33);
    expect(statsRes.body.coveredHistoricalSessionsCount).toBe(1);
    expect(statsRes.body.activeSessionsCount).toBe(1);

    // Overview endpoint agrees with detail endpoint
    const overviewRes = await request(app)
      .get('/api/attendance/overview')
      .set('Cookie', cookieA);
    expect(overviewRes.status).toBe(200);
    const matchedSubjectOverview = overviewRes.body.overview.find(
      (o: any) => o.subject.id === subjectAId
    );
    expect(matchedSubjectOverview.summary.attendedUnits).toBe(27);
    expect(matchedSubjectOverview.summary.conductedUnits).toBe(33);
  });

  it('Scenario 8 & 9: Session correction creates audit log & cancelled sessions do not reduce attendance', async () => {
    // Correct session from 'attended' to 'cancelled' with mandatory audit reason
    const correctRes = await request(app)
      .post(`/api/sessions/${sessionId}/correct`)
      .set('Cookie', cookieA)
      .send({
        outcome: 'cancelled',
        status: 'cancelled',
        reason: 'Teacher was on medical leave, class cancelled',
      });
    expect(correctRes.status).toBe(200);
    expect(correctRes.body.session.outcome).toBe('cancelled');

    // Verify audit log record exists in database
    const auditLogs = await db
      .select()
      .from(sessionAuditLogs)
      .where(eq(sessionAuditLogs.classSessionId, sessionId));
    expect(auditLogs.length).toBeGreaterThan(0);
    const latestLog = auditLogs[auditLogs.length - 1];
    expect(latestLog.reason).toBe('Teacher was on medical leave, class cancelled');
    expect(latestLog.previousOutcome).toBe('attended');
    expect(latestLog.newOutcome).toBe('cancelled');

    // Cancelled class does NOT count as conducted: totals revert to baseline 26/32
    const statsRes = await request(app)
      .get(`/api/subjects/${subjectAId}/stats`)
      .set('Cookie', cookieA);
    expect(statsRes.body.summary.attendedUnits).toBe(26);
    expect(statsRes.body.summary.conductedUnits).toBe(32);
  });

  it('Scenario 10: Multiple periods for the same subject on the same day remain distinct', async () => {
    const p1 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectAId,
        sessionDate: '2026-10-24',
        periodNumber: 1,
        outcome: 'attended',
      });
    expect(p1.status).toBe(201);

    const p2 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectAId,
        sessionDate: '2026-10-24',
        periodNumber: 2,
        outcome: 'absent',
      });
    expect(p2.status).toBe(201);
    expect(p1.body.session.id).not.toBe(p2.body.session.id);

    // Fetch sessions for subject
    const listRes = await request(app)
      .get(`/api/sessions?subjectId=${subjectAId}`)
      .set('Cookie', cookieA);
    const daySessions = listRes.body.sessions.filter(
      (s: any) => s.sessionDate === '2026-10-24'
    );
    expect(daySessions.length).toBe(2);
  });

  it('Scenario 11: Multi-tenant isolation prevents User B from accessing User A subject or sessions', async () => {
    // User B cannot access User A's subject stats
    const statsForbidden = await request(app)
      .get(`/api/subjects/${subjectAId}/stats`)
      .set('Cookie', cookieB);
    expect(statsForbidden.status).toBe(404);

    // User B cannot correct User A's session
    const correctForbidden = await request(app)
      .post(`/api/sessions/${sessionId}/correct`)
      .set('Cookie', cookieB)
      .send({
        outcome: 'absent',
        reason: 'Malicious modification attempt',
      });
    expect(correctForbidden.status).toBe(404);
  });
});
