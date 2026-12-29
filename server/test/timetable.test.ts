import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { semesters, subjects, timetableEntries, sessionAuditLogs } from '../db/schema/index.js';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Timetable API: CRUD, Overlaps, Multi-period & Tenant Isolation', () => {
  const ts = Date.now();
  const studentA = {
    displayName: 'Student A',
    email: `student_tt_a_${ts}@test.edu`,
    password: 'Password123!',
  };
  const studentB = {
    displayName: 'Student B',
    email: `student_tt_b_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookieA: string;
  let cookieB: string;
  let semA1Id: string;
  let semA2Id: string;
  let semBId: string;
  let subjectMathA1Id: string;
  let subjectPhysicsA1Id: string;
  let subjectChemistryA2Id: string;
  let subjectCSBId: string;

  beforeAll(async () => {
    // 1. Register Student A
    const resA = await request(app).post('/api/auth/register').send(studentA);
    const cookiesA = resA.headers['set-cookie'];
    const cookieArrayA = Array.isArray(cookiesA) ? cookiesA : [cookiesA || ''];
    cookieA = cookieArrayA.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // Retrieve initial semester for Student A
    const semResA = await request(app).get('/api/semesters').set('Cookie', cookieA);
    semA1Id = semResA.body.semesters[0].id;

    // Create subjects for Student A in Semester 1
    const subMath = await request(app).post('/api/subjects').set('Cookie', cookieA).send({
      semesterId: semA1Id,
      name: 'Engineering Mathematics',
      code: 'MATH101',
      type: 'Theory',
      requiredThreshold: 75,
    });
    subjectMathA1Id = subMath.body.subject.id;

    const subPhys = await request(app).post('/api/subjects').set('Cookie', cookieA).send({
      semesterId: semA1Id,
      name: 'Applied Physics',
      code: 'PHY101',
      type: 'Theory',
      requiredThreshold: 75,
    });
    subjectPhysicsA1Id = subPhys.body.subject.id;

    // Create Semester 2 for Student A
    const sem2Res = await request(app).post('/api/semesters').set('Cookie', cookieA).send({
      institutionName: 'Tech University',
      academicYear: '2026-2027',
      name: 'Semester 2',
      startDate: '2026-08-01',
      endDate: '2026-12-15',
      status: 'active',
    });
    semA2Id = sem2Res.body.semester.id;

    const subChem = await request(app).post('/api/subjects').set('Cookie', cookieA).send({
      semesterId: semA2Id,
      name: 'Organic Chemistry',
      code: 'CHEM201',
      type: 'Lab',
      requiredThreshold: 80,
    });
    subjectChemistryA2Id = subChem.body.subject.id;

    // 2. Register Student B
    const resB = await request(app).post('/api/auth/register').send(studentB);
    const cookiesB = resB.headers['set-cookie'];
    const cookieArrayB = Array.isArray(cookiesB) ? cookiesB : [cookiesB || ''];
    cookieB = cookieArrayB.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    const semResB = await request(app).get('/api/semesters').set('Cookie', cookieB);
    semBId = semResB.body.semesters[0].id;

    const subCS = await request(app).post('/api/subjects').set('Cookie', cookieB).send({
      semesterId: semBId,
      name: 'Computer Architecture',
      code: 'CS201',
      type: 'Theory',
      requiredThreshold: 75,
    });
    subjectCSBId = subCS.body.subject.id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('saves period times only for the owning semester and rejects invalid schedules', async () => {
    const url = '/api/semesters/' + semA1Id;
    const period = { kind: 'period', start: '08:00', end: '08:55' };
    const periodTimes = [period, { kind: 'break', start: '08:55', end: '09:20' }];
    await request(app).patch(url).set('Cookie', cookieA).send({ periodTimes }).expect(200);
    await request(app).patch(url).set('Cookie', cookieB).send({ periodTimes }).expect(404);
    for (const invalid of [[], [period, period], [{ ...period, end: '25:00' }]]) {
      await request(app).patch(url).set('Cookie', cookieA).send({ periodTimes: invalid }).expect(400);
    }
    const list = await request(app).get('/api/semesters').set('Cookie', cookieA);
    const saved = (id: string) => list.body.semesters.find((s: {id: string}) => s.id === id).periodTimes;
    expect(saved(semA1Id)).toEqual(periodTimes);
    expect(saved(semA2Id)).toBeNull();
  });

  it('1. Successfully creates a recurring timetable entry for a semester and subject', async () => {
    const res = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 1, // Monday
        startTime: '09:00',
        endTime: '09:55',
        room: 'Hall 101',
        sessionType: 'Theory',
        periodNumber: 1,
        notes: 'Bring calculator',
      });

    expect(res.status).toBe(201);
    expect(res.body.entry).toBeDefined();
    expect(res.body.entry.subjectName).toBe('Engineering Mathematics');
    expect(res.body.entry.startTime).toBe('09:00');
    expect(res.body.entry.endTime).toBe('09:55');
    expect(res.body.entry.dayOfWeek).toBe(1);
    expect(res.body.entry.periodNumber).toBe(1);
  });

  it('2. Lists timetable entries filtered by semester and sorted by day and time', async () => {
    // Add second class on Monday at 10:00 - 10:55
    await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectPhysicsA1Id,
        dayOfWeek: 1, // Monday
        startTime: '10:00',
        endTime: '10:55',
        room: 'Lab 2',
        sessionType: 'Theory',
        periodNumber: 2,
      });

    const listRes = await request(app)
      .get(`/api/timetable?semesterId=${semA1Id}`)
      .set('Cookie', cookieA);

    expect(listRes.status).toBe(200);
    expect(listRes.body.timetable.length).toBe(2);
    expect(listRes.body.timetable[0].startTime).toBe('09:00');
    expect(listRes.body.timetable[1].startTime).toBe('10:00');
    expect(listRes.body.timetable[0].subjectName).toBe('Engineering Mathematics');
    expect(listRes.body.timetable[1].subjectName).toBe('Applied Physics');
  });

  it('3. Rejects invalid time ranges where end time is not after start time', async () => {
    // Equal times
    const res1 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 2,
        startTime: '11:00',
        endTime: '11:00',
      });
    expect(res1.status).toBe(400);

    // End time earlier than start time
    const res2 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 2,
        startTime: '14:00',
        endTime: '13:00',
      });
    expect(res2.status).toBe(400);

    // Malformed time string
    const res3 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 2,
        startTime: '25:70',
        endTime: '26:00',
      });
    expect(res3.status).toBe(400);
  });

  it('4. Rejects overlapping schedule entries for the same student, semester, and day', async () => {
    // Existing is 09:00 - 09:55
    // Attempt overlap: 09:30 - 10:30
    const overlapRes1 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectPhysicsA1Id,
        dayOfWeek: 1,
        startTime: '09:30',
        endTime: '10:30',
      });
    expect(overlapRes1.status).toBe(409);
    expect(overlapRes1.body.error).toContain('Schedule conflict');

    // Attempt exact overlap: 09:00 - 09:55
    const overlapRes2 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectPhysicsA1Id,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:55',
      });
    expect(overlapRes2.status).toBe(409);

    // Attempt engulfing overlap: 08:30 - 10:30
    const overlapRes3 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectPhysicsA1Id,
        dayOfWeek: 1,
        startTime: '08:30',
        endTime: '10:30',
      });
    expect(overlapRes3.status).toBe(409);

    // Touching borders is ALLOWED: 09:55 - 10:00
    const adjacentRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 1,
        startTime: '09:55',
        endTime: '10:00',
      });
    expect(adjacentRes.status).toBe(201);
  });

  it('5. Allows multiple periods of the same subject on the same day without collision', async () => {
    // Add period 3 for Engineering Mathematics later in the afternoon: 14:00 - 14:55
    const multiPeriodRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 1,
        startTime: '14:00',
        endTime: '14:55',
        room: 'Hall 101',
        periodNumber: 3,
      });

    expect(multiPeriodRes.status).toBe(201);
    expect(multiPeriodRes.body.entry.periodNumber).toBe(3);
    expect(multiPeriodRes.body.entry.subjectName).toBe('Engineering Mathematics');
  });

  it('6. Rejects subject and semester mismatches', async () => {
    // Try to create entry in Semester 1 using subjectChemistryA2Id (which belongs to Semester 2)
    const mismatchRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 3,
        startTime: '11:00',
        endTime: '12:00',
      });

    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.error).toContain('does not belong to the selected semester');
  });

  it('7. Edits an existing timetable entry and enforces overlap rules during updates', async () => {
    // Create an entry to update
    const createRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 3, // Wednesday
        startTime: '11:00',
        endTime: '11:55',
      });
    const entryId = createRes.body.entry.id;

    // Update room and notes
    const updateRes = await request(app)
      .put(`/api/timetable/${entryId}`)
      .set('Cookie', cookieA)
      .send({
        room: 'Seminar Hall 3',
        notes: 'Guest lecturer',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.entry.room).toBe('Seminar Hall 3');
    expect(updateRes.body.entry.notes).toBe('Guest lecturer');

    // Create another entry on Wednesday: 12:00 - 13:00
    await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectPhysicsA1Id,
        dayOfWeek: 3,
        startTime: '12:00',
        endTime: '13:00',
      });

    // Try to edit entryId so it overlaps with 12:00 - 13:00
    const invalidUpdateRes = await request(app)
      .put(`/api/timetable/${entryId}`)
      .set('Cookie', cookieA)
      .send({
        endTime: '12:30',
      });
    expect(invalidUpdateRes.status).toBe(409);
  });

  it('8. Deletes an existing timetable entry', async () => {
    const createRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 4, // Thursday
        startTime: '15:00',
        endTime: '16:00',
      });
    const entryId = createRes.body.entry.id;

    const delRes = await request(app)
      .delete(`/api/timetable/${entryId}`)
      .set('Cookie', cookieA);
    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);

    // Verify it is gone
    const listRes = await request(app)
      .get(`/api/timetable?semesterId=${semA1Id}`)
      .set('Cookie', cookieA);
    const exists = listRes.body.timetable.some((t: any) => t.id === entryId);
    expect(exists).toBe(false);
  });

  it('9. Tenant Isolation: User B cannot view, modify, or delete User A entries or attach to User A subjects/semesters', async () => {
    // Find one of User A's entries
    const listA = await request(app)
      .get(`/api/timetable?semesterId=${semA1Id}`)
      .set('Cookie', cookieA);
    const userAEntryId = listA.body.timetable[0].id;

    // Student B tries to view Student A's timetable
    const listForbidden = await request(app)
      .get(`/api/timetable?semesterId=${semA1Id}`)
      .set('Cookie', cookieB);
    expect(listForbidden.status).toBe(404);

    // Student B tries to edit Student A's entry
    const editForbidden = await request(app)
      .put(`/api/timetable/${userAEntryId}`)
      .set('Cookie', cookieB)
      .send({ room: 'Hacked Room' });
    expect(editForbidden.status).toBe(404);

    // Student B tries to delete Student A's entry
    const deleteForbidden = await request(app)
      .delete(`/api/timetable/${userAEntryId}`)
      .set('Cookie', cookieB);
    expect(deleteForbidden.status).toBe(404);

    // Student B tries to create entry using Student A's subject
    const createForbidden = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieB)
      .send({
        semesterId: semBId,
        subjectId: subjectMathA1Id,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '10:00',
      });
    expect(createForbidden.status).toBe(400);
  });

  it('10. Switching semesters isolates schedules without leakage', async () => {
    // Add entry to Semester 2 for Student A
    await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 2, // Tuesday
        startTime: '10:00',
        endTime: '12:00',
        sessionType: 'Lab',
      });

    // List Semester 1
    const listSem1 = await request(app)
      .get(`/api/timetable?semesterId=${semA1Id}`)
      .set('Cookie', cookieA);
    expect(listSem1.body.timetable.every((e: any) => e.semesterId === semA1Id)).toBe(true);
    expect(listSem1.body.timetable.some((e: any) => e.subjectName === 'Organic Chemistry')).toBe(false);

    // List Semester 2
    const listSem2 = await request(app)
      .get(`/api/timetable?semesterId=${semA2Id}`)
      .set('Cookie', cookieA);
    expect(listSem2.body.timetable.length).toBe(1);
    expect(listSem2.body.timetable[0].subjectName).toBe('Organic Chemistry');
  });

  it('11. Idempotent check-in: duplicate check-ins for same period update existing session without duplicate rows', async () => {
    const sessionDate = '2026-10-26';

    // First check-in for Period 1: attended
    const checkIn1 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectMathA1Id,
        sessionDate,
        periodNumber: 1,
        status: 'conducted',
        outcome: 'attended',
      });
    expect(checkIn1.status).toBe(201);
    const sessionId = checkIn1.body.session.id;

    // Second check-in for SAME date & period slot: marked absent (correction)
    const checkIn2 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectMathA1Id,
        sessionDate,
        periodNumber: 1,
        status: 'conducted',
        outcome: 'absent',
      });
    expect(checkIn2.status).toBe(200);
    expect(checkIn2.body.session.id).toBe(sessionId); // Same session ID, no duplicate row
    expect(checkIn2.body.session.outcome).toBe('absent');

    // Audit log was recorded for the correction
    const audits = await db
      .select()
      .from(sessionAuditLogs)
      .where(eq(sessionAuditLogs.classSessionId, sessionId));
    expect(audits.length).toBeGreaterThanOrEqual(1);
    expect(audits[0].newOutcome).toBe('absent');
  });

  it('12. Multiple periods for the same subject on the same day create distinct sessions', async () => {
    const sessionDate = '2026-10-27';

    // Period 1
    const p1 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectMathA1Id,
        sessionDate,
        periodNumber: 1,
        status: 'conducted',
        outcome: 'attended',
      });
    expect(p1.status).toBe(201);

    // Period 3
    const p3 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectMathA1Id,
        sessionDate,
        periodNumber: 3,
        status: 'conducted',
        outcome: 'absent',
      });
    expect(p3.status).toBe(201);
    expect(p1.body.session.id).not.toBe(p3.body.session.id);
  });

  it('13. Viewing an archived semester does not automatically reactivate it', async () => {
    // Semester 1 is archived because Semester 2 was created as active
    const getArchived = await request(app)
      .get(`/api/semesters/${semA1Id}`)
      .set('Cookie', cookieA);
    expect(getArchived.status).toBe(200);
    expect(getArchived.body.semester.status).toBe('archived');

    // Query overview with semesterId=semA1Id
    const overviewRes = await request(app)
      .get(`/api/attendance/overview?semesterId=${semA1Id}`)
      .set('Cookie', cookieA);
    expect(overviewRes.status).toBe(200);

    // Re-verify that Semester 1 is STILL archived
    const checkArchivedAgain = await request(app)
      .get(`/api/semesters/${semA1Id}`)
      .set('Cookie', cookieA);
    expect(checkArchivedAgain.body.semester.status).toBe('archived');
  });

  it('14. Bug 1 Regression: Allows Monday 09:00 AM – 09:55 AM timetable creation and normalizes 12h/24h times', async () => {
    // Exact user scenario:
    // Day: Monday (1)
    // Subject: Chemistry in Semester 2 (Lab)
    // Start: 09:00 AM
    // End: 09:55 AM
    // Session Type: Theory
    // Period Slot: 1
    const createRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 1, // Monday
        startTime: '09:00 AM',
        endTime: '09:55 AM',
        sessionType: 'Theory',
        periodNumber: 1,
        room: '',
        notes: '',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.entry).toBeDefined();
    // Normalized to 24h
    expect(createRes.body.entry.startTime).toBe('09:00');
    expect(createRes.body.entry.endTime).toBe('09:55');
    expect(createRes.body.entry.periodNumber).toBe(1);
    expect(createRes.body.entry.dayOfWeek).toBe(1);

    const entryId = createRes.body.entry.id;

    // Verify editing works
    const editRes = await request(app)
      .put(`/api/timetable/${entryId}`)
      .set('Cookie', cookieA)
      .send({
        startTime: '10:00 AM',
        endTime: '10:55 AM',
        room: 'Lab 302',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.entry.startTime).toBe('10:00');
    expect(editRes.body.entry.endTime).toBe('10:55');
    expect(editRes.body.entry.room).toBe('Lab 302');

    // Verify deleting works
    const delRes = await request(app)
      .delete(`/api/timetable/${entryId}`)
      .set('Cookie', cookieA);
    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);
  });

  it('15. Bug 1 Regression: Returns actionable human-readable validation errors instead of generic message', async () => {
    // Submit invalid time format
    const invalidTimeRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 1,
        startTime: 'not-a-time',
        endTime: '09:55 AM',
      });

    expect(invalidTimeRes.status).toBe(400);
    expect(invalidTimeRes.body.error).toContain('startTime');
    expect(invalidTimeRes.body.error).toContain('valid time');
    expect(invalidTimeRes.body.details).toBeDefined();

    // Submit invalid end time earlier than start time
    const invalidOrderRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 1,
        startTime: '11:00 AM',
        endTime: '10:00 AM',
      });

    expect(invalidOrderRes.status).toBe(400);
    expect(invalidOrderRes.body.error).toContain('End time must be after start time');
  });

  it('16. Edge Case: Rejects start time equal to end time with actionable message', async () => {
    const res = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 2,
        startTime: '10:00 AM',
        endTime: '10:00 AM',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('End time must be after start time');
    expect(res.body.error).not.toBe('Validation failed');
  });

  it('17. Edge Case: Rejects out-of-range hours and minutes in 12h and 24h formats', async () => {
    // 25:00 in 24h
    const res24 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 2,
        startTime: '25:00',
        endTime: '26:00',
      });
    expect(res24.status).toBe(400);
    expect(res24.body.error).toContain('startTime');
    expect(res24.body.error).toContain('valid time');

    // 13:00 PM in 12h (13 is invalid for 12h)
    const res12 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 2,
        startTime: '13:00 PM',
        endTime: '02:00 PM',
      });
    expect(res12.status).toBe(400);
    expect(res12.body.error).toContain('startTime');
    expect(res12.body.error).toContain('valid time');

    // 09:65 minute overflow
    const resMin = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 2,
        startTime: '09:65',
        endTime: '10:00',
      });
    expect(resMin.status).toBe(400);
    expect(resMin.body.error).toContain('startTime');
  });

  it('18. Edge Case: Rejects missing required fields with clear field-specific errors, never generic "Validation failed"', async () => {
    const resEmpty = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({});

    expect(resEmpty.status).toBe(400);
    expect(resEmpty.body.error).not.toBe('Validation failed');
    expect(resEmpty.body.error).toContain('Semester ID');
    expect(resEmpty.body.error).toContain('Subject ID');
    expect(resEmpty.body.details).toBeDefined();
    expect(resEmpty.body.details.semesterId).toBeDefined();
    expect(resEmpty.body.details.subjectId).toBeDefined();
  });

  it('19. Edge Case: Rejects out-of-range period slots (< 1 or > 20)', async () => {
    const resUnder = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 2,
        startTime: '09:00',
        endTime: '09:55',
        periodNumber: 0,
      });
    expect(resUnder.status).toBe(400);
    expect(resUnder.body.error).toContain('Period slot must be at least 1');

    const resOver = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 2,
        startTime: '09:00',
        endTime: '09:55',
        periodNumber: 25,
      });
    expect(resOver.status).toBe(400);
    expect(resOver.body.error).toContain('Period slot cannot exceed 20');
  });

  it('20. Edge Case: Rejects subject that belongs to a different semester', async () => {
    // Subject Math is in Semester 1 (semA1Id), but request sends Semester 2 (semA2Id)
    const resMismatch = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 3,
        startTime: '09:00 AM',
        endTime: '09:55 AM',
      });

    expect(resMismatch.status).toBe(400);
    expect(resMismatch.body.error).toContain('Selected subject does not exist or does not belong to the selected semester');
  });

  it('21. Edge Case: Rejects schedule overlap and returns 409 with conflicting class details', async () => {
    // First slot: Wednesday 10:00 - 11:30
    const slot1 = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 3,
        startTime: '10:00 AM',
        endTime: '11:30 AM',
        sessionType: 'Lab',
      });
    expect(slot1.status).toBe(201);
    const slot1Id = slot1.body.entry.id;

    // Overlapping slot: Wednesday 11:00 - 12:00 (overlaps by 30 mins)
    const slotOverlap = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA2Id,
        subjectId: subjectChemistryA2Id,
        dayOfWeek: 3,
        startTime: '11:00 AM',
        endTime: '12:00 PM',
      });
    expect(slotOverlap.status).toBe(409);
    expect(slotOverlap.body.error).toContain('Schedule conflict: overlaps with Organic Chemistry (10:00 - 11:30)');

    // Clean up
    await request(app).delete(`/api/timetable/${slot1Id}`).set('Cookie', cookieA);
  });

  it('22. Regression: Automatically submits valid subject UUID when creating timetable slot and joins human-readable subject name', async () => {
    // Student A creates a timetable slot using Applied Physics (subjectPhysicsA1Id)
    const createRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectPhysicsA1Id,
        dayOfWeek: 4,
        startTime: '14:00',
        endTime: '14:55',
        room: 'Lab-102',
        sessionType: 'Theory',
        periodNumber: 5,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.entry).toBeDefined();
    expect(createRes.body.entry.subjectId).toBe(subjectPhysicsA1Id);
    expect(createRes.body.entry.subjectName).toBe('Applied Physics');
    expect(createRes.body.entry.subjectCode).toBe('PHY101');

    // Retrieve timetable and verify joined subject data
    const listRes = await request(app)
      .get(`/api/timetable?semesterId=${semA1Id}`)
      .set('Cookie', cookieA);

    expect(listRes.status).toBe(200);
    const foundEntry = listRes.body.timetable.find((t: any) => t.id === createRes.body.entry.id);
    expect(foundEntry).toBeDefined();
    expect(foundEntry.subjectId).toBe(subjectPhysicsA1Id);
    expect(foundEntry.subjectName).toBe('Applied Physics');
    expect(foundEntry.subjectCode).toBe('PHY101');

    // Clean up
    await request(app).delete(`/api/timetable/${createRes.body.entry.id}`).set('Cookie', cookieA);
  });

  it('23. Regression: Rejects invalid or mock non-UUID subject identifier with 400 and clear error message', async () => {
    const invalidPayloads = ['phy-theory', 'PHY', '12345', ''];

    for (const invalidSubjectId of invalidPayloads) {
      const res = await request(app)
        .post('/api/timetable')
        .set('Cookie', cookieA)
        .send({
          semesterId: semA1Id,
          subjectId: invalidSubjectId,
          dayOfWeek: 5,
          startTime: '10:00',
          endTime: '10:55',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Valid subject UUID is required');
      expect(res.body.details?.subjectId).toBeDefined();
    }
  });

  it('24. Rejects creating timetable slot for an archived subject', async () => {
    // Create and archive a subject
    const archSub = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        name: 'Obsolete Course',
        code: 'OBS101',
      });
    const archSubId = archSub.body.subject.id;

    await request(app).delete(`/api/subjects/${archSubId}`).set('Cookie', cookieA);

    // Attempt to schedule for archived subject
    const res = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: archSubId,
        dayOfWeek: 2,
        startTime: '16:00',
        endTime: '16:50',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('archived subject');
  });

  it('25. Rejects updating timetable entry to point to an archived subject', async () => {
    // Create an active entry
    const entryRes = await request(app)
      .post('/api/timetable')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        subjectId: subjectMathA1Id,
        dayOfWeek: 4,
        startTime: '16:00',
        endTime: '16:50',
      });
    expect(entryRes.status).toBe(201);
    const entryId = entryRes.body.entry.id;

    // Create and archive a separate subject
    const sub = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({
        semesterId: semA1Id,
        name: 'Another Obsolete Course',
        code: 'OBS102',
      });
    await request(app).delete(`/api/subjects/${sub.body.subject.id}`).set('Cookie', cookieA);

    // Attempt to update entry to point to the archived subject
    const updateRes = await request(app)
      .put(`/api/timetable/${entryId}`)
      .set('Cookie', cookieA)
      .send({
        subjectId: sub.body.subject.id,
      });

    expect(updateRes.status).toBe(400);
    expect(updateRes.body.error).toContain('archived subject');

    // Clean up
    await request(app).delete(`/api/timetable/${entryId}`).set('Cookie', cookieA);
  });
});
