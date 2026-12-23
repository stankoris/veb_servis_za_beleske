import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import db from '../database/db.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { handleValidation, noteIdRule, noteRules } from '../middleware/validation.ts';
import { escapeHtml } from '../utils/html.ts';

type NoteRow = {
  id: number;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
};

type NoteListRow = { id: number; title: string; created_at: string };

const router = Router();

// Sve rute u ovom fajlu zahtevaju prijavljenog korisnika
router.use(requireAuth);

router.get('/html', (_req: Request, res: Response) => {
  const notes = db
    .prepare(
      'SELECT id, title, created_at FROM notes WHERE user_id = ? ORDER BY updated_at DESC, id DESC',
    )
    .all(res.locals.userId as number) as NoteListRow[];

  if (notes.length === 0) {
    res.type('html').send('<p class="empty">Nemate nijednu belešku.</p>');
    return;
  }

  // Svaki podatak koji potiče od korisnika prolazi kroz escapeHtml pre slanja klijentu
  const items = notes.map(
    (n) =>
      `<li><button type="button" class="note-open" data-id="${escapeHtml(String(n.id))}">${escapeHtml(n.title)}</button>` +
      `<span class="meta">${escapeHtml(n.created_at)}</span></li>`,
  );
  res.type('html').send(`<ul class="note-items">${items.join('')}</ul>`);
});

router.get('/:id/html', noteIdRule, handleValidation, ownNote, (_req: Request, res: Response) => {
  const note = res.locals.note as NoteRow;
  const id = escapeHtml(String(note.id));

  res.type('html').send(
    '<article>' +
      `<h3>${escapeHtml(note.title)}</h3>` +
      `<p class="note-body">${escapeHtml(note.body)}</p>` +
      `<p class="meta">Napravljena: ${escapeHtml(note.created_at)} · Izmenjena: ${escapeHtml(note.updated_at)}</p>` +
      `<div class="actions"><button type="button" data-action="edit" data-id="${id}">Izmeni</button> ` +
      `<button type="button" class="danger" data-action="delete" data-id="${id}">Obriši</button></div>` +
      '</article>',
  );
});

// Jedino mesto gde se čita pojedinačna beleška; uslov user_id = ? znači da tuđa beleška za server ne postoji
function findOwnNote(noteId: number, userId: number): NoteRow | undefined {
  return db
    .prepare(
      'SELECT id, title, body, created_at, updated_at FROM notes WHERE id = ? AND user_id = ?',
    )
    .get(noteId, userId) as NoteRow | undefined;
}

// PROVERA VLASNIŠTVA: tuđa i nepostojeća beleška daju isti odgovor (404), pa se ne otkriva da ID postoji
function ownNote(req: Request, res: Response, next: NextFunction): void {
  const note = findOwnNote(Number(req.params.id), res.locals.userId as number);
  if (!note) {
    res.status(404).json({ error: 'Beleška nije pronađena' });
    return;
  }
  res.locals.note = note;
  next();
}

router.get('/', (_req: Request, res: Response) => {
  const notes = db
    .prepare(
      'SELECT id, title, created_at, updated_at FROM notes WHERE user_id = ? ORDER BY updated_at DESC, id DESC',
    )
    .all(res.locals.userId as number);
  res.json(notes);
});

router.post('/', noteRules, handleValidation, (req: Request, res: Response) => {
  // Iz tela zahteva uzimamo samo naslov i tekst; vlasnik je uvek korisnik iz tokena
  const { title, body } = req.body as { title: string; body: string };
  const userId = res.locals.userId as number;

  const result = db
    .prepare('INSERT INTO notes (user_id, title, body) VALUES (?, ?, ?)')
    .run(userId, title, body);

  res.status(201).json(findOwnNote(Number(result.lastInsertRowid), userId));
});

router.get('/:id', noteIdRule, handleValidation, ownNote, (_req: Request, res: Response) => {
  res.json(res.locals.note);
});

router.put('/:id', noteIdRule, noteRules, handleValidation, ownNote, (req: Request, res: Response) => {
  const { title, body } = req.body as { title: string; body: string };
  const userId = res.locals.userId as number;
  const noteId = Number(req.params.id);

  // user_id u WHERE uslovu je druga linija odbrane, uz ownNote
  db.prepare(
    'UPDATE notes SET title = ?, body = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?',
  ).run(title, body, noteId, userId);

  res.json(findOwnNote(noteId, userId));
});

router.delete('/:id', noteIdRule, handleValidation, ownNote, (req: Request, res: Response) => {
  db.prepare('DELETE FROM notes WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    res.locals.userId as number,
  );
  res.status(204).end();
});

export default router;