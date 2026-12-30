import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import { createPool, type Pool } from 'mysql2/promise';
import { existsSync } from 'node:fs';
import path from 'node:path';

import * as schema from './schema.ts';

export type Db = MySql2Database<typeof schema>;
type Shared = { filmDb?: { db: Db; pool: Pool; ready: Promise<void> | null } };

/** Jedno połączenie na proces (Next przeładowuje moduły w trybie deweloperskim). */
export function connect(url = process.env.DATABASE_URL): { db: Db; pool: Pool; ready: Promise<void> | null } {
  const shared = globalThis as Shared;
  if (shared.filmDb) return shared.filmDb;
  if (!url) throw new Error('Brak DATABASE_URL (plik .env).');
  const pool = createPool({ uri: url, connectionLimit: 10, timezone: 'Z', charset: 'utf8mb4_0900_ai_ci' });
  shared.filmDb = { db: drizzle(pool, { schema, mode: 'default' }), pool, ready: null };
  return shared.filmDb;
}

function migrationsDir(): string {
  const found = [process.env.MIGRATIONS_DIR, path.resolve('packages/db/migrations'), path.resolve('../../packages/db/migrations')].find((dir) => dir && existsSync(dir));
  if (!found) throw new Error('Nie ma katalogu z migracjami (packages/db/migrations).');
  return found;
}

/** Baza po migracjach. Web i worker startują razem, więc migracje pilnuje blokada w MySQL. */
export async function openDb(): Promise<Db> {
  const shared = connect();
  shared.ready ??= (async () => {
    const lock = await shared.pool.getConnection();
    try {
      const [rows] = await lock.query("SELECT GET_LOCK('film-migracje', 60) AS got");
      if ((rows as { got: number }[])[0]?.got !== 1) throw new Error('Inny proces zbyt długo nakłada migracje.');
      await migrate(shared.db, { migrationsFolder: migrationsDir() });
      await lock.query("SELECT RELEASE_LOCK('film-migracje')");
    } finally {
      lock.release();
    }
  })().catch((error: unknown) => {
    shared.ready = null;
    throw error;
  });
  await shared.ready;
  return shared.db;
}
