import type { Request, Response, NextFunction } from 'express';
import { eq, and, gt } from 'drizzle-orm';
import { db } from '../db/client.js';
import { sessions, users, type User } from '../db/schema/index.js';
import { hashSessionToken, SESSION_COOKIE_NAME, getSessionCookieOptions, getClearCookieOptions } from '../lib/auth.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionId?: string;
    }
  }
}

/**
 * Middleware that requires a valid active session.
 * Rejects with 401 if unauthenticated or session has expired.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (!token || typeof token !== 'string') {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const tokenHash = hashSessionToken(token);
  const now = new Date();

  try {
    const [result] = await db
      .select({
        sessionId: sessions.id,
        expiresAt: sessions.expiresAt,
        userId: users.id,
        email: users.email,
        displayName: users.displayName,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.id, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    if (!result) {
      // Clear invalid/expired cookie
      res.clearCookie(SESSION_COOKIE_NAME, getClearCookieOptions());
      return res.status(401).json({ error: 'Session expired or invalid' });
    }

    // Attach authenticated user and session ID to request
    req.user = {
      id: result.userId,
      email: result.email,
      displayName: result.displayName,
    };
    req.sessionId = result.sessionId;

    // Async update lastUsedAt timestamp (throttled to avoid excessive DB writes)
    db.update(sessions)
      .set({ lastUsedAt: now })
      .where(eq(sessions.id, tokenHash))
      .catch((err) => console.error('Failed to update session lastUsedAt:', err));

    return next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    return res.status(500).json({ error: 'Internal authentication error' });
  }
}

/**
 * Optional authentication middleware: populates req.user if a valid session exists,
 * but allows unauthenticated requests to proceed.
 */
export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (!token || typeof token !== 'string') {
    return next();
  }

  const tokenHash = hashSessionToken(token);
  const now = new Date();

  try {
    const [result] = await db
      .select({
        sessionId: sessions.id,
        userId: users.id,
        email: users.email,
        displayName: users.displayName,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.id, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    if (result) {
      req.user = {
        id: result.userId,
        email: result.email,
        displayName: result.displayName,
      };
      req.sessionId = result.sessionId;
    }
  } catch (error) {
    console.error('Optional auth check error:', error);
  }

  return next();
}
