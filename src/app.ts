import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import authRouter from './routes/auth.ts';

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
        defaultSrc: ["'self'"],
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
    xContentTypeOptions: true,
    hidePoweredBy: true,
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
app.use(express.static('public'));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Nije pronađeno' });
});

// Klijent nikad ne dobija detalje greške (putanje, SQL, stack trace)
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Greška na serveru:', err.message);
  res.status(500).json({ error: 'Greška na serveru' });
});

export default app;