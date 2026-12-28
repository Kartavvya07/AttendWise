import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { and, eq, notLike } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from '../db/client.js';
import { users, sessions, semesters } from '../db/schema/index.js';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
  getSessionCookieOptions,
  getClearCookieOptions,
} from '../lib/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';

export const authRouter = Router();

const authLimits = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
};

const registerLimiter = rateLimit({ ...authLimits, limit: 100 });
const googleLimiter = rateLimit({ ...authLimits, limit: 100 });

const loginLimits = {
  ...authLimits,
  skipSuccessfulRequests: true,
  // A throttled email must not keep consuming the shared IP's allowance.
  requestWasSuccessful: (_req: Request, res: Response) => ![400, 401].includes(res.statusCode),
};
const loginIpLimiter = rateLimit({ ...loginLimits, limit: 200 });
const loginEmailLimiter = rateLimit({
  ...loginLimits,
  limit: 10,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const emailKey = crypto.createHash('sha256').update(email).digest('hex');
    return `${ipKeyGenerator(req.ip ?? 'unknown')}|${emailKey}`;
  },
});

const registerSchema = z.object({
  displayName: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Invalid email address').toLowerCase().max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

// A dummy hash to execute on user-not-found to eliminate timing side-channels
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzdHJpbmc$5V2Vn3pT2vQ+c9FjRk7QhG6vF8q1b0Z5k4M9p3N2L1w';

const googleCredentialSchema = z.object({ credential: z.string().min(1).max(10000) });
let googleKeys: { keys: Array<{ kid: string; n: string; e: string; alg?: string; use?: string }> ; expiresAt: number } | null = null;

async function verifyGoogleCredential(token: string) {
  if (!env.GOOGLE_CLIENT_ID) throw new Error('Google sign-in is not configured');
  const [headerPart, payloadPart, signaturePart] = token.split('.');
  if (!headerPart || !payloadPart || !signaturePart) throw new Error('Invalid Google credential');
  const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString());
  const claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString());
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Invalid Google credential');
  if (!googleKeys || googleKeys.expiresAt < Date.now()) {
    const response = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!response.ok) throw new Error('Could not verify Google credential');
    const body = await response.json() as { keys: Array<{ kid: string; n: string; e: string; alg?: string; use?: string }> };
    const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 3600);
    googleKeys = { keys: body.keys, expiresAt: Date.now() + maxAge * 1000 };
  }
  const jwk = googleKeys.keys.find((key) => key.kid === header.kid && (!key.alg || key.alg === 'RS256'));
  if (!jwk) throw new Error('Invalid Google credential');
  const publicKey = crypto.createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' });
  const signedContent = `${headerPart}.${payloadPart}`;
  const signatureValid = crypto.verify('RSA-SHA256', Buffer.from(signedContent), publicKey, Buffer.from(signaturePart, 'base64url'));
  const issuerValid = claims.iss === 'accounts.google.com' || claims.iss === 'https://accounts.google.com';
  if (!signatureValid || !issuerValid || claims.aud !== env.GOOGLE_CLIENT_ID || !Number.isFinite(claims.exp) || !Number.isFinite(claims.iat) || claims.exp * 1000 <= Date.now() || claims.iat * 1000 > Date.now() + 30000 || Date.now() - claims.iat * 1000 > 3600000 || claims.email_verified !== true || !claims.email || !claims.sub) {
    throw new Error('Google could not verify this account');
  }
  return { email: String(claims.email).toLowerCase(), displayName: String(claims.name || claims.given_name || claims.email).slice(0, 100) };
}

