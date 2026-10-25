import { describe, it, expect } from 'vitest';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from '../lib/auth.js';

describe('Cryptographic & Password Security', () => {
  it('hashes passwords using Argon2id with unique salts', async () => {
    const password = 'SuperSecretAcademicPassword2026!';
    const hash1 = await hashPassword(password);
    const hash2 = await hashPassword(password);

    // Hash starts with $argon2id
    expect(hash1.startsWith('$argon2id')).toBe(true);
    expect(hash2.startsWith('$argon2id')).toBe(true);

    // Hashes must differ because of unique random salts
    expect(hash1).not.toBe(hash2);
    expect(hash1).not.toBe(password);
  });

  it('verifies correct passwords and rejects incorrect passwords', async () => {
    const password = 'CorrectHorseBatteryStaple123!';
    const hash = await hashPassword(password);

    const isMatch = await verifyPassword(password, hash);
    expect(isMatch).toBe(true);

    const wrongMatch = await verifyPassword('WrongPassword!', hash);
    expect(wrongMatch).toBe(false);
  });

  it('rejects malformed password hashes without throwing', async () => {
    const isMatch = await verifyPassword('anyPassword', 'invalid-hash-string');
    expect(isMatch).toBe(false);
  });

  it('generates high-entropy session tokens and deterministic hashes', () => {
    const token1 = generateSessionToken();
    const token2 = generateSessionToken();

    expect(token1).toHaveLength(64); // 32 bytes hex = 64 characters
    expect(token2).toHaveLength(64);
    expect(token1).not.toBe(token2);

    const hash1 = hashSessionToken(token1);
    const hash2 = hashSessionToken(token1);
    const hash3 = hashSessionToken(token2);

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
    expect(hash1).toHaveLength(64); // SHA-256 hex = 64 characters
  });

  it('configures session cookie constants properly', () => {
    expect(SESSION_COOKIE_NAME).toBe('attendwise_session');
    expect(SESSION_DURATION_MS).toBe(14 * 24 * 60 * 60 * 1000); // 14 days
  });
});
