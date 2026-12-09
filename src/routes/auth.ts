import { Router } from 'express';
import type { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import db from '../db.ts';
import { handleValidation, registerRules } from '../validation.ts';

const BCRYPT_COST = 12;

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

export default router;