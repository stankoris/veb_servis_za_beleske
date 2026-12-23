import rateLimit from 'express-rate-limit';

// Najviše 5 neuspešnih pokušaja prijave u 15 minuta po IP adresi; svaki naredni dobija 429
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  // Uspešna prijava (status ispod 400) se ne broji, samo neuspešni pokušaji
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: 'Previše neuspešnih pokušaja prijave. Pokušajte ponovo kasnije.' });
  },
});