import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../utils/tokens.ts';

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  const userId = token ? verifyAccessToken(token) : null;

  if (userId === null) {
    res.status(401).json({ error: 'Niste prijavljeni' });
    return;
  }

  // Identitet dolazi isključivo iz potpisanog tokena, nikad iz tela zahteva
  res.locals.userId = userId;
  next();
}