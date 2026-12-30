import { addGpx, addMedia, dataFile, FatalError, fileKind, homes, localTime, media, projects, readSidecar, type Sidecar, sidecarOwner, tempFile, utcTime, zoneAt } from '@film/db';
import { eq } from 'drizzle-orm';
import exifr from 'exifr';
import heicConvert from 'heic-convert';
import { createWriteStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import unzipper from 'unzipper';

import type { Context } from '../context.ts';
import { probe, run } from '../ffmpeg.ts';
import { BLURRY, dhash, FILM_SIZE, open, sharpnessOf, THUMB_SIZE } from '../image.ts';

export async function mediaJob(context: Context): Promise<void> {
  const { archive, mediaId } = context.job.data as { archive?: string; mediaId?: string };
  if (archive) return unpack(context, archive);
  if (!mediaId) throw new FatalError('Zadanie bez pliku.');
  const { db } = context;
  const [item] = await db.select().from(media).where(eq(media.id, mediaId));
  if (!item) return;
  try {
    const change = item.type === 'photo' ? await photo(item) : await video(item);
    const place = change.lat ?? item.lat, side = change.lng ?? item.lng;
    const zone = item.tz ?? (place !== null && side !== null ? zoneAt({ lat: place, lng: side }) : await homeZone(context));
    // Zegar aparatu pokazuje czas na miejscu; z samego UTC (wideo, Takeout) liczymy go ze strefy.
    let takenAt = item.takenAt?.getTime() ?? null;
    let takenLocal = takenAt === null ? null : localTime(takenAt, zone);
    if (change.local) {
      takenLocal = change.local;
      takenAt = change.offset ? Date.parse(`${change.local}${change.offset}`) : utcTime(change.local, zone);
    } else if (change.at) [takenAt, takenLocal] = [change.at, localTime(change.at, zone)];
    const blurry = change.sharpness !== undefined && change.sharpness < BLURRY;
    await db.update(media).set({
      state: 'ready', error: null, width: change.width, height: change.height, seconds: change.seconds ?? null, sharpness: change.sharpness ?? null, dhash: change.dhash ?? null, lat: place, lng: side,
      tz: zone, takenAt: takenAt === null || Number.isNaN(takenAt) ? null : new Date(takenAt), takenLocal,
      ...(change.sharpness === undefined ? {} : { score: 0.35 + 0.3 * Math.min(1, change.sharpness / 160) }),
      ...(item.hiddenWhy === 'user' ? {} : { hidden: blurry, hiddenWhy: blurry ? ('blurry' as const) : null }),
    }).where(eq(media.id, mediaId));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.update(media).set({ state: 'failed', error: message.slice(0, 255) }).where(eq(media.id, mediaId));
    throw new FatalError(`${item.name}: ${message}`);
  }
}

type Item = typeof media.$inferSelect;
type Read = { width: number; height: number; lat: number | null; lng: number | null; local?: string; offset?: string; at?: number; seconds?: number; sharpness?: number; dhash?: string };

async function photo(item: Item): Promise<Read> {
  const source = dataFile(`${item.dir}/${item.original}`);
  const heic = /\.hei[cf]$/.test(item.original);
  const raw = heic ? await readFile(source) : null;
  const image = open(raw ? Buffer.from(await heicConvert({ buffer: raw, format: 'JPEG', quality: 0.95 })) : source);
  const film = await image.clone().resize(FILM_SIZE, FILM_SIZE, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toFile(dataFile(`${item.dir}/film.jpg`));
  const small = open(dataFile(`${item.dir}/film.jpg`));
  const [exif] = await Promise.all([
    exifr.parse(raw ?? source, { pick: ['DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'OffsetTime', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'], reviveValues: false }).catch(() => null) as Promise<Record<string, unknown> | null>,
    small.clone().resize(THUMB_SIZE, THUMB_SIZE, { fit: 'inside' }).jpeg({ quality: 76 }).toFile(dataFile(`${item.dir}/thumb.jpg`)),
  ]);
  const stamp = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(String(exif?.DateTimeOriginal ?? exif?.CreateDate ?? ''));
  const offset = /^[+-]\d{2}:\d{2}$/.exec(String(exif?.OffsetTimeOriginal ?? exif?.OffsetTime ?? ''))?.[0];
  const [lat, lng] = [Number(exif?.latitude), Number(exif?.longitude)];
  // 0,0 to brak sygnału, nie Zatoka Gwinejska.
  const located = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
  return {
    width: film.width, height: film.height, lat: located ? lat : null, lng: located ? lng : null, sharpness: await sharpnessOf(small), dhash: await dhash(small),
    ...(stamp && stamp[1] !== '0000' ? { local: `${stamp[1]}-${stamp[2]}-${stamp[3]}T${stamp[4]}`, ...(offset ? { offset } : {}) } : {}),
  };
}

async function video(item: Item): Promise<Read> {
  const source = dataFile(`${item.dir}/${item.original}`);
  const info = await probe(source);
  if (!info.video || info.seconds <= 0) throw new Error('w pliku nie ma obrazu.');
  const target = dataFile(`${item.dir}/film.mp4`);
  // Najwyżej 90 s: w filmie i tak idzie kilka sekund, a długie nagrania zapchałyby dysk.
  await run('ffmpeg', ['-i', source, '-t', '90', '-an', '-map', '0:v:0', '-vf', "scale='if(gte(iw,ih),min(1920,iw),-2)':'if(gte(iw,ih),-2,min(1920,ih))',scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-g', '30', '-movflags', '+faststart', target]);
  const ready = await probe(target);
  await run('ffmpeg', ['-ss', String(Math.min(1, ready.seconds / 2)), '-i', target, '-frames:v', '1', '-vf', `scale=${THUMB_SIZE}:-2`, dataFile(`${item.dir}/thumb.jpg`)]);
  const spot = /^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/.exec(info.tags['com.apple.quicktime.location.ISO6709'] ?? info.tags.location ?? '');
  const apple = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})([+-]\d{2}):?(\d{2})$/.exec(info.tags['com.apple.quicktime.creationdate'] ?? '');
  const at = Date.parse(info.tags.creation_time ?? '');
  return { width: ready.width, height: ready.height, seconds: ready.seconds, lat: spot ? Number(spot[1]) : null, lng: spot ? Number(spot[2]) : null, ...(apple ? { local: apple[1]!, offset: `${apple[2]}:${apple[3]}` } : Number.isFinite(at) && at > Date.parse('1990-01-01') ? { at } : {}) };
}

async function homeZone({ db, job }: Context): Promise<string> {
  const [home] = await db.select({ lat: homes.shownLat, lng: homes.shownLng }).from(homes).innerJoin(projects, eq(projects.userId, homes.userId)).where(eq(projects.id, job.projectId)).limit(1);
  return home ? zoneAt(home) : 'Europe/Warsaw';
}

/** ZIP (także Google Takeout): zdjęcia, klipy i GPX; pliki JSON obok zdjęć dają brakujący czas i miejsce. */
async function unpack({ db, job, progress }: Context, archive: string): Promise<void> {
  const source = dataFile(archive);
  const zip = await unzipper.Open.file(source).catch((error: Error) => {
    throw new FatalError(`${String(job.data.name ?? 'ZIP')}: nie da się otworzyć (${error.message}).`);
  });
  const entries = zip.files.filter((entry) => entry.type === 'File' && !/(^|\/)(\.|__MACOSX)/.test(entry.path));
  const extra = new Map<string, Sidecar>();
  for (const entry of entries) {
    const owner = sidecarOwner(path.posix.basename(entry.path));
    const data = owner && entry.uncompressedSize < 1_000_000 ? readSidecar((await entry.buffer()).toString('utf8')) : null;
    if (data) extra.set(path.posix.join(path.posix.dirname(entry.path), owner!), data);
  }
  const wanted = entries.filter((entry) => ['photo', 'video', 'gpx'].includes(fileKind(entry.path) ?? ''));
  for (const [i, entry] of wanted.entries()) {
    if (i % 5 === 0) await progress(i / wanted.length, `Rozpakowanie: ${i} z ${wanted.length}`);
    const name = path.posix.basename(entry.path);
    if (fileKind(name) === 'gpx') {
      // Ślad bez daty albo uszkodzony nie zatrzymuje reszty archiwum.
      await addGpx(db, job.projectId, (await entry.buffer()).toString('utf8'), name).catch((error: Error) => console.warn(`GPX ${name}: ${error.message}`));
      continue;
    }
    const temp = await tempFile();
    await pipeline(entry.stream(), createWriteStream(temp));
    await addMedia(db, job.projectId, temp, name, extra.get(entry.path));
  }
  await rm(source, { force: true });
}
