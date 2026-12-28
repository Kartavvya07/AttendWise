import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool } from '../db/client.js';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Workstream 4: Academic Calendar & Holidays Integration Tests', () => {
  const ts = Date.now();
  const userA = {
    displayName: 'Calendar Student A',
    email: `cal_a_${ts}@test.edu`,
    password: 'Password123!',
  };
  const userB = {
    displayName: 'Calendar Student B',
    email: `cal_b_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookieA: string;
  let cookieB: string;
  let semesterA1Id: string;
  let semesterA2Id: string;
  let subjectMathId: string;
  let subjectPhysicsId: string;
  let timetableMathId: string;
  let timetablePhysicsId: string;

  beforeAll(async () => {
    // Register User A
    const resA = await request(app).post('/api/auth/register').send(userA);
    const cookiesA = resA.headers['set-cookie'];
    const cookieArrayA = Array.isArray(cookiesA) ? cookiesA : [cookiesA || ''];
    cookieA = cookieArrayA.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // Register User B
    const resB = await request(app).post('/api/auth/register').send(userB);
    const cookiesB = resB.headers['set-cookie'];
    const cookieArrayB = Array.isArray(cookiesB) ? cookiesB : [cookiesB || ''];
    cookieB = cookieArrayB.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // Semester 1 for User A
    const semRes = await request(app).get('/api/semesters').set('Cookie', cookieA);
    semesterA1Id = semRes.body.semesters[0].id;

    // Create Semester 2 for User A
    const sem2Res = await request(app)
      .post('/api/semesters')
      .set('Cookie', cookieA)
      .send({
        academicYear: '2026-2027',
        name: 'Semester 2',
        startDate: '2027-01-10',
        endDate: '2027-05-20',
      });
    semesterA2Id = sem2Res.body.semester.id;

    // Create subjects in Semester 1
    const mathRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({
        semesterId: semesterA1Id,
        name: 'Discrete Mathematics',
        code: 'CS201',
      });
    subjectMathId = mathRes.body.subject.id;

    const physRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({
        semesterId: semesterA1Id,
        name: 'Physics Lab',
        code: 'PHY201L',
      });
    subjectPhysicsId = physRes.body.subject.id;

    // Create 2 timetable entries on Monday (dayOfWeek = 1):
    // 1. Math: 09:00 - 09:55
    const tt1 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semesterA1Id,
        subjectId: subjectMathId,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:55',
        periodNumber: 1,
      });
    timetableMathId = tt1.body.entry.id;

    // 2. Physics: 10:00 - 10:55
    const tt2 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semesterA1Id,
        subjectId: subjectPhysicsId,
        dayOfWeek: 1,
        startTime: '10:00',
        endTime: '10:55',
        periodNumber: 2,
      });
    timetablePhysicsId = tt2.body.entry.id;
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('Calendar Event CRUD', () => {
    let holidayId: string;

    it('creates a full-day holiday', async () => {
      const res = await request(app)
        .post('/api/calendar/events')
        .set('Cookie', cookieA)
        .send({
          semesterId: semesterA1Id,
          eventDate: '2026-11-09', // A Monday
          name: 'National Festival Holiday',
          eventType: 'holiday',
          notes: 'Campus closed',
        });

      expect(res.status).toBe(201);
      expect(res.body.event).toBeDefined();
      expect(res.body.event.name).toBe('National Festival Holiday');
      expect(res.body.event.eventType).toBe('holiday');
      holidayId = res.body.event.id;
    });

    it('lists calendar events filtered by semester', async () => {
      const res = await request(app)
        .get(`/api/calendar/events?semesterId=${semesterA1Id}`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.events.length).toBeGreaterThanOrEqual(1);
      const found = res.body.events.find((e: any) => e.id === holidayId);
      expect(found).toBeDefined();
    });

    it('updates a calendar event', async () => {
      const res = await request(app)
        .put(`/api/calendar/events/${holidayId}`)
        .set('Cookie', cookieA)
        .send({
          name: 'Updated Festival Holiday',
          notes: 'Administrative holiday announced',
        });

      expect(res.status).toBe(200);
      expect(res.body.event.name).toBe('Updated Festival Holiday');
      expect(res.body.event.notes).toBe('Administrative holiday announced');
    });

    it('tenant isolation: User B cannot update or delete User A calendar events', async () => {
      const putRes = await request(app)
        .put(`/api/calendar/events/${holidayId}`)
        .set('Cookie', cookieB)
        .send({ name: 'Hacked Holiday' });
      expect(putRes.status).toBe(404);

      const delRes = await request(app)
        .delete(`/api/calendar/events/${holidayId}`)
        .set('Cookie', cookieB);
      expect(delRes.status).toBe(404);
    });
  });

  describe('Holiday & No-Class Day Expected Session Suppression', () => {
    it('normal weekday generates all scheduled timetable slots when not a holiday', async () => {
      // 2026-11-02 is a Monday without any holidays
      const res = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=2026-11-02`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.isSuppressed).toBe(false);
      expect(res.body.expectedSessions.length).toBe(2);
      expect(res.body.expectedSessions[0].subjectName).toBe('Discrete Mathematics');
      expect(res.body.expectedSessions[1].subjectName).toBe('Physics Lab');
    });

    it('full-day holiday suppresses all expected class generation for that date', async () => {
      // 2026-11-09 is a Monday marked as holiday
      const res = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=2026-11-09`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.isSuppressed).toBe(true);
      expect(res.body.suppressionType).toBe('holiday');
      expect(res.body.expectedSessions.length).toBe(0);
    });

    it('no-class day suppresses all expected class generation for that date', async () => {
      // Create no-class day on 2026-11-16 (Monday)
      await request(app)
        .post('/api/calendar/events')
        .set('Cookie', cookieA)
        .send({
          semesterId: semesterA1Id,
          eventDate: '2026-11-16',
          name: 'Annual Sports Day',
          eventType: 'no_class_day',
        });

      const res = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=2026-11-16`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.isSuppressed).toBe(true);
      expect(res.body.suppressionType).toBe('no_class_day');
      expect(res.body.expectedSessions.length).toBe(0);
    });

    it('holiday in Semester 1 does NOT affect Semester 2', async () => {
      // Create subject & timetable for Semester 2 on Monday
      const sub2 = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookieA)
        .send({
          semesterId: semesterA2Id,
          name: 'Algorithms II',
          code: 'CS301',
        });

      await request(app)
        .post('/api/timetable')
        .set('Cookie', cookieA)
        .send({
          semesterId: semesterA2Id,
          subjectId: sub2.body.subject.id,
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '09:55',
        });

      // Check Semester 2 on 2026-11-09 (holiday was only added to Semester 1)
      const res = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA2Id}&date=2026-11-09`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.isSuppressed).toBe(false);
      expect(res.body.expectedSessions.length).toBe(1);
    });
  });

  describe('Individual Class Cancellations', () => {
    it('matches subject cancellations by optional period across inclusive date ranges', async () => {
      const cancel = (eventDate: string, periodNumber?: number, endDate?: string) =>
        request(app).post('/api/calendar/events').set('Cookie', cookieA).send({
          semesterId: semesterA1Id, subjectId: subjectMathId, eventType: 'class_cancellation',
          name: 'Math cancelled', eventDate, periodNumber, endDate,
        }).expect(201);
      const expected = async (date: string) => {
        const res = await request(app).get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=${date}`)
          .set('Cookie', cookieA).expect(200);
        return res.body.expectedSessions.map((s: { subjectId: string }) => s.subjectId);
      };
      await cancel('2026-11-30', 2);
      expect(await expected('2026-11-30')).toEqual([subjectMathId, subjectPhysicsId]);
      await cancel('2026-12-01', 1, '2026-12-14');
      expect(await expected('2026-12-07')).toEqual([subjectPhysicsId]);
      expect(await expected('2026-12-14')).toEqual([subjectPhysicsId]);
      await cancel('2026-10-26');
      expect(await expected('2026-10-26')).toEqual([subjectPhysicsId]);
    });

    it('individual class cancellation suppresses only that slot, preserving other classes on the same day', async () => {
      // On 2026-11-23 (Monday), cancel only Math (period 1)
      const cancelRes = await request(app)
        .post('/api/calendar/events')
        .set('Cookie', cookieA)
        .send({
          semesterId: semesterA1Id,
          eventDate: '2026-11-23',
          name: 'Math Prof Unavailable',
          eventType: 'class_cancellation',
          timetableEntryId: timetableMathId,
          subjectId: subjectMathId,
          periodNumber: 1,
        });

      expect(cancelRes.status).toBe(201);

      // Check expected sessions on 2026-11-23
      const res = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=2026-11-23`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.isSuppressed).toBe(false); // Day as a whole is not suppressed
      // Math is suppressed; Physics remains expected!
      expect(res.body.expectedSessions.length).toBe(1);
      expect(res.body.expectedSessions[0].subjectId).toBe(subjectPhysicsId);
      expect(res.body.expectedSessions[0].subjectName).toBe('Physics Lab');
    });
  });

  describe('Date-Range Events and Boundary Handling', () => {
    it('rejects date range where endDate is before eventDate', async () => {
      const res = await request(app)
        .post('/api/calendar/events')
        .set('Cookie', cookieA)
        .send({
          semesterId: semesterA1Id,
          eventDate: '2026-12-28',
          endDate: '2026-12-24', // Invalid: before start
          name: 'Invalid Holiday Range',
          eventType: 'holiday',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('creates a multi-day holiday date range and suppresses all dates across the range', async () => {
      const createRes = await request(app)
        .post('/api/calendar/events')
        .set('Cookie', cookieA)
        .send({
          semesterId: semesterA1Id,
          eventDate: '2026-12-21', // Monday
          endDate: '2026-12-25',   // Friday
          name: 'Winter Break',
          eventType: 'holiday',
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.event.endDate).toBe('2026-12-25');

      // Check start date (Monday 2026-12-21)
      const resStart = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=2026-12-21`)
        .set('Cookie', cookieA);

      expect(resStart.status).toBe(200);
      expect(resStart.body.isSuppressed).toBe(true);
      expect(resStart.body.suppressionReason).toBe('Winter Break');
      expect(resStart.body.expectedSessions.length).toBe(0);

      // Check date inside range (Wednesday 2026-12-23)
      const resMid = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=2026-12-23`)
        .set('Cookie', cookieA);

      expect(resMid.status).toBe(200);
      expect(resMid.body.isSuppressed).toBe(true);
      expect(resMid.body.suppressionReason).toBe('Winter Break');

      // Check date outside range (Monday 2026-12-28)
      const resAfter = await request(app)
        .get(`/api/calendar/expected-sessions?semesterId=${semesterA1Id}&date=2026-12-28`)
        .set('Cookie', cookieA);

      expect(resAfter.status).toBe(200);
      expect(resAfter.body.isSuppressed).toBe(false);
      expect(resAfter.body.expectedSessions.length).toBe(2);
    });
  });
});

