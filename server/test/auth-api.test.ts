import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'node:crypto';
import express from 'express';
import { authRouter } from '../routes/auth.js';
import { env } from '../config/env.js';
import request from 'supertest';
import { app } from '../app.js';
import { pool } from '../db/client.js';
import { runMigrations } from '../db/migrate.js';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Authentication API Lifecycle & Security', () => {
  const uniqueSuffix = Date.now();
  const testUser = {
    displayName: 'Test Student',
    email: `student_${uniqueSuffix}@university.edu`,
    password: 'SecurePassword2026!',
  };

  let sessionCookie: string;

  beforeAll(async () => {
    // Ensure migrations are executed on the active test database
    await runMigrations();
  });

  afterAll(async () => {
    // Graceful teardown of connection pool
    await pool.end();
  });

  describe('authentication rate limits', () => {
    const proxy = express().set('trust proxy', 1).use(express.json()).use(authRouter);
    const post = (path: string, ip: string) => request(proxy).post(path).set('X-Forwarded-For', ip);

    it('counts only failed logins per IP and normalized email', async () => {
      const ip = '192.0.2.1';
      const email = `limits_${uniqueSuffix}@example.test`;
      await post('/register', ip).send({ ...testUser, email }).expect(201);
      for (let i = 0; i < 9; i++) {
        await post('/login', ip).send({ email, password: 'wrong' }).expect(401);
      }
      await post('/login', ip).send({ email, password: testUser.password }).expect(200);
      await post('/login', ip).send({ email, password: 'wrong' }).expect(401);
      await post('/login', ip).send({ email: ` ${email.toUpperCase()} `, password: 'wrong' }).expect(429);
      await post('/login', ip).send({ email: 'other@example.test', password: 'wrong' }).expect(401);
      await post('/login', '192.0.2.2').send({ email, password: 'wrong' }).expect(401);
    });

    it('caps failures across emails without charging the IP for blocked retries', async () => {
      const ip = '192.0.2.3';
      const attempt = (id: number) => post('/login', ip).send({ email: `user${id}@example.test` });
      for (let i = 0; i < 10; i++) await attempt(0).expect(400);
      await attempt(0).expect(429);
      for (let i = 1; i <= 190; i++) await attempt(i).expect(400);
      await attempt(191).expect(429);
    });

    it('allows 100 requests each for registration and Google independently of login', async () => {
      const ip = '192.0.2.4';
      for (const path of ['/register', '/google']) {
        for (let i = 0; i < 100; i++) await post(path, ip).send({}).expect(400);
        await post(path, ip).send({}).expect(429);
      }
      await post('/login', ip).send({}).expect(400);
    });
  });

  it('replaces an unverified password and revokes prior sessions only on the first verified Google sign-in', async () => {
    const email = `google_${uniqueSuffix}@example.test`;
    const registered = await request(app).post('/api/auth/register').send({ ...testUser, email }).expect(201);
    const login = await request(app).post('/api/auth/login').send({ email, password: testUser.password }).expect(200);
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const iat = Math.floor(Date.now() / 1000);
    const content = encode({ alg: 'RS256', kid: 'test' }) + '.' + encode({
      email, email_verified: true, sub: 'test', aud: 'test-client', iss: 'accounts.google.com', iat, exp: iat + 600,
    });
    const credential = content + '.' + crypto.sign('RSA-SHA256', Buffer.from(content), privateKey).toString('base64url');
    const originalClient = env.GOOGLE_CLIENT_ID;
    env.GOOGLE_CLIENT_ID = 'test-client';
    const keys = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
      keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test' }],
    }));
    try {
      const google = await request(app).post('/api/auth/google').send({ credential }).expect(200);
      expect(google.body.user.id).toBe(registered.body.user.id);
      expect(google.body.user).not.toHaveProperty('passwordHash');
      const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [google.body.user.id]);
      expect(rows[0].password_hash).toMatch(/^google:[a-f0-9]{64}$/);
      for (const old of [registered, login]) {
        await request(app).get('/api/auth/me').set('Cookie', old.headers['set-cookie'][0]).expect(401);
      }
      await request(app).post('/api/auth/google').send({ credential }).expect(200);
      await request(app).get('/api/auth/me').set('Cookie', google.headers['set-cookie'][0]).expect(200);
    } finally {
      keys.mockRestore();
      env.GOOGLE_CLIENT_ID = originalClient;
    }
  });

  it('rejects registration with invalid email or short password', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        displayName: 'A',
        email: 'not-an-email',
        password: 'short',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    expect(res.body.details).toBeDefined();
  });

  it('successfully registers a new student account and sets session cookie', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    expect(res.status).toBe(201);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
    expect(res.body.user.displayName).toBe(testUser.displayName);
    expect(res.body.user.passwordHash).toBeUndefined(); // Never expose password hash

    // Check Set-Cookie header
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const authCookie = (Array.isArray(cookies) ? cookies : [cookies]).find((c: string) =>
      c.includes(SESSION_COOKIE_NAME)
    );
    expect(authCookie).toBeDefined();
    expect(authCookie).toContain('HttpOnly');
    expect(authCookie).toContain('SameSite=Lax');
    expect(authCookie).toContain('Path=/');

    sessionCookie = authCookie!.split(';')[0];
  });

  it('rejects duplicate email registration with 409 Conflict', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('already exists');
  });

  it('retrieves authenticated profile with valid session cookie', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', sessionCookie);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
    expect(res.body.user.displayName).toBe(testUser.displayName);
  });

  it('rejects profile retrieval when unauthenticated (no cookie)', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Authentication required');
  });

  it('rejects login with incorrect password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: 'IncorrectPassword999!',
      });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password');
  });

  it('rejects login with non-existent email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'does_not_exist_9999@university.edu',
        password: 'SomePassword123!',
      });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password');
  });

  it('logs in successfully with valid credentials and rotates session', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());

    const cookies = res.headers['set-cookie'];
    const authCookie = (Array.isArray(cookies) ? cookies : [cookies]).find((c: string) =>
      c.includes(SESSION_COOKIE_NAME)
    );
    expect(authCookie).toBeDefined();

    sessionCookie = authCookie!.split(';')[0];
  });

  it('logs out and invalidates the active session', async () => {
    // 1. Call logout
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', sessionCookie);

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.message).toBe('Logged out successfully');

    // 2. Attempt to use the same session cookie again -> must fail with 401
    const verifyRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', sessionCookie);

    expect(verifyRes.status).toBe(401);
  });
});
