import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import authRouter from './routes/auth.ts';
import notesRouter from './routes/notes.ts';
import path from 'node:path';

const allowedOrigin = process.env.ALLOWED_ORIGIN;
if (!allowedOrigin) {
  throw new Error('ALLOWED_ORIGIN nije definisan u .env fajlu');
}

const app = express();

app.disable('x-powered-by');

// Helmet je prvi middleware da bi sva zaglavlja bila na svakom odgovoru, i na greškama i na 404
app.use(
  helmet({
    contentSecurityPolicy: { //Njegova osnovna ideja je uspostavljanje bele liste (allowlist)
                             // pouzdanih izvora sa kojih pretraživač sme da učita i izvrši resurse.
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], //služi kao rezervno (fallback) pravilo za sve tipove resursa za
                                // koje nije navedena posebna direktiva (slike, fontovi, audio/video zapisi,
                                // XHR/fetch konekcije).
                                
        // Skripte samo sa našeg origina: blokira inline skripte i skripte sa tuđih domena (glavna odbrana od XSS-a)
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        // Zabranjuje da neka druga stranica ugradi našu u okvir (clickjacking)
        frameAncestors: ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },

    xContentTypeOptions: true, // strogo zabranjuje pretraživaču svako nagađanje — 
                               // ukoliko je server naveo text/plain, 
                               // sadržaj se mora tretiratiisključivo kao običan tekst.

    hidePoweredBy: true,
    crossOriginEmbedderPolicy: { policy: 'require-corp' },
  }),
);

// Server odbija zahteve sa tuđeg origina; ne oslanjamo se samo na to da pretraživač poštuje CORS
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== allowedOrigin) {
    res.status(403).json({ error: 'Origin nije dozvoljen' });
    return;
  }
  next();
});

// Dozvoljen je tačno jedan, fiksan origin iz .env; origin iz zahteva se nikad ne vraća nazad
app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use('/api/auth', authRouter);
app.use('/api/notes', notesRouter);
app.use(express.static(path.join(import.meta.dirname, '..', 'public')));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Nije pronađeno' });
});

app.use((err: Error & { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Telo zahteva nije ispravan JSON' });
    return;
  }
  if (err.type === 'entity.too.large') {
    res.status(413).json({ error: 'Telo zahteva je preveliko' });
    return;
  }
  // Klijent nikad ne dobija detalje greške (putanje, SQL, stack trace)
  console.error('Greška na serveru:', err.message);
  res.status(500).json({ error: 'Greška na serveru' });
});

export default app;