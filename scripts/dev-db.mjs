// Base de datos PostgreSQL embebida SÓLO para desarrollo local (no usar en producción).
// Uso: npm run db:dev   (deja PostgreSQL escuchando en localhost:5433)
import EmbeddedPostgres from 'embedded-postgres';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const dir = process.env.DEV_DB_DIR || path.join(os.homedir(), '.operix-inventario-devdb');
const port = Number(process.env.DEV_DB_PORT || 5433);
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'operix',
  password: 'operix_dev',
  port,
  persistent: true,
});

const nueva = !fs.existsSync(path.join(dir, 'PG_VERSION'));
if (nueva) await pg.initialise();
await pg.start();
for (const db of ['operix_dev', 'operix_test']) {
  try { await pg.createDatabase(db); } catch { /* ya existe */ }
}
console.log(`PostgreSQL de desarrollo en postgresql://operix:operix_dev@localhost:${port}/operix_dev`);
const stop = async () => { await pg.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