authRouter.post('/google', googleLimiter, async (req: Request, res: Response) => {
  const parsed = googleCredentialSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Google credential is required' });
  if (!env.GOOGLE_CLIENT_ID) return res.status(503).json({ error: 'Google sign-in is not configured on this server' });
  try {
    const identity = await verifyGoogleCredential(parsed.data.credential);
    let [user] = await db.select({ id: users.id, email: users.email, displayName: users.displayName })
      .from(users).where(eq(users.email, identity.email)).limit(1);
    if (!user) {
      const [created] = await db.insert(users).values({
        displayName: identity.displayName,
        email: identity.email,
        onboardingPending: true,
        passwordHash: `google:${crypto.randomBytes(32).toString('hex')}`,
      }).returning({ id: users.id, email: users.email, displayName: users.displayName });
      user = created;
      const now = new Date();
      await db.insert(semesters).values({
        userId: user.id, name: 'Current Semester', academicYear: `${now.getFullYear()}-${now.getFullYear() + 1}`,
        startDate: now.toISOString().slice(0, 10),
        endDate: new Date(now.getTime() + 120 * 86400000).toISOString().slice(0, 10), status: 'active',
      });
    }
    const rawToken = generateSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
    await db.transaction(async tx => {
      // Only the first verified Google sign-in replaces an unverified password.
      const [converted] = await tx.update(users)
        .set({ passwordHash: `google:${crypto.randomBytes(32).toString('hex')}` })
        .where(and(eq(users.id, user.id), notLike(users.passwordHash, 'google:%')))
        .returning({ id: users.id });
      if (converted) await tx.delete(sessions).where(eq(sessions.userId, user.id));
      await tx.insert(sessions).values({ id: hashSessionToken(rawToken), userId: user.id, expiresAt });
    });
    res.cookie(SESSION_COOKIE_NAME, rawToken, getSessionCookieOptions(expiresAt));
    return res.status(200).json({ user });
  } catch (error) {
    console.error('Google sign-in error:', error);
    return res.status(401).json({ error: error instanceof Error ? error.message : 'Google sign-in failed' });
  }
});

/**
 * POST /api/auth/register
 */
authRouter.post('/register', registerLimiter, async (req: Request, res: Response) => {
  const parseResult = registerSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const { displayName, email, password } = parseResult.data;

  try {
    // Check if email already registered
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    // Hash password with Argon2id
    const passwordHash = await hashPassword(password);

    // Insert user and initialize an initial default semester atomically
    const [newUser] = await db
      .insert(users)
      .values({
        displayName,
        email,
        passwordHash,
        onboardingPending: true,
      })
      .returning({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
      });

    // Create an initial active semester for the student
    const now = new Date();
    const currentYear = now.getFullYear();
    const fourMonthsLater = new Date(now.getTime() + 120 * 24 * 60 * 60 * 1000);

    await db.insert(semesters).values({
      userId: newUser.id,
      name: 'Current Semester',
      academicYear: `${currentYear}-${currentYear + 1}`,
      startDate: now.toISOString().split('T')[0],
      endDate: fourMonthsLater.toISOString().split('T')[0],
      status: 'active',
    });

    // Create session token and store hash
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await db.insert(sessions).values({
      id: tokenHash,
      userId: newUser.id,
      expiresAt,
    });

    // Set secure HTTP-only cookie
    res.cookie(SESSION_COOKIE_NAME, rawToken, getSessionCookieOptions(expiresAt));

    return res.status(201).json({
      user: {
        id: newUser.id,
        email: newUser.email,
        displayName: newUser.displayName,
      },
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Failed to create account. Please try again.' });
  }
});

/**
 * POST /api/auth/login
 */
authRouter.post('/login', loginIpLimiter, loginEmailLimiter, async (req: Request, res: Response) => {
  const parseResult = loginSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const { email, password } = parseResult.data;

  try {
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user) {
      // Execute dummy verify to neutralize timing analysis
      await verifyPassword(password, DUMMY_HASH);
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isValidPassword = await verifyPassword(password, user.passwordHash);

    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Session rotation: generate fresh session token
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await db.insert(sessions).values({
      id: tokenHash,
      userId: user.id,
      expiresAt,
    });

    res.cookie(SESSION_COOKIE_NAME, rawToken, getSessionCookieOptions(expiresAt));

    return res.status(200).json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Failed to log in. Please try again.' });
  }
});

/**
 * GET /api/auth/me
 */
authRouter.get('/me', requireAuth, (req: Request, res: Response) => {
  return res.status(200).json({ user: req.user });
});

/**
 * POST /api/auth/logout
 */
authRouter.post('/logout', async (req: Request, res: Response) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (token && typeof token === 'string') {
    const tokenHash = hashSessionToken(token);
    try {
      await db.delete(sessions).where(eq(sessions.id, tokenHash));
    } catch (err) {
      console.error('Failed to remove session during logout:', err);
    }
  }

  res.clearCookie(SESSION_COOKIE_NAME, getClearCookieOptions());
  return res.status(200).json({ message: 'Logged out successfully' });
});
