import { dataFile, enqueue, films, newId, tempFile } from '@film/db';
import { eq } from 'drizzle-orm';
import { createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { ownFilm } from '@/lib/server';

const KINDS = ['.mp3', '.m4a', '.aac', '.ogg', '.wav', '.flac'];

/** Początek pliku musi pasować do któregoś formatu dźwięku; rozszerzenie nic nie gwarantuje. */
async function isAudio(file: string): Promise<boolean> {
  const handle = await open(file);
  const { buffer, bytesRead } = await handle.read(Buffer.alloc(12), 0, 12, 0).finally(() => handle.close());
  const text = buffer.toString('latin1');
  return bytesRead === 12 && (/^(ID3|OggS|fLaC|RIFF....WAVE)/s.test(text) || text.slice(4, 8) === 'ftyp' || (buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0));
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { db, film } = await ownFilm((await params).id);
  const name = path.basename(decodeURIComponent(request.headers.get('x-file-name') ?? '').replaceAll('\\', '/'));
  const ext = path.extname(name).toLowerCase();
  if (!KINDS.includes(ext) || !request.body) return Response.json({ error: `Muzyka to plik ${KINDS.join(', ')}.` }, { status: 415 });
  if (Number(request.headers.get('content-length') ?? 0) > 200_000_000) return Response.json({ error: 'Plik jest za duży (najwyżej 200 MB).' }, { status: 413 });
  const temp = await tempFile();
  await pipeline(Readable.fromWeb(request.body as never), createWriteStream(temp));
  if (!(await isAudio(temp))) {
    await rm(temp, { force: true });
    return Response.json({ error: 'W tym pliku nie ma muzyki.' }, { status: 400 });
  }
  const file = `music/${film.id}/${newId()}${ext}`;
  await mkdir(dataFile(`music/${film.id}`), { recursive: true });
  await rename(temp, dataFile(file));
  await db.update(films).set({ music: { file, name: path.basename(name, ext).slice(0, 120), volume: film.music?.volume ?? 0.5, skipS: 0, bpm: null } }).where(eq(films.id, film.id));
  // Poprzedni plik zostaje do usunięcia filmu: grają go wcześniejsze wersje i czekające rendery.
  await enqueue(db, film.projectId, 'beat', { filmId: film.id }, { once: true });
  return Response.json({ ok: true });
}
