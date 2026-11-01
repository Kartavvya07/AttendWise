import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { classSessions } from '../db/schema/index.js';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Workstream 5: Deterministic Attendance Planner Integration Tests', () => {
  const ts = Date.now();
  const user = {
    displayName: 'Planner Student',
    email: `planner_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookie: string;
  let semesterId: string;
  let safeSubjectId: string;
  let dangerSubjectId: string;

  beforeAll(async () => {
    // Register
    const res = await request(app).post('/api/auth/register').send(user);
    const cookies = res.headers['set-cookie'];
    const cookieArray = Array.isArray(cookies) ? cookies : [cookies || ''];
    cookie = cookieArray.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    const semRes = await request(app).get('/api/semesters').set('Cookie', cookie);
    semesterId = semRes.body.semesters[0].id;

    // 1. Safe Subject: Target 75%, 9/10 attended = 90%
    const sub1 = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie)
      .send({
        semesterId,
        name: 'Database Architecture',
        code: 'CS401',
        requiredThreshold: 75.0,
      });
    safeSubjectId = sub1.body.subject.id;

    // Set baseline: 9 attended, 10 conducted
    await request(app)
      .post(`/api/subjects/${safeSubjectId}/baselines`)
      .set('Cookie', cookie)
      .send({
        baselineMethod: 'exact_counts',
        effectiveDate: '2026-11-01',
        attendedUnits: 9,
        conductedUnits: 10,
      });

    // 2. Danger Subject: Target 75%, 6/10 attended = 60%
    const sub2 = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie)
      .send({
        semesterId,
        name: 'Compiler Design',
        code: 'CS402',
        requiredThreshold: 75.0,
      });
    dangerSubjectId = sub2.body.subject.id;

    // Set baseline: 6 attended, 10 conducted
    await request(app)
      .post(`/api/subjects/${dangerSubjectId}/baselines`)
      .set('Cookie', cookie)
      .send({
        baselineMethod: 'exact_counts',
        effectiveDate: '2026-11-01',
        attendedUnits: 6,
        conductedUnits: 10,
      });

    // Setup recurring timetable slot for Database Architecture on Monday (dayOfWeek = 1)
    await request(app)
      .post('/api/timetable')
      .set('Cookie', cookie)
      .send({
        semesterId,
        subjectId: safeSubjectId,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:55',
        periodNumber: 1,
      });
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('Planner Overview & Risk Analysis', () => {
    it('accurately identifies safe vs critical subjects and next-class impact', async () => {
      const res = await request(app)
        .get(`/api/planner/overview?semesterId=${semesterId}`)
        .set('Cookie', cookie);

      expect(res.status).toBe(200);
      expect(res.body.subjects).toBeDefined();
      expect(res.body.subjects.length).toBe(2);

      // Find Compiler Design (Danger)
      const dangerAnalysis = res.body.subjects.find((s: any) => s.subjectId === dangerSubjectId);
      expect(dangerAnalysis).toBeDefined();
      expect(dangerAnalysis.riskLevel).toBe('critical');
      expect(dangerAnalysis.currentPercentage).toBe(60.0);
      expect(dangerAnalysis.canMissWithoutDropping).toBe(0);
      // Math: ceil((75*10 - 100*6) / 25) = ceil(150 / 25) = 6 classes needed
      expect(dangerAnalysis.neededToRecover).toBe(6);

      // Next class impact for Compiler Design:
      // If attended: 7/11 = 63.64% (+3.64%)
      expect(dangerAnalysis.nextClassScenarios.ifAttended.projectedPercentage).toBeCloseTo(63.64, 1);
      expect(dangerAnalysis.nextClassScenarios.ifAttended.percentageDelta).toBeGreaterThan(0);
      // If missed: 6/11 = 54.55% (-5.45%)
      expect(dangerAnalysis.nextClassScenarios.ifMissed.projectedPercentage).toBeCloseTo(54.55, 1);
      expect(dangerAnalysis.nextClassScenarios.ifMissed.wouldDropBelowThreshold).toBe(true);

      // Find Database Architecture (Safe)
      const safeAnalysis = res.body.subjects.find((s: any) => s.subjectId === safeSubjectId);
      expect(safeAnalysis).toBeDefined();
      expect(safeAnalysis.riskLevel).toBe('safe');
      expect(safeAnalysis.currentPercentage).toBe(90.0);
      // At 9/10, target 75%: floor((900 - 750) / 75) = 2 bunk allowed
      expect(safeAnalysis.canMissWithoutDropping).toBe(2);
      expect(safeAnalysis.neededToRecover).toBe(0);
    });

    it('respects subject-specific custom thresholds (85% required subject at 80% is critical, not safe)', async () => {
      // Create a subject with required threshold = 85.0%
      const highSub = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie)
        .send({
          semesterId,
          name: 'Advanced Algorithms',
          code: 'CS502',
          requiredThreshold: 85.0,
          personalTarget: 90.0,
        });

      const highSubId = highSub.body.subject.id;

      // Set baseline to 8 attended out of 10 conducted = 80.0%
      await request(app)
        .post(`/api/subjects/${highSubId}/baselines`)
        .set('Cookie', cookie)
        .send({
          baselineMethod: 'exact_counts',
          effectiveDate: '2026-11-01',
          attendedUnits: 8,
          conductedUnits: 10,
        });

      const res = await request(app)
        .get(`/api/planner/overview?semesterId=${semesterId}`)
        .set('Cookie', cookie);

      expect(res.status).toBe(200);
      const highAnalysis = res.body.subjects.find((s: any) => s.subjectId === highSubId);
      expect(highAnalysis).toBeDefined();
      expect(highAnalysis.requiredThreshold).toBe(85.0);
      expect(highAnalysis.personalTarget).toBe(90.0);
      expect(highAnalysis.currentPercentage).toBe(80.0);
      // Even though 80% is above default 75%, it is BELOW the subject's 85% requirement -> MUST be critical!
      expect(highAnalysis.riskLevel).toBe('critical');
      expect(highAnalysis.neededToRecover).toBeGreaterThan(0);
      expect(highAnalysis.neededForPersonalTarget).toBeGreaterThan(0);
    });
  });

  describe('Deterministic Period Projections', () => {
    it('projects schedule over calendar window respecting timetable and holidays without modifying database', async () => {
      // Add a holiday on Monday 2026-11-09
      await request(app)
        .post('/api/calendar/events')
        .set('Cookie', cookie)
        .send({
          semesterId,
          eventDate: '2026-11-09',
          name: 'Mid-term Break',
          eventType: 'holiday',
        });

      // Query projection from 2026-11-02 (Monday) to 2026-11-16 (Monday) - 15 days total.
      // Mondays in range: Nov 2 (class), Nov 9 (holiday, suppressed), Nov 16 (class).
      // Total upcoming classes for Database Architecture should be exactly 2.
      const projRes = await request(app)
        .get(`/api/planner/project?semesterId=${semesterId}&startDate=2026-11-02&endDate=2026-11-16`)
        .set('Cookie', cookie);

      expect(projRes.status).toBe(200);
      expect(projRes.body.totalCalendarDays).toBe(15);
      expect(projRes.body.totalHolidayDays).toBe(1);

      const dbProj = projRes.body.subjectProjections.find((s: any) => s.subjectId === safeSubjectId);
      expect(dbProj).toBeDefined();
      expect(dbProj.upcomingClassesCount).toBe(2); // 2 upcoming classes (Nov 2, Nov 16)

      // Current actual: 9/10 (90%)
      expect(dbProj.currentActual.attendedUnits).toBe(9);
      expect(dbProj.currentActual.conductedUnits).toBe(10);

      // Scenario Attend All (+2 attended, +2 conducted): 11/12 = 91.67%
      expect(dbProj.scenarios.attendAll.projectedAttended).toBe(11);
      expect(dbProj.scenarios.attendAll.projectedConducted).toBe(12);
      expect(dbProj.scenarios.attendAll.projectedPercentage).toBeCloseTo(91.67, 1);
      expect(dbProj.scenarios.attendAll.meetsTarget).toBe(true);

      // Scenario Miss All (0 attended, +2 conducted): 9/12 = 75.0%
      expect(dbProj.scenarios.missAll.projectedAttended).toBe(9);
      expect(dbProj.scenarios.missAll.projectedConducted).toBe(12);
      expect(dbProj.scenarios.missAll.projectedPercentage).toBe(75.0);
      expect(dbProj.scenarios.missAll.meetsTarget).toBe(true);

      // CRITICAL CHECK: Verify no fake rows were inserted into class_sessions
      const sessionsInDb = await db
        .select()
        .from(classSessions)
        .where(eq(classSessions.subjectId, safeSubjectId));
      expect(sessionsInDb.length).toBe(0);
    });
  });
});

