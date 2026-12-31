import { addArchive, addGpx, addMedia, dataFile, detectWhenReady, enqueue, fileKind, newId, readSidecar, tempFile } from '@film/db';
import { and, eq } from 'drizzle-orm';
import { createWriteStream } from 'node:fs';
import { open, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { trips } from '@film/db';

import { ownProject, recount } from '@/lib/server';

/**
 * Jeden plik na żądanie, strumieniem na dysk (ZIP bywa wielogigabajtowy). Nazwa i opcje w nagłówkach:
 * `x-file-name`, `x-trip` (wyjazd), `x-sidecar` (JSON z Takeout). Rozpoznaje zdjęcia, klipy, GPX, ZIP i plik roku.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { db, project } = await ownProject((await params).id);
  const header = (name: string) => decodeURIComponent(request.headers.get(name) ?? '');
  const name = path.basename(header('x-file-name').replaceAll('\\', '/'));
  const kind = fileKind(name);
  const year = path.extname(name).toLowerCase() === '.json';
  if (!name || (!kind && !year) || !request.body) return Response.json({ error: 'Tego rodzaju pliku nie obsługuję.' }, { status: 415 });
  const wanted = header('x-trip');
  const [trip] = wanted ? await db.select({ id: trips.id }).from(trips).where(and(eq(trips.id, wanted), eq(trips.projectId, project.id))) : [];
  const file = await tempFile();
  try {
    await pipeline(Readable.fromWeb(request.body as never), createWriteStream(file));
    if (kind === 'photo' || kind === 'video') {
      const { was } = await addMedia(db, project.id, file, name, { ...(readSidecar(header('x-sidecar')) ?? {}), ...(trip ? { tripId: trip.id, move: true } : {}) });
      if (was === 'moved') await detectWhenReady(db, project.id);
      return Response.json({ ok: was === 'new' ? 'Dodane' : was === 'moved' ? 'Przeniesione' : 'Już jest', was });
    }
    if (kind === 'zip') {
      const head = await open(file).then(async (handle) => handle.read(Buffer.alloc(2), 0, 2, 0).finally(() => handle.close()));
      if (head.buffer.toString('latin1') !== 'PK') throw new Error('To nie jest plik ZIP.');
      await addArchive(db, project.id, file, name);
      return Response.json({ ok: 'W kolejce' });
    }
    if ((await stat(file)).size > 60_000_000) throw new Error('Plik jest za duży.');
    if (kind === 'gpx') {
      const { track } = await addGpx(db, project.id, await readFile(file, 'utf8'), name, trip?.id);
      await recount(db, project.id);
      return Response.json({ ok: `Ślad ${track.km} km` });
    }
    const head = JSON.parse(await readFile(file, 'utf8')) as { format?: string };
    if (head?.format !== 'film-roku') throw new Error('To nie jest eksport roku.');
    const relative = `uploads/${newId()}.json`;
    await rename(file, dataFile(relative));
    await enqueue(db, project.id, 'import_ep', { file: relative });
    return Response.json({ ok: 'Import w kolejce' });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message.slice(0, 200) : 'Nie udało się zapisać pliku.' }, { status: 400 });
  } finally {
    await rm(file, { force: true });
  }
}
