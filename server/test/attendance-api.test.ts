import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { sessionAuditLogs, subjects, semesters } from '../db/schema/index.js';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Attendance API Ledger, Corrections & Authorization', () => {
  const ts = Date.now();
  const user1 = {
    displayName: 'Student One',
    email: `one_${ts}@test.edu`,
    password: 'Password123!',
  };
  const user2 = {
    displayName: 'Student Two',
    email: `two_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookie1: string;
  let cookie2: string;
  let semester1Id: string;
  let subject1Id: string;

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

    // Get active semester for User 1
    const semRes = await request(app).get('/api/semesters').set('Cookie', cookie1);
    semester1Id = semRes.body.semesters[0].id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('validates subject threshold rules on creation', async () => {
    // 1. Rejects personal target below required threshold
    const invalidRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie1)
      .send({
        semesterId: semester1Id,
        name: 'Physics',
        requiredThreshold: 80.0,
        personalTarget: 70.0, // Invalid: below required
      });

    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error).toBe('Validation failed');

    // 2. Succeeds with valid configurable threshold (e.g. 75% required, 85% personal target)
    const validRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie1)
      .send({
        semesterId: semester1Id,
        name: 'Applied Physics',
        code: 'PHY101',
        type: 'Theory',
        requiredThreshold: 75.0,
        personalTarget: 85.0,
        unitWeight: 1,
      });

    expect(validRes.status).toBe(201);
    expect(validRes.body.subject.requiredThreshold).toBe('75.00');
    expect(validRes.body.subject.personalTarget).toBe('85.00');
    subject1Id = validRes.body.subject.id;
  });

  it('supports multiple legitimate periods for the same subject on the same date', async () => {
    // Period 1 on 2026-10-12
    const p1 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookie1)
      .send({
        subjectId: subject1Id,
        sessionDate: '2026-10-12',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'attended',
        startTime: '09:00',
        endTime: '09:55',
      });
    expect(p1.status).toBe(201);

    // Period 2 on 2026-10-12 (same date, same subject, second period)
    const p2 = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookie1)
      .send({
        subjectId: subject1Id,
        sessionDate: '2026-10-12',
        periodNumber: 2,
        status: 'conducted',
        outcome: 'attended',
        startTime: '10:00',
        endTime: '10:55',
      });
    expect(p2.status).toBe(201);

    // Verify both periods exist on the ledger for that date
    const listRes = await request(app)
      .get(`/api/sessions?subjectId=${subject1Id}&date=2026-10-12`)
      .set('Cookie', cookie1);

    expect(listRes.status).toBe(200);
    expect(listRes.body.sessions).toHaveLength(2);
  });

  it('updates existing session and avoids duplicate records when logging same period', async () => {
    // Re-log Period 1 on 2026-10-12 as Absent
    const res = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookie1)
      .send({
        subjectId: subject1Id,
        sessionDate: '2026-10-12',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'absent',
      });

    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(true);

    // Ledger still has exactly 2 records for this date
    const listRes = await request(app)
      .get(`/api/sessions?subjectId=${subject1Id}&date=2026-10-12`)
      .set('Cookie', cookie1);

    expect(listRes.body.sessions).toHaveLength(2);
  });

  it('records an auditable trail when a session is corrected with a reason', async () => {
    // 1. Create a session on 2026-10-14 as Absent
    const createRes = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookie1)
      .send({
        subjectId: subject1Id,
        sessionDate: '2026-10-14',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'absent',
      });

    const sessionId = createRes.body.session.id;

    // 2. Correct the session to Attended with an audit reason
    const correctRes = await request(app)
      .post(`/api/sessions/${sessionId}/correct`)
      .set('Cookie', cookie1)
      .send({
        outcome: 'attended',
        reason: 'Professor mistakenly marked absent; rectified after lab logbook verification',
      });

    expect(correctRes.status).toBe(200);
    expect(correctRes.body.session.outcome).toBe('attended');

    // 3. Verify audit log entry in database
    const audits = await db
      .select()
      .from(sessionAuditLogs)
      .where(eq(sessionAuditLogs.classSessionId, sessionId));

    expect(audits.length).toBeGreaterThan(0);
    const correctionAudit = audits.find((a) => a.action === 'correction');
    expect(correctionAudit).toBeDefined();
    expect(correctionAudit!.previousOutcome).toBe('absent');
    expect(correctionAudit!.newOutcome).toBe('attended');
    expect(correctionAudit!.reason).toContain('Professor mistakenly marked absent');
  });

  it('strictly ensures cancelled classes do not affect attendance numerator or denominator', async () => {
    // 1. Record a cancelled session
    const cancelRes = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookie1)
      .send({
        subjectId: subject1Id,
        sessionDate: '2026-10-15',
        periodNumber: 1,
        status: 'cancelled',
        outcome: 'cancelled',
      });
    expect(cancelRes.status).toBe(201);

    // 2. Compute stats:
    // P1 (absent) = 0/1
    // P2 (attended) = 1/1
    // Oct 14 (corrected attended) = 1/1
    // Oct 15 (cancelled) = 0/0
    // Total = 2 attended / 3 conducted = 66.67%
    const statsRes = await request(app)
      .get(`/api/subjects/${subject1Id}/stats`)
      .set('Cookie', cookie1);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.summary.attendedUnits).toBe(2);
    expect(statsRes.body.summary.conductedUnits).toBe(3);
    expect(statsRes.body.summary.currentPercentage).toBeCloseTo(66.667, 3);
  });

  it('enforces tenant authorization: User 2 cannot view or mutate User 1 subjects or sessions', async () => {
    // User 2 tries to fetch User 1's subject stats
    const statsRes = await request(app)
      .get(`/api/subjects/${subject1Id}/stats`)
      .set('Cookie', cookie2);

    expect(statsRes.status).toBe(404);
    expect(statsRes.body.error).toBe('Subject not found');

    // User 2 listing subjects does NOT see User 1's subject
    const listRes = await request(app).get('/api/subjects').set('Cookie', cookie2);
    expect(listRes.status).toBe(200);
    const subjectIds = listRes.body.subjects.map((s: any) => s.id);
    expect(subjectIds).not.toContain(subject1Id);
  });

  it('Bug 2 Regression: GET /api/sessions returns human-readable subject metadata and DELETE /api/sessions/:id functions cleanly', async () => {
    // 1. Fetch sessions for User 1
    const sessionsRes = await request(app).get('/api/sessions').set('Cookie', cookie1);
    expect(sessionsRes.status).toBe(200);
    expect(sessionsRes.body.sessions).toBeDefined();
    expect(sessionsRes.body.sessions.length).toBeGreaterThan(0);

    const session = sessionsRes.body.sessions.find((s: any) => s.subjectId === subject1Id);
    expect(session).toBeDefined();
    // Verify subject metadata is joined and returned
    expect(session.subjectName).toBe('Applied Physics');
    expect(session.subjectCode).toBe('PHY101');
    expect(session.subjectType).toBe('Theory');
    expect(session.periodNumber).toBeDefined();
    // Verify subjectName is NOT a UUID
    expect(session.subjectName).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    // 2. Tenant isolation on deletion: User 2 cannot delete User 1's session
    const deleteByOther = await request(app)
      .delete(`/api/sessions/${session.id}`)
      .set('Cookie', cookie2);
    expect(deleteByOther.status).toBe(404);

    // 3. User 1 deletes their own session
    const deleteRes = await request(app)
      .delete(`/api/sessions/${session.id}`)
      .set('Cookie', cookie1);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.success).toBe(true);

    // Verify session is removed
    const afterDelete = await request(app).get('/api/sessions').set('Cookie', cookie1);
    const deletedSession = afterDelete.body.sessions.find((s: any) => s.id === session.id);
    expect(deletedSession).toBeUndefined();
  });

  it('Issue #3 Regression: GET /api/sessions preserves human-readable subject names across archived subjects, renamed subjects, and semester switches', async () => {
    // 1. Create a subject "Chemistry 101" in semester1
    const chemRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie1)
      .send({
        semesterId: semester1Id,
        name: 'Chemistry 101',
        code: 'CHM101',
        type: 'Theory',
        requiredThreshold: 75.0,
      });
    expect(chemRes.status).toBe(201);
    const chemId = chemRes.body.subject.id;

    // 2. Log an attendance session for Chemistry 101
    const logRes = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookie1)
      .send({
        subjectId: chemId,
        sessionDate: '2026-10-20',
        periodNumber: 1,
        status: 'conducted',
        outcome: 'attended',
      });
    expect(logRes.status).toBe(201);

    // 3. Scenario: Archived Subject
    // Mark the subject as archived in DB
    await db.update(subjects).set({ isArchived: true }).where(eq(subjects.id, chemId));

    // Verify GET /api/sessions still resolves the human-readable subject name and code
    let sessionsRes = await request(app).get('/api/sessions').set('Cookie', cookie1);
    let chemSession = sessionsRes.body.sessions.find((s: any) => s.subjectId === chemId);
    expect(chemSession).toBeDefined();
    expect(chemSession.subjectName).toBe('Chemistry 101');
    expect(chemSession.subjectCode).toBe('CHM101');
    expect(chemSession.subjectName).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(chemSession.subjectCode).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    // 4. Scenario: Renamed Subject
    // Unarchive and rename the subject to "Advanced Chemistry"
    await db.update(subjects).set({ isArchived: false, name: 'Advanced Chemistry', code: 'CHM201' }).where(eq(subjects.id, chemId));

    sessionsRes = await request(app).get('/api/sessions').set('Cookie', cookie1);
    chemSession = sessionsRes.body.sessions.find((s: any) => s.subjectId === chemId);
    expect(chemSession).toBeDefined();
    expect(chemSession.subjectName).toBe('Advanced Chemistry');
    expect(chemSession.subjectCode).toBe('CHM201');

    // 5. Scenario: Switching Semesters / Archived Semesters
    // Create Semester 2 for User 1
    const sem2Res = await request(app)
      .post('/api/semesters')
      .set('Cookie', cookie1)
      .send({
        institutionName: 'State Tech',
        academicYear: '2026-2027',
        name: 'Winter 2026',
        startDate: '2026-12-01',
        endDate: '2027-05-20',
        status: 'active',
      });
    expect(sem2Res.status).toBe(201);
    const sem2Id = sem2Res.body.semester.id;

    // Create a subject "Algorithms" in Semester 2
    const algoRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie1)
      .send({
        semesterId: sem2Id,
        name: 'Algorithms',
        code: 'CS301',
        type: 'Theory',
        requiredThreshold: 80.0,
      });
    expect(algoRes.status).toBe(201);
    const algoId = algoRes.body.subject.id;

    const future = await request(app).post('/api/sessions').set('Cookie', cookie1)
      .send({ subjectId: algoId, sessionDate: '2999-01-01', outcome: 'attended' });
    expect(future.status).toBe(400);

    // Record session in Semester 2
    await request(app)
      .post('/api/sessions')
      .set('Cookie', cookie1)
      .send({
        subjectId: algoId,
        sessionDate: '2026-12-10',
        periodNumber: 2,
        status: 'conducted',
        outcome: 'attended',
      });

    // Verify GET /api/sessions returns human-readable names for BOTH semester 1 (archived term) and semester 2 (active term)
    sessionsRes = await request(app).get('/api/sessions').set('Cookie', cookie1);
    const sem1Record = sessionsRes.body.sessions.find((s: any) => s.subjectId === chemId);
    const sem2Record = sessionsRes.body.sessions.find((s: any) => s.subjectId === algoId);

    expect(sem1Record).toBeDefined();
    expect(sem1Record.subjectName).toBe('Advanced Chemistry');
    expect(sem1Record.subjectCode).toBe('CHM201');

    expect(sem2Record).toBeDefined();
    expect(sem2Record.subjectName).toBe('Algorithms');
    expect(sem2Record.subjectCode).toBe('CS301');

    // Neither has a UUID as subjectName or subjectCode
    expect(sem1Record.subjectName).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(sem2Record.subjectName).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    if (sem1Record.subjectCode) {
      expect(sem1Record.subjectCode).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    }
    if (sem2Record.subjectCode) {
      expect(sem2Record.subjectCode).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    }
  });

  it('tracks through the last working day inclusively and restores hidden sessions when cleared', async () => {
    const term = await request(app).post('/api/semesters').set('Cookie', cookie1)
      .send({ name: 'Winter', academicYear: '2026-2027', startDate: '2026-11-01', endDate: '2027-02-01' });
    const semesterId = term.body.semester.id;
    const subject = await request(app).post('/api/subjects').set('Cookie', cookie1)
      .send({ semesterId, name: 'Design', requiredThreshold: 75, unitWeight: 2, type: 'Lab' });
    const subjectId = subject.body.subject.id;
    const setDay = (lastWorkingDay: string | null, cookie = cookie1) => request(app)
      .patch('/api/semesters/' + semesterId).set('Cookie', cookie).send({ lastWorkingDay });
    const record = (sessionDate: string, outcome: string) => request(app).post('/api/sessions')
      .set('Cookie', cookie1).send({ subjectId, sessionDate, outcome });
    const summary = async () => (await request(app).get('/api/subjects/' + subjectId + '/stats')
      .set('Cookie', cookie1)).body.summary;
    await record('2026-12-11', 'absent').expect(201);
    await setDay('2026-12-10', cookie2).expect(404);
    await setDay('2026-10-31').expect(400);
    await setDay('2026-12-10').expect(200);
    await record('2026-12-10', 'attended').expect(201);
    await record('2026-12-11', 'attended').expect(400);
    expect(await summary()).toMatchObject({ attendedUnits: 2, conductedUnits: 2 });
    const planner = await request(app).get('/api/planner/overview').set('Cookie', cookie1).query({ semesterId });
    expect(planner.body.subjects[0].classCounts).toEqual({ attended: 1, total: 1 });
    const events = await request(app).get('/api/calendar/expected-sessions').set('Cookie', cookie1)
      .query({ semesterId, date: '2026-12-11' });
    expect(events.body).toMatchObject({ expectedSessions: [], suppressionType: 'semester_ended' });
    const history = await request(app).get('/api/sessions').set('Cookie', cookie1).query({ subjectId });
    expect(history.body.sessions).toHaveLength(1);
    await request(app).post('/api/calendar/events').set('Cookie', cookie1)
      .send({semesterId, eventType: 'holiday', eventDate: '2026-12-11', name: 'Break'}).expect(400);
    await setDay(null).expect(200);
    expect(await summary()).toMatchObject({ attendedUnits: 2, conductedUnits: 4 });
  });
});
