import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { subjects, classSessions } from '../db/schema/index.js';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Workstream 1: Subject Management & Archival Integration Tests', () => {
  const ts = Date.now();
  const user1 = {
    displayName: 'Subject Owner',
    email: `owner_${ts}@test.edu`,
    password: 'Password123!',
  };
  const user2 = {
    displayName: 'Subject Attacker',
    email: `attacker_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookie1: string;
  let cookie2: string;
  let semester1Id: string;
  let semester2Id: string;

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

    // Fetch default semesters
    const sem1Res = await request(app).get('/api/semesters').set('Cookie', cookie1);
    semester1Id = sem1Res.body.semesters[0].id;

    const sem2Res = await request(app).get('/api/semesters').set('Cookie', cookie2);
    semester2Id = sem2Res.body.semesters[0].id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps budget settings scoped to the owner, period and subject', async () => {
    const semester = (await request(app).get('/api/semesters').set('Cookie', cookie1)).body.semesters[0];
    expect(semester.nextCheckpoint).toBeNull();
    const date = semester.endDate;
    const patch = (nextCheckpoint: string | null) => request(app).patch('/api/semesters/' + semester.id)
      .set('Cookie', cookie1).send({ nextCheckpoint });
    await patch('2000-01-01').expect(400);
    expect((await patch(date)).body.semester.nextCheckpoint).toBe(date);
    const created = await request(app).post('/api/subjects').set('Cookie', cookie1)
      .send({ semesterId: semester.id, name: 'Budget lab', unitWeight: 2 }).expect(201);
    const path = '/api/subjects/' + created.body.subject.id;
    const totals = { expectedClasses: 60, checkpointEstimate: { date, total: 12 } };
    await request(app).put(path).set('Cookie', cookie2).send(totals).expect(404);
    await request(app).put(path).set('Cookie', cookie1).send({expectedClasses: -1}).expect(400);
    await request(app).put(path).set('Cookie', cookie1).send(totals).expect(200);
    const stats = await request(app).get(path + '/stats').set('Cookie', cookie1).expect(200);
    expect(stats.body.subject).toMatchObject(totals);
    await patch(null).expect(200);
  });

  describe('Subject Creation & Validation', () => {
    it('creates subject with full valid fields', async () => {
      const res = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester1Id,
          name: 'Data Structures and Algorithms',
          code: 'CS201',
          type: 'Theory',
          requiredThreshold: 75.0,
          personalTarget: 80.0,
          unitWeight: 1,
          instructor: 'Dr. Turing',
          room: 'Hall B',
        });

      expect(res.status).toBe(201);
      expect(res.body.subject).toBeDefined();
      expect(res.body.subject.name).toBe('Data Structures and Algorithms');
      expect(res.body.subject.code).toBe('CS201');
      expect(Number(res.body.subject.requiredThreshold)).toBe(75.0);
      expect(Number(res.body.subject.personalTarget)).toBe(80.0);
      expect(res.body.subject.isArchived).toBe(false);
    });

    it('rejects duplicate active subject with identical name in same semester (case-insensitive)', async () => {
      const res = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester1Id,
          name: 'data structures and algorithms', // Case-insensitive duplicate
          code: 'CS201-ALT',
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('already exists');
    });

    it('rejects duplicate active subject with identical code in same semester (case-insensitive)', async () => {
      const res = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester1Id,
          name: 'Advanced DSA',
          code: 'cs201', // Duplicate code
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('already exists');
    });

    it('rejects subject creation if personalTarget < requiredThreshold', async () => {
      const res = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester1Id,
          name: 'Computer Networks',
          code: 'CS301',
          requiredThreshold: 85.0,
          personalTarget: 70.0,
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('rejects subject creation for another user semester', async () => {
      const res = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester2Id, // Belongs to User 2
          name: 'Malicious Subject',
        });

      expect(res.status).toBe(404);
    });
  });

  describe('Subject Update (PUT /api/subjects/:id)', () => {
    let createdSubjectId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester1Id,
          name: 'Database Systems',
          code: 'CS204',
          type: 'Theory',
          requiredThreshold: 75.0,
          personalTarget: 75.0,
        });
      createdSubjectId = res.body.subject.id;
    });

    it('updates subject properties successfully', async () => {
      const res = await request(app)
        .put(`/api/subjects/${createdSubjectId}`)
        .set('Cookie', cookie1)
        .send({
          name: 'Advanced Database Systems',
          code: 'CS204-ADV',
          type: 'Lab',
          requiredThreshold: 80.0,
          personalTarget: 85.0,
          unitWeight: 2,
          instructor: 'Dr. Codd',
          room: 'Lab 3',
        });

      expect(res.status).toBe(200);
      expect(res.body.subject.name).toBe('Advanced Database Systems');
      expect(res.body.subject.code).toBe('CS204-ADV');
      expect(res.body.subject.type).toBe('Lab');
      expect(Number(res.body.subject.requiredThreshold)).toBe(80.0);
      expect(Number(res.body.subject.personalTarget)).toBe(85.0);
      expect(res.body.subject.unitWeight).toBe(2);
    });

    it('rejects update when personalTarget is lower than effective requiredThreshold', async () => {
      const res = await request(app)
        .put(`/api/subjects/${createdSubjectId}`)
        .set('Cookie', cookie1)
        .send({
          personalTarget: 60.0, // Required is currently 80.0
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Personal target cannot be lower');
    });

    it('rejects update if name conflicts with another active subject', async () => {
      const res = await request(app)
        .put(`/api/subjects/${createdSubjectId}`)
        .set('Cookie', cookie1)
        .send({
          name: 'Data Structures and Algorithms', // Already exists from earlier test
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('already exists');
    });

    it('tenant isolation: User 2 cannot update User 1 subject', async () => {
      const res = await request(app)
        .put(`/api/subjects/${createdSubjectId}`)
        .set('Cookie', cookie2)
        .send({
          name: 'Hacked Subject',
        });

      expect(res.status).toBe(404);
    });
  });

  describe('Non-Destructive Subject Archival & History Preservation', () => {
    let archivalSubjectId: string;
    let sessionId: string;

    beforeAll(async () => {
      // Create subject
      const subRes = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester1Id,
          name: 'Operating Systems',
          code: 'CS302',
          requiredThreshold: 75.0,
        });
      archivalSubjectId = subRes.body.subject.id;

      // Log a session for this subject
      const sessRes = await request(app)
        .post('/api/sessions')
        .set('Cookie', cookie1)
        .send({
          subjectId: archivalSubjectId,
          sessionDate: '2026-11-01',
          periodNumber: 1,
          outcome: 'attended',
        });
      sessionId = sessRes.body.session.id;
    });

    it('soft-deletes via DELETE /api/subjects/:id without deleting historical sessions', async () => {
      const deleteRes = await request(app)
        .delete(`/api/subjects/${archivalSubjectId}`)
        .set('Cookie', cookie1);

      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body.success).toBe(true);
      expect(deleteRes.body.subject.isArchived).toBe(true);

      // Verify the subject row still exists in DB with isArchived = true
      const [dbSub] = await db
        .select()
        .from(subjects)
        .where(eq(subjects.id, archivalSubjectId));
      expect(dbSub).toBeDefined();
      expect(dbSub.isArchived).toBe(true);

      // Verify historical class session is NOT deleted
      const [dbSess] = await db
        .select()
        .from(classSessions)
        .where(eq(classSessions.id, sessionId));
      expect(dbSess).toBeDefined();
      expect(dbSess.subjectId).toBe(archivalSubjectId);

      // Verify GET /api/sessions preserves human-readable subject name
      const sessListRes = await request(app)
        .get('/api/sessions')
        .set('Cookie', cookie1);
      const foundSess = sessListRes.body.sessions.find((s: any) => s.id === sessionId);
      expect(foundSess).toBeDefined();
      expect(foundSess.subjectName).toBe('Operating Systems');
      expect(foundSess.subjectCode).toBe('CS302');
    });

    it('GET /api/subjects excludes archived subjects by default', async () => {
      const res = await request(app)
        .get(`/api/subjects?semesterId=${semester1Id}`)
        .set('Cookie', cookie1);

      expect(res.status).toBe(200);
      const ids = res.body.subjects.map((s: any) => s.id);
      expect(ids).not.toContain(archivalSubjectId);
    });

    it('GET /api/subjects?includeArchived=true includes archived subjects', async () => {
      const res = await request(app)
        .get(`/api/subjects?semesterId=${semester1Id}&includeArchived=true`)
        .set('Cookie', cookie1);

      expect(res.status).toBe(200);
      const ids = res.body.subjects.map((s: any) => s.id);
      expect(ids).toContain(archivalSubjectId);
    });

    it('allows creating a new subject with the same name as an archived subject', async () => {
      const res = await request(app)
        .post('/api/subjects')
        .set('Cookie', cookie1)
        .send({
          semesterId: semester1Id,
          name: 'Operating Systems', // Same name as archived subject
          code: 'CS302-NEW',
        });

      expect(res.status).toBe(201);
      expect(res.body.subject.name).toBe('Operating Systems');
    });

    it('PATCH /api/subjects/:id/unarchive rejects if an active subject now conflicts', async () => {
      // Trying to unarchive original subject will now conflict with the newly created active subject
      const res = await request(app)
        .patch(`/api/subjects/${archivalSubjectId}/unarchive`)
        .set('Cookie', cookie1);

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('Cannot unarchive');
    });

    it('tenant isolation: User 2 cannot archive or unarchive User 1 subject', async () => {
      const res = await request(app)
        .delete(`/api/subjects/${archivalSubjectId}`)
        .set('Cookie', cookie2);
      expect(res.status).toBe(404);

      const res2 = await request(app)
        .patch(`/api/subjects/${archivalSubjectId}/archive`)
        .set('Cookie', cookie2);
      expect(res2.status).toBe(404);
    });
  });

  it('sets one requirement across active subjects only for the semester owner', async () => {
    const create = async (name: string) => (await request(app).post('/api/subjects').set('Cookie', cookie1)
      .send({semesterId: semester1Id, name, type: 'Theory', requiredThreshold: 75})).body.subject.id;
    const first = await create('Batch first');
    const second = await create('Batch second');
    const archived = await create('Batch archived');
    await request(app).patch('/api/subjects/' + archived + '/archive').set('Cookie', cookie1).expect(200);
    const apply = (cookie: string, requiredThreshold: number) => request(app).patch('/api/subjects/requirement')
      .set('Cookie', cookie).send({semesterId: semester1Id, requiredThreshold});
    await apply(cookie2, 85).expect(404);
    await apply(cookie1, 101).expect(400);
    await apply(cookie1, 85).expect(200);
    for (const id of [first, second, archived]) {
      const [row] = await db.select().from(subjects).where(eq(subjects.id, id));
      expect(Number(row.requiredThreshold)).toBe(id === archived ? 75 : 85);
    }
  });
});

