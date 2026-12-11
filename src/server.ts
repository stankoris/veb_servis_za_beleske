import app from './app.ts';

// Fail-fast: neispravna konfiguracija zaustavlja server odmah, umesto da radi sa pogrešnim vrednostima
const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Kritična greška: Promenljiva PORT mora biti ceo broj između 1 i 65535.');
  process.exit(1);
}

const host = process.env.HOST ?? '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Server radi na http://${host}:${port}`);
});