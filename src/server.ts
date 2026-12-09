import app from './app.ts';

const port = Number(process.env.PORT);
const host = process.env.HOST ?? '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Server radi na http://${host}:${port}`);
});