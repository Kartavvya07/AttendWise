import { hash, verify } from '@node-rs/argon2';
import crypto from 'node:crypto';
import type { CookieOptions } from 'express';
import { env } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'attendwise_session';
export const SESSION_DURATION_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

/**
 * Argon2id password hashing with secure parameters
 */
export async function hashPassword(password: string): Promise<string> {
  return hash(password, {
    memoryCost: 19456, // 19 MB
    timeCost: 2,
    outputLen: 32,
    parallelism: 1,
  });
}

/**
 * Verifies a plaintext password against an Argon2 hash
 */
export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Generates an opaque cryptographically secure 256-bit session token
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Computes the SHA-256 hash of a session token for secure database storage.
 * Only the hash is stored in the database, while the original token is stored
 * exclusively in the client's HTTP-only cookie.
 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Safe cookie options for session management
 */
export function getSessionCookieOptions(expiresAt?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt || new Date(Date.now() + SESSION_DURATION_MS),
  };
}

export function getClearCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };
}
