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
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], // Podrazumevano dozvoljavamo resurse sa istog origina.
        scriptSrc: ["'self'"], // Dozvoljavamo skripte sa istog origina i blokiramo inline skripte. (dodatni sloj zaštite od XSS-a)
        scriptSrcAttr: ["'none'"], // Blokiramo JavaScript u HTML atributima događaja.
        styleSrc: ["'self'"],
        imgSrc: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"], // Dozvoljavamo slanje HTML formi samo na isti origin.
        frameAncestors: ["'none'"], // Zabranjujemo ugradnju stranice u okvir radi zaštite od clickjackinga.
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    // nosniff: pretraživač ne sme da nagađa tip sadržaja (sprečava MIME sniffing)
    xContentTypeOptions: true,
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