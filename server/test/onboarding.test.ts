import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { env } from '../config/env.js';
import { db, pool } from '../db/client.js';
import { runMigrations } from '../db/migrate.js';
import { users } from '../db/schema/index.js';

const accountIds: string[] = [];

beforeAll(runMigrations);
afterAll(async () => {
  for (const id of accountIds) await db.delete(users).where(eq(users.id, id));
  await pool.end();
});

async function newAccount() {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/register').send({
    displayName: 'Onboarding Student',
    email: randomUUID() + '@example.edu',
    password: 'SecurePassword2026!',
  });
  expect(response.status).toBe(201);
  accountIds.push(response.body.user.id);
  return agent;
}

it('creates initial dashboard stats and rejects a concurrent duplicate setup', async () => {
  const agent = await newAccount();
  const initial = await agent.get('/api/onboarding');
  expect(initial.body.pending).toBe(true);
  const payload = {
    semester: { name: 'Semester 3', academicYear: '2026-2027', startDate: '2026-08-01', endDate: '2026-12-20' },
    asOf: '2026-10-01',
    source: 'file',
    subjects: [{ name: 'Physics', attended: 7, total: 10 }, { name: 'History', percentage: 0 }],
  };
  const invalid = await agent.post('/api/onboarding').send({ ...payload, subjects: [{ name: 'Invalid', attended: 11, total: 10 }] });
  expect(invalid.status).toBe(400);
  const responses = await Promise.all([
    agent.post('/api/onboarding').send(payload),
    agent.post('/api/onboarding').send(payload),
  ]);
  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  expect(responses.find((response) => response.status === 201)?.body.semesterId).toBe(initial.body.semester.id);

  const overview = await agent.get('/api/attendance/overview');
  expect(overview.body.activeSemester.name).toBe('Semester 3');
  expect(overview.body.overview).toHaveLength(2);
  expect(overview.body.overview).toEqual(expect.arrayContaining([
    expect.objectContaining({ subject: expect.objectContaining({ name: 'Physics' }), summary: expect.objectContaining({ currentPercentage: 70 }) }),
    expect.objectContaining({ subject: expect.objectContaining({ name: 'History' }), summary: expect.objectContaining({ reportedPercentage: 0 }) }),
  ]));
  expect((await agent.get('/api/onboarding')).body).toEqual({ pending: false });
});

it('skips persistently and keeps setup endpoints account-scoped', async () => {
  expect((await request(app).post('/api/onboarding/skip')).status).toBe(401);
  const agent = await newAccount();
  expect((await agent.post('/api/onboarding/skip')).status).toBe(200);
  expect((await agent.get('/api/onboarding')).body).toEqual({ pending: false });
});

it('returns a screenshot draft without creating any subjects', async () => {
  const agent = await newAccount();
  const previousKey = env.GEMINI_API_KEY;
  env.GEMINI_API_KEY = 'test-key';
  const draft = { subjects: [{ name: 'Biology', percentage: 85 }] };
  const mockFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(draft) }] } }],
  }));
  try {
    const response = await agent.post('/api/onboarding/extract').send({ files: [{ mimeType: 'image/png', data: 'dGVzdA==' }] });
    expect(response.body).toEqual(draft);
    expect(response.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledOnce();
  } finally {
    mockFetch.mockRestore();
    env.GEMINI_API_KEY = previousKey;
  }
  expect((await agent.get('/api/onboarding')).body.pending).toBe(true);
  expect((await agent.get('/api/attendance/overview')).body.overview).toEqual([]);
});
