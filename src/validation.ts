import { body, param, validationResult } from 'express-validator';
import type { NextFunction, Request, Response } from 'express';

export function handleValidation(req: Request, res: Response, next: NextFunction): void {
  const result = validationResult(req);
  if (result.isEmpty()) {
    next();
    return;
  }
  // Vraćamo samo ime polja i poruku, nikad unetu vrednost (u njoj može biti lozinka)
  const errors = result.array().map((e) => ({
    field: e.type === 'field' ? e.path : e.type,
    message: String(e.msg),
  }));
  res.status(400).json({ errors });
}

export const registerRules = [
  body('email')
    .isString().withMessage('Email mora biti tekst').bail()
    .trim()
    .toLowerCase()
    .isEmail().withMessage('Email nije u ispravnom formatu').bail()
    .isLength({ max: 254 }).withMessage('Email može imati najviše 254 karaktera'),
  body('password')
    .isString().withMessage('Lozinka mora biti tekst').bail()
    .isLength({ min: 8 }).withMessage('Lozinka mora imati najmanje 8 karaktera')
    // bcrypt ignoriše sve posle 72. bajta, pa duže lozinke odbijamo umesto da ih tiho skraćujemo
    .custom((value: string) => Buffer.byteLength(value, 'utf8') <= 72)
    .withMessage('Lozinka može imati najviše 72 bajta'),
];

export const loginRules = [
  body('email')
    .isString().withMessage('Email mora biti tekst').bail()
    .trim()
    .toLowerCase()
    .isEmail().withMessage('Email nije u ispravnom formatu'),
  body('password')
    .isString().withMessage('Lozinka mora biti tekst').bail()
    .notEmpty().withMessage('Lozinka je obavezna'),
];

export const noteIdRule = param('id')
  .isInt({ min: 1, max: 2147483647 })
  .withMessage('ID beleške nije ispravan');

export const noteRules = [
  body('title')
    .isString().withMessage('Naslov mora biti tekst').bail()
    .trim()
    .notEmpty().withMessage('Naslov je obavezan').bail()
    .isLength({ max: 100 }).withMessage('Naslov može imati najviše 100 karaktera'),
  body('body')
    .isString().withMessage('Tekst mora biti tekst').bail()
    .trim()
    .notEmpty().withMessage('Tekst je obavezan').bail()
    .isLength({ max: 2000 }).withMessage('Tekst može imati najviše 2000 karaktera'),
];