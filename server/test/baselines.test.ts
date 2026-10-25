import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool } from '../db/client.js';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Historical Baselines & Temporal Reconciliation', () => {
  const ts = Date.now();
  const student = {
    displayName: 'Baseline Test Student',
    email: `baseline_${ts}@test.edu`,
    password: 'Password123!',
  };

  let sessionCookie: string;
  let activeSemesterId: string;
  let subjectId: string;

  beforeAll(async () => {
    // 1. Register student
    const regRes = await request(app).post('/api/auth/register').send(student);
    const cookies = regRes.headers['set-cookie'];
    const cookieArray = Array.isArray(cookies) ? cookies : [cookies || ''];
    sessionCookie = cookieArray.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // 2. Fetch automatically created active semester
    const semRes = await request(app).get('/api/semesters').set('Cookie', sessionCookie);
    activeSemesterId = semRes.body.semesters[0].id;

    // 3. Create a test subject (Mathematics, 75% required threshold)
    const subjRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', sessionCookie)
      .send({
        semesterId: activeSemesterId,
        name: 'Engineering Mathematics',
        code: 'MATH201',
        type: 'Theory',
        requiredThreshold: 75.0,
        unitWeight: 1,
      });

    expect(subjRes.status).toBe(201);
    subjectId = subjRes.body.subject.id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('calculates 100% attendance on fresh subject with zero baseline and zero classes', async () => {
    const statsRes = await request(app)
      .get(`/api/subjects/${subjectId}/stats`)
      .set('Cookie', sessionCookie);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.summary.currentPercentage).toBe(100.0);
    expect(statsRes.body.summary.attendedUnits).toBe(0);
    expect(statsRes.body.summary.conductedUnits).toBe(0);
    expect(statsRes.body.baseline).toBeNull();
  });

  it('strictly prevents double-counting by excluding sessions on or before baseline effective date', async () => {
    // 1. Log a historical session on 2026-09-15 (Present)
    await request(app)
      .post('/api/sessions')
      .set('Cookie', sessionCookie)
      .send({
        subjectId,
        sessionDate: '2026-09-15',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'attended',
      });

    // 2. Log another historical session on 2026-09-20 (Absent)
    await request(app)
      .post('/api/sessions')
      .set('Cookie', sessionCookie)
      .send({
        subjectId,
        sessionDate: '2026-09-20',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'absent',
      });

    // 3. Now student sets an official college portal baseline through 2026-09-30:
    // Base: 10 attended, 12 conducted (which already includes the classes from Sep 15 and Sep 20!)
    const baselineRes = await request(app)
      .post(`/api/subjects/${subjectId}/baselines`)
      .set('Cookie', sessionCookie)
      .send({
        baselineMethod: 'exact_counts',
        effectiveDate: '2026-09-30',
        attendedUnits: 10,
        conductedUnits: 12,
        sourceType: 'portal_import',
        confidenceLevel: 'verified',
      });

    expect(baselineRes.status).toBe(201);

    // 4. Verify stats through baseline date:
    // The two historical sessions (Sep 15, Sep 20) must NOT be added on top of the 10/12 baseline!
    const statsRes1 = await request(app)
      .get(`/api/subjects/${subjectId}/stats`)
      .set('Cookie', sessionCookie);

    expect(statsRes1.status).toBe(200);
    expect(statsRes1.body.summary.attendedUnits).toBe(10);
    expect(statsRes1.body.summary.conductedUnits).toBe(12);
    expect(statsRes1.body.coveredHistoricalSessionsCount).toBe(2);
    expect(statsRes1.body.activeSessionsCount).toBe(0);

    // 5. Now log a new session AFTER the baseline horizon (2026-10-05: Attended)
    await request(app)
      .post('/api/sessions')
      .set('Cookie', sessionCookie)
      .send({
        subjectId,
        sessionDate: '2026-10-05',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'attended',
      });

    // 6. Verify stats after the new session:
    // Expected: 10 + 1 = 11 attended, 12 + 1 = 13 conducted.
    // 11 / 13 = 84.615...%
    const statsRes2 = await request(app)
      .get(`/api/subjects/${subjectId}/stats`)
      .set('Cookie', sessionCookie);

    expect(statsRes2.status).toBe(200);
    expect(statsRes2.body.summary.attendedUnits).toBe(11);
    expect(statsRes2.body.summary.conductedUnits).toBe(13);
    expect(statsRes2.body.coveredHistoricalSessionsCount).toBe(2);
    expect(statsRes2.body.activeSessionsCount).toBe(1);
    expect(statsRes2.body.summary.currentPercentage).toBeCloseTo(84.615, 3);
  });

  it('handles percentage-only baselines without fabricating integer counts', async () => {
    // Create a new subject for percentage baseline
    const subjRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', sessionCookie)
      .send({
        semesterId: activeSemesterId,
        name: 'Environmental Studies',
        code: 'ENV101',
        type: 'Theory',
        requiredThreshold: 75.0,
      });

    const envSubjectId = subjRes.body.subject.id;

    // Set percentage-only baseline (e.g. college portal only showed 78.5%)
    const baseRes = await request(app)
      .post(`/api/subjects/${envSubjectId}/baselines`)
      .set('Cookie', sessionCookie)
      .send({
        baselineMethod: 'percentage_only',
        effectiveDate: '2026-09-30',
        reportedPercentage: 78.5,
        sourceType: 'portal_import',
        confidenceLevel: 'estimated',
      });

    expect(baseRes.status).toBe(201);

    const statsRes = await request(app)
      .get(`/api/subjects/${envSubjectId}/stats`)
      .set('Cookie', sessionCookie);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.summary.reportedPercentage).toBe(78.5);
    expect(statsRes.body.summary.confidence).toBe('estimated');
    expect(statsRes.body.summary.warning).toContain(
      'Exact classes needed or permissible absences cannot be computed'
    );
  });

  it('supports Start From Today baseline by zeroing history from today onwards', async () => {
    const subjRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', sessionCookie)
      .send({
        semesterId: activeSemesterId,
        name: 'Technical English',
        code: 'ENG101',
        type: 'Theory',
        requiredThreshold: 80.0,
      });

    const engSubjectId = subjRes.body.subject.id;

    // Past session before start date
    await request(app)
      .post('/api/sessions')
      .set('Cookie', sessionCookie)
      .send({
        subjectId: engSubjectId,
        sessionDate: '2026-08-01',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'absent',
      });

    // Start from today: 2026-10-01
    await request(app)
      .post(`/api/subjects/${engSubjectId}/baselines`)
      .set('Cookie', sessionCookie)
      .send({
        baselineMethod: 'start_from_today',
        effectiveDate: '2026-10-01',
      });

    // Session after start date: 2026-10-02 (Attended)
    await request(app)
      .post('/api/sessions')
      .set('Cookie', sessionCookie)
      .send({
        subjectId: engSubjectId,
        sessionDate: '2026-10-02',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'attended',
      });

    const statsRes = await request(app)
      .get(`/api/subjects/${engSubjectId}/stats`)
      .set('Cookie', sessionCookie);

    // August absent is covered; October attended is active => 1 / 1 = 100%
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.summary.attendedUnits).toBe(1);
    expect(statsRes.body.summary.conductedUnits).toBe(1);
    expect(statsRes.body.summary.currentPercentage).toBe(100.0);
  });
});
