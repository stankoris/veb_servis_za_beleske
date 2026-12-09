import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const jwtSecretEnv = process.env.JWT_SECRET;
if (!jwtSecretEnv || jwtSecretEnv.length < 32) {
  throw new Error('JWT_SECRET mora biti definisan u .env i imati najmanje 32 karaktera');
}
const jwtSecret: string = jwtSecretEnv;

export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function createAccessToken(userId: number): string {
  // Algoritam se navodi eksplicitno da napadač ne može da podmetne token sa algoritmom "none"
  return jwt.sign({}, jwtSecret, {
    subject: String(userId),
    expiresIn: '15m',
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): number | null {
  try {
    const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      return null;
    }
    const userId = Number(payload.sub);
    return Number.isInteger(userId) ? userId : null;
  } catch {
    return null;
  }
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('base64url');
}

// U bazi čuvamo samo heš: ako baza procuri, tokeni se ne mogu iskoristiti
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}