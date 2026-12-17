import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { Auth } from './auth.js';
import { createPool, migrate } from './db.js';

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/tavoli';
const STAFF_PASSWORD = process.env.STAFF_PASSWORD ?? (process.env.NODE_ENV === 'production' ? '' : 'pizza');
const PORT = Number(process.env.PORT ?? 3000);

if (!STAFF_PASSWORD) {
  console.error('Variabile STAFF_PASSWORD mancante: impostala prima di avviare il server.');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const pool = createPool(DATABASE_URL);
await migrate(pool);

const { app, closeRealtime } = createApp({
  pool,
  auth: new Auth(STAFF_PASSWORD, process.env.SESSION_SECRET),
  staticDir: path.join(here, 'client'),
  secureCookies: process.env.NODE_ENV === 'production',
});

const server = app.listen(PORT, () => console.log(`Server avviato sulla porta ${PORT}`));

const shutdown = () => {
  closeRealtime();
  server.close(() => pool.end().then(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
