import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool } from '../db/client.js';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Multi-Tenant Data Isolation & Authorization', () => {
  const ts = Date.now();
  const userA = {
    displayName: 'Student Alpha',
    email: `alpha_${ts}@test.edu`,
    password: 'PasswordAlpha123!',
  };
  const userB = {
    displayName: 'Student Beta',
    email: `beta_${ts}@test.edu`,
    password: 'PasswordBeta123!',
  };

  let cookieA: string;
  let cookieB: string;
  let semesterAId: string;

  beforeAll(async () => {
    // Register User A
    const resA = await request(app).post('/api/auth/register').send(userA);
    const cookiesA = resA.headers['set-cookie'];
    const cookieArrayA = Array.isArray(cookiesA) ? cookiesA : [cookiesA || ''];
    const rawCookieA = cookieArrayA.find((c: string) => c.includes(SESSION_COOKIE_NAME));
    cookieA = rawCookieA!.split(';')[0];

    // Register User B
    const resB = await request(app).post('/api/auth/register').send(userB);
    const cookiesB = resB.headers['set-cookie'];
    const cookieArrayB = Array.isArray(cookiesB) ? cookiesB : [cookiesB || ''];
    const rawCookieB = cookieArrayB.find((c: string) => c.includes(SESSION_COOKIE_NAME));
    cookieB = rawCookieB!.split(';')[0];

    // Create a custom semester for User A
    const semRes = await request(app)
      .post('/api/semesters')
      .set('Cookie', cookieA)
      .send({
        institutionName: 'Institute of Technology',
        academicYear: '2026-2027',
        name: 'Alpha Engineering Semester 5',
        startDate: '2026-08-01',
        endDate: '2026-12-15',
        status: 'active',
      });

    expect(semRes.status).toBe(201);
    semesterAId = semRes.body.semester.id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('allows User A to access their own semester', async () => {
    const res = await request(app)
      .get(`/api/semesters/${semesterAId}`)
      .set('Cookie', cookieA);

    expect(res.status).toBe(200);
    expect(res.body.semester.id).toBe(semesterAId);
    expect(res.body.semester.name).toBe('Alpha Engineering Semester 5');
  });

  it('strictly prevents User B from accessing User A semester (returns 404)', async () => {
    const res = await request(app)
      .get(`/api/semesters/${semesterAId}`)
      .set('Cookie', cookieB);

    // Returns 404 Not Found to prevent leaking the existence of other users' records
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Semester not found');
  });

  it('ensures User B semester list does not include User A records', async () => {
    const resB = await request(app)
      .get('/api/semesters')
      .set('Cookie', cookieB);

    expect(resB.status).toBe(200);
    const semesterIds = resB.body.semesters.map((s: any) => s.id);
    expect(semesterIds).not.toContain(semesterAId);
  });

  it('rejects unauthenticated requests to semesters API', async () => {
    const res = await request(app).get('/api/semesters');
    expect(res.status).toBe(401);
  });
});
