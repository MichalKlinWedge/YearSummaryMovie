import 'server-only';

import { films, openDb, renders, shareLinks } from '@film/db';
import { and, eq, gt } from 'drizzle-orm';

import { sha256 } from './server';

/** Film pod publicznym linkiem albo `null`, gdy link wygasł lub go nie ma. */
export async function sharedRender(token: string): Promise<{ file: string; title: string; format: '16:9' | '9:16' } | null> {
  if (!/^[\w-]{32}$/.test(token)) return null;
  const db = await openDb();
  const [row] = await db.select({ file: renders.file, title: films.title, format: films.format }).from(shareLinks).innerJoin(renders, eq(renders.id, shareLinks.renderId)).innerJoin(films, eq(films.id, renders.filmId)).where(and(eq(shareLinks.tokenHash, sha256(token)), gt(shareLinks.expiresAt, new Date())));
  return row?.file ? { ...row, file: row.file } : null;
}
