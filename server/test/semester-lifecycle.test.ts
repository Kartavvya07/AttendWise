import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { semesters, subjects } from '../db/schema/index.js';
import { eq, and } from 'drizzle-orm';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Semester Lifecycle, Switching & Subject Association Regression Suite', () => {
  const ts = Date.now();
  const student1 = {
    displayName: 'Semester Tester 1',
    email: `sem_tester1_${ts}@test.edu`,
    password: 'Password123!',
  };
  const student2 = {
    displayName: 'Semester Tester 2',
    email: `sem_tester2_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookie1: string;
  let cookie2: string;
  let initialSemesterId: string;
  let secondSemesterId: string;
  let subjectInSem1Id: string;
  let subjectInSem2Id: string;

  beforeAll(async () => {
    // 1. Register Student 1
    const res1 = await request(app).post('/api/auth/register').send(student1);
    const cookies1 = res1.headers['set-cookie'];
    const cookieArray1 = Array.isArray(cookies1) ? cookies1 : [cookies1 || ''];
    cookie1 = cookieArray1.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // 2. Register Student 2
    const res2 = await request(app).post('/api/auth/register').send(student2);
    const cookies2 = res2.headers['set-cookie'];
    const cookieArray2 = Array.isArray(cookies2) ? cookies2 : [cookies2 || ''];
    cookie2 = cookieArray2.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // Retrieve initial semester for Student 1
    const semRes = await request(app).get('/api/semesters').set('Cookie', cookie1);
    expect(semRes.status).toBe(200);
    expect(semRes.body.semesters.length).toBeGreaterThanOrEqual(1);
    initialSemesterId = semRes.body.semesters[0].id;

    // Create a subject in initial semester
    const subj1 = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie1)
      .send({
        semesterId: initialSemesterId,
        name: 'Calculus I',
        code: 'MATH101',
        type: 'Theory',
        requiredThreshold: 75,
      });
    expect(subj1.status).toBe(201);
    subjectInSem1Id = subj1.body.subject.id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('Requirement 2 & 5: Creating a new active semester archives previous active semesters', async () => {
    // Create Semester 2
    const createRes = await request(app)
      .post('/api/semesters')
      .set('Cookie', cookie1)
      .send({
        institutionName: 'State Engineering College',
        academicYear: '2026-2027',
        name: 'Semester 4',
        startDate: '2026-08-01',
        endDate: '2026-12-15',
        status: 'active',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.semester.name).toBe('Semester 4');
    expect(createRes.body.semester.status).toBe('active');
    secondSemesterId = createRes.body.semester.id;

    // Check that previous semester was archived
    const prevSem = await db
      .select()
      .from(semesters)
      .where(eq(semesters.id, initialSemesterId));
    expect(prevSem[0].status).toBe('archived');

    // List semesters: both semesters exist, newest first
    const listRes = await request(app).get('/api/semesters').set('Cookie', cookie1);
    expect(listRes.status).toBe(200);
    expect(listRes.body.semesters.length).toBe(2);
    expect(listRes.body.semesters[0].id).toBe(secondSemesterId);
    expect(listRes.body.semesters[1].id).toBe(initialSemesterId);
  });

  it('Requirement 6: Default overview reflects the new active semester with 0 subjects initially', async () => {
    // Default overview (no query param) should return the new active semester
    const overviewRes = await request(app)
      .get('/api/attendance/overview')
      .set('Cookie', cookie1);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.activeSemester.id).toBe(secondSemesterId);
    expect(overviewRes.body.activeSemester.name).toBe('Semester 4');
    // New semester has 0 subjects initially
    expect(overviewRes.body.overview.length).toBe(0);
  });

  it('Requirement 6: Adding a subject attaches to the intended semester and filters accurately', async () => {
    // Add subject to Semester 2
    const subj2 = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie1)
      .send({
        semesterId: secondSemesterId,
        name: 'Database Management Systems',
        code: 'CS204',
        type: 'Theory',
        requiredThreshold: 80,
      });
    expect(subj2.status).toBe(201);
    subjectInSem2Id = subj2.body.subject.id;

    // Overview for Semester 2 has only DBMS
    const sem2Overview = await request(app)
      .get(`/api/attendance/overview?semesterId=${secondSemesterId}`)
      .set('Cookie', cookie1);
    expect(sem2Overview.status).toBe(200);
    expect(sem2Overview.body.activeSemester.id).toBe(secondSemesterId);
    expect(sem2Overview.body.overview.length).toBe(1);
    expect(sem2Overview.body.overview[0].subject.name).toBe('Database Management Systems');

    // Overview for Semester 1 has only Calculus I
    const sem1Overview = await request(app)
      .get(`/api/attendance/overview?semesterId=${initialSemesterId}`)
      .set('Cookie', cookie1);
    expect(sem1Overview.status).toBe(200);
    expect(sem1Overview.body.activeSemester.id).toBe(initialSemesterId);
    expect(sem1Overview.body.overview.length).toBe(1);
    expect(sem1Overview.body.overview[0].subject.name).toBe('Calculus I');
  });

  it('Requirement 4 & 5: Allows reactivating an archived semester via PATCH', async () => {
    // Reactivate initial semester
    const patchRes = await request(app)
      .patch(`/api/semesters/${initialSemesterId}`)
      .set('Cookie', cookie1)
      .send({ status: 'active' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.semester.status).toBe('active');

    // Semester 2 should now be archived
    const sem2 = await db.select().from(semesters).where(eq(semesters.id, secondSemesterId));
    expect(sem2[0].status).toBe('archived');

    // Default overview now defaults back to Semester 1
    const overviewRes = await request(app)
      .get('/api/attendance/overview')
      .set('Cookie', cookie1);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.activeSemester.id).toBe(initialSemesterId);
  });

  it('Requirement 7: Tenant isolation prevents Student 2 from querying or modifying Student 1 semesters', async () => {
    // Student 2 cannot query overview for Student 1's semester
    const sem1OverviewOther = await request(app)
      .get(`/api/attendance/overview?semesterId=${initialSemesterId}`)
      .set('Cookie', cookie2);
    // Returns Student 2's own active semester (or empty), NOT Student 1's semester
    expect(sem1OverviewOther.body.activeSemester?.id).not.toBe(initialSemesterId);

    // Student 2 cannot patch Student 1's semester
    const patchForbidden = await request(app)
      .patch(`/api/semesters/${initialSemesterId}`)
      .set('Cookie', cookie2)
      .send({ name: 'Hacked Semester' });
    expect(patchForbidden.status).toBe(404);
  });
});
