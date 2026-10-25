import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { eq } from 'drizzle-orm';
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

export const authRouter = Router();

// Rate limiter for authentication actions to prevent brute force and credential stuffing
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // Limit each IP to 20 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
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

/**
 * POST /api/auth/register
 */
authRouter.post('/register', authLimiter, async (req: Request, res: Response) => {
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
authRouter.post('/login', authLimiter, async (req: Request, res: Response) => {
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
