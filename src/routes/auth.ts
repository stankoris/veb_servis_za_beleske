import { Router } from 'express';
import type { CookieOptions, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import db from '../database/db.ts';
import { handleValidation, loginRules, registerRules } from '../middleware/validation.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { loginLimiter } from '../middleware/rateLimit.ts';
import {
  REFRESH_TOKEN_TTL_MS,
  createAccessToken,
  generateRefreshToken,
  hashToken,
} from '../utils/tokens.ts';

const BCRYPT_COST = 12;
const REFRESH_COOKIE = 'refresh_token';

// HttpOnly: JavaScript ne može da pročita kolačić, pa ga XSS ne može ukrasti
// SameSite=Strict: pretraživač ne šalje kolačić na zahteve koji potiču sa druge stranice (zaštita od CSRF-a)
// Path: kolačić ide samo na auth rute, ne na svaki zahtev
// Secure: kolačić se šalje samo preko HTTPS-a (uključuje se u produkciji)
const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/api/auth',
};

// Lažni heš: poredimo lozinku sa njim kad korisnik ne postoji, da vreme odgovora ne otkriva da li je email registrovan
const DUMMY_HASH = await bcrypt.hashSync('nepostojeca-lozinka', BCRYPT_COST);

type UserRow = { id: number; email: string; password_hash: string };

const router = Router();

router.post('/register', registerRules, handleValidation, async (req: Request, res: Response) => {
  const { email, password } = req.body as { email: string; password: string };

  // Čuva se isključivo bcrypt heš; originalna lozinka se nigde ne upisuje, ne loguje i ne vraća
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  try {
    // Parametrizovan upit: vrednosti idu odvojeno od SQL teksta, pa ne mogu da postanu SQL kod
    const result = db
      .prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)')
      .run(email, passwordHash);
    res.status(201).json({ id: Number(result.lastInsertRowid), email });
  } catch (err) {
    if (err instanceof Error && err.message.includes('UNIQUE constraint failed')) {
      res.status(409).json({ error: 'Email je već registrovan' });
      return;
    }
    throw err;
  }
});

router.post('/login', loginLimiter, loginRules, handleValidation, async (req: Request, res: Response) => {
  const { email, password } = req.body as { email: string; password: string };

  const user = db
    .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
    .get(email) as UserRow | undefined;

  // Provera lozinke: bcrypt.compare čita salt i cost iz samog heša
  const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  // Ista poruka za pogrešan email i pogrešnu lozinku, da se ne otkrije koji nalozi postoje
  if (!user || !passwordOk) {
    res.status(401).json({ error: 'Pogrešan email ili lozinka' });
    return;
  }

  const refreshToken = generateRefreshToken();
  db.prepare('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    user.id,
    hashToken(refreshToken),
    new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString(),
  );

  res.cookie(REFRESH_COOKIE, refreshToken, { ...refreshCookieOptions, maxAge: REFRESH_TOKEN_TTL_MS });
  res.json({ accessToken: createAccessToken(user.id) });
});

router.post('/refresh', (req: Request, res: Response) => {
  const token: unknown = req.cookies?.[REFRESH_COOKIE];

  const row =
    typeof token === 'string'
      ? (db
          .prepare(
            'SELECT user_id FROM refresh_tokens WHERE token_hash = ? AND revoked = 0 AND expires_at > ?',
          )
          .get(hashToken(token), new Date().toISOString()) as { user_id: number } | undefined)
      : undefined;

  if (!row) {
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);
    res.status(401).json({ error: 'Sesija nije važeća, prijavite se ponovo' });
    return;
  }

  res.json({ accessToken: createAccessToken(row.user_id) });
});

router.post('/logout', (req: Request, res: Response) => {
  const token: unknown = req.cookies?.[REFRESH_COOKIE];

  if (typeof token === 'string') {
    // Poništavanje na serveru: i ako neko ima kopiju tokena, više se ne može upotrebiti
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?').run(hashToken(token));
  }

  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);
  res.status(204).end();
});

router.get('/me', requireAuth, (_req: Request, res: Response) => {
  const user = db
    .prepare('SELECT id, email FROM users WHERE id = ?')
    .get(res.locals.userId as number) as { id: number; email: string } | undefined;

  if (!user) {
    res.status(401).json({ error: 'Niste prijavljeni' });
    return;
  }
  res.json(user);
});

export default router;