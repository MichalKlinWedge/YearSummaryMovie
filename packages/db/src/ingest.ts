import { type GpxTrack, readGpx, tripByDate } from '@film/core';
import { and, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

import type { Db } from './client.ts';
import { dataFile } from './paths.ts';
import { cityNear } from './places.ts';
import { enqueue } from './queue.ts';
import { jobs, legs, media, newId, stops, trips } from './schema.ts';

/** Wejście plików: zdjęcia i klipy trafiają do `data/media/…` i do kolejki, GPX od razu do wyjazdu. */

const PHOTO = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.avif', '.tif', '.tiff']);
const VIDEO = new Set(['.mp4', '.mov', '.m4v', '.webm', '.3gp', '.mkv']);
export type FileKind = 'photo' | 'video' | 'gpx' | 'zip';
export function fileKind(name: string): FileKind | null {
  const ext = path.extname(name).toLowerCase();
  return PHOTO.has(ext) ? 'photo' : VIDEO.has(ext) ? 'video' : ext === '.gpx' ? 'gpx' : ext === '.zip' ? 'zip' : null;
}

/** Czas i miejsce z pliku JSON obok zdjęcia (Google Takeout): zapas, gdy w samym zdjęciu ich nie ma. */
export type Sidecar = { at?: number; lat?: number; lng?: number };
export function readSidecar(text: string): Sidecar | null {
  try {
    const data = JSON.parse(text) as { photoTakenTime?: { timestamp?: string }; geoData?: { latitude?: number; longitude?: number }; geoDataExif?: { latitude?: number; longitude?: number } };
    if (!data.photoTakenTime?.timestamp) return null;
    const geo = [data.geoData, data.geoDataExif].find((each) => each?.latitude && each.longitude);
    return { at: Number(data.photoTakenTime.timestamp) * 1000, ...(geo ? { lat: geo.latitude!, lng: geo.longitude! } : {}) };
  } catch {
    return null;
  }
}
/** Zdjęcie, do którego należy plik JSON: `IMG_1.jpg.json`, `IMG_1.jpg.supplemental-metadata.json` (także ucięte). */
export const sidecarOwner = (name: string): string | null => /^(.+?\.(?:jpe?g|png|webp|hei[cf]|avif|mp4|mov|m4v))(?:\.[a-z-]*)?\.json$/i.exec(name)?.[1] ?? null;

async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** `known`: ten sam plik już jest w projekcie; `moved`: był przy innym wyjeździe i przeszedł do wskazanego. */
export type Added = { id: string; was: 'new' | 'known' | 'moved' };

/** Przenosi plik do projektu. Ten sam plik drugi raz nie wchodzi, ale z `move` przechodzi do wyjazdu `tripId`. */
export async function addMedia(db: Db, projectId: string, file: string, name: string, extra: Sidecar & { tripId?: string; caption?: string; tz?: string; move?: boolean } = {}): Promise<Added> {
  const kind = fileKind(name);
  if (kind !== 'photo' && kind !== 'video') throw new Error(`Nieobsługiwany plik: ${name}`);
  const sha = await sha256(file);
  const [known] = await db.select({ id: media.id, tripId: media.tripId }).from(media).where(and(eq(media.projectId, projectId), eq(media.sha256, sha)));
  if (known) {
    await rm(file, { force: true });
    if (!extra.move || !extra.tripId || known.tripId === extra.tripId) return { id: known.id, was: 'known' };
    await db.update(media).set({ tripId: extra.tripId, guessed: false }).where(eq(media.id, known.id));
    return { id: known.id, was: 'moved' };
  }
  const id = newId();
  const dir = `media/${projectId}/${id}`;
  const original = `oryginal${path.extname(name).toLowerCase()}`;
  await mkdir(dataFile(dir), { recursive: true });
  // `rename` nie przechodzi między dyskami.
  await rename(file, dataFile(`${dir}/${original}`)).catch(async () => {
    await copyFile(file, dataFile(`${dir}/${original}`));
    await rm(file, { force: true });
  });
  await db.insert(media).values({ id, projectId, tripId: extra.tripId ?? null, type: kind, name: path.basename(name).slice(0, 255), dir, original, sha256: sha, takenAt: extra.at ? new Date(extra.at) : null, lat: extra.lat ?? null, lng: extra.lng ?? null, tz: extra.tz ?? null, caption: extra.caption?.slice(0, 255) ?? null });
  await enqueue(db, projectId, 'media', { mediaId: id });
  return { id, was: 'new' };
}

/** ZIP zostaje w `uploads/`, a rozpakuje go worker. */
export async function addArchive(db: Db, projectId: string, file: string, name: string): Promise<void> {
  const relative = `uploads/${newId()}.zip`;
  await mkdir(dataFile('uploads'), { recursive: true });
  await rename(file, dataFile(relative));
  await enqueue(db, projectId, 'media', { archive: relative, name: path.basename(name).slice(0, 120) });
}

/** Ślad do wyjazdu z tą datą (albo wskazanego). Bez pasującego wyjazdu powstaje nowy, do potwierdzenia. */
export async function addGpx(db: Db, projectId: string, xml: string, name: string, tripId?: string): Promise<{ tripId: string; track: GpxTrack }> {
  const track = readGpx(xml);
  const rows = await db.select().from(trips).where(and(eq(trips.projectId, projectId), ne(trips.state, 'rejected')));
  let trip = tripId ? rows.find((each) => each.id === tripId) : track.date ? tripByDate(rows, track.date) : null;
  if (!trip) {
    if (!track.date) throw new Error('Ślad nie ma daty: otwórz wyjazd i dodaj plik tam.');
    const [lng, lat] = track.line[0]!;
    const city = cityNear({ lat, lng });
    const id = newId();
    await db.insert(trips).values({ id, projectId, title: track.name ?? city?.name ?? 'Wycieczka', start: track.date, end: track.date, kind: 'natura', source: 'gpx' });
    await db.insert(stops).values({ tripId: id, position: 0, name: city?.name ?? track.name ?? 'Start trasy', country: city?.country ?? null, lat, lng });
    trip = (await db.select().from(trips).where(eq(trips.id, id)))[0]!;
  }
  const mine = await db.select().from(legs).where(eq(legs.tripId, trip.id)).orderBy(desc(legs.position));
  const label = (track.name ?? path.basename(name, path.extname(name))).slice(0, 160);
  // Ten sam plik wgrany drugi raz podmienia ślad.
  const twin = mine.find((leg) => leg.track && leg.name === label && leg.date === track.date);
  if (twin) await db.delete(legs).where(eq(legs.id, twin.id));
  await db.insert(legs).values({ tripId: trip.id, position: (mine[0]?.position ?? -1) + 1, mode: track.km > 45 ? 'bike' : 'walk', km: track.km, date: track.date, track: true, name: label, line: track.line, ascentM: track.ascentM, profile: track.profile });
  return { tripId: trip.id, track };
}

/** Wykrywanie rusza dopiero, gdy wszystkie wgrane pliki są opracowane. */
export async function detectWhenReady(db: Db, projectId: string): Promise<void> {
  const [live] = await db.select({ n: count() }).from(jobs).where(and(eq(jobs.projectId, projectId), eq(jobs.type, 'media'), inArray(jobs.state, ['queued', 'running'])));
  if (live!.n === 0) await enqueue(db, projectId, 'detect', {}, { once: true });
}

/** Plik tymczasowy w katalogu danych (ten sam dysk, więc przeniesienie jest natychmiastowe). */
export async function tempFile(ext = ''): Promise<string> {
  await mkdir(dataFile('uploads'), { recursive: true });
  return dataFile(`uploads/${newId()}${ext}.part`);
}
export const saveTemp = async (data: Uint8Array): Promise<string> => {
  const file = await tempFile();
  await writeFile(file, data);
  return file;
};
export const fileSize = async (file: string): Promise<number> => (await stat(file)).size;
