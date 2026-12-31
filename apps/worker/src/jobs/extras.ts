import { dateRange, DEFAULT_BPM, estimateBeat, formatNumber, type Tone } from '@film/core';
import { addMedia, cityNear, dataFile, type Db, facts, FatalError, films, legs, loadYear, newId, notes, people, projects, rebuildLegs, refreshFacts, saveTemp, scenes, stops, tripPeople, trips, YearFile } from '@film/db';
import { and, eq } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { z } from 'zod';

import type { Context } from '../context.ts';
import { run } from '../ffmpeg.ts';
import { asPcm, composeMusic, type Mood, MOODS, MUSIC_RATE, STYLE } from '../music.ts';

const MOOD_OF: Record<Tone, Mood> = { cieply: 'spokoj', zartobliwy: 'usmiech', reporterski: 'droga' };

/** Podkład od aplikacji: `first` tylko dla filmu bez muzyki, `next` zastępuje obecną, za każdym razem w kolejnym nastroju. */
async function proposeMusic(db: Db, filmId: string, which: 'first' | 'next'): Promise<void> {
  const read = async () => (await db.select().from(films).where(eq(films.id, filmId)))[0];
  const film = await read();
  if (!film || (which === 'first' && film.music)) return;
  const now = MOODS.indexOf(film.music?.mood as Mood);
  const mood = now >= 0 ? MOODS[(now + 1) % MOODS.length]! : film.kind === 'short' ? 'rytm' : MOOD_OF[film.tone as Tone];
  const { left, right, bpm } = composeMusic(mood, randomInt(2 ** 32));
  const file = `music/${filmId}/${newId()}.flac`;
  const raw = dataFile(`${file}.pcm`);
  await mkdir(dataFile(`music/${filmId}`), { recursive: true });
  try {
    await writeFile(raw, asPcm(left, right));
    await run('ffmpeg', ['-f', 's16le', '-ar', String(MUSIC_RATE), '-ac', '2', '-i', raw, dataFile(file)]);
  } finally {
    await rm(raw, { force: true });
  }
  // W trakcie komponowania mógł dojść własny plik albo zmienić się suwak głośności.
  const latest = await read();
  if (!latest || latest.music?.file !== film.music?.file) return void (await rm(dataFile(file), { force: true }));
  await db.update(films).set({ music: { file, name: `Podkład ${STYLE[mood].label}`, volume: latest.music?.volume ?? 0.5, skipS: 0, bpm, mood } }).where(eq(films.id, filmId));
  if (film.kind === 'short') await cutTo(db, filmId, bpm);
}

/** Cięcia shorta w nowym tempie. */
async function cutTo(db: Db, filmId: string, bpm: number): Promise<void> {
  for (const scene of await db.select().from(scenes).where(and(eq(scenes.filmId, filmId), eq(scenes.type, 'beat')))) await db.update(scenes).set({ params: { ...scene.params, bpm } }).where(eq(scenes.id, scene.id));
}

/** Tempo muzyki do cięć w shorcie, a z `propose` najpierw sama muzyka. */
export async function beatJob({ db, job }: Context): Promise<void> {
  const { filmId, propose } = job.data as { filmId: string; propose?: 'first' | 'next' };
  if (propose) return proposeMusic(db, filmId, propose);
  const [film] = await db.select().from(films).where(eq(films.id, filmId));
  // Tempo własnego podkładu jest znane; zgadywanie mogłoby je tylko zepsuć.
  if (!film?.music || film.music.mood) return;
  const pcm = await run('ffmpeg', ['-ss', String(film.music.skipS), '-t', '60', '-i', dataFile(film.music.file), '-ac', '1', '-ar', '11025', '-f', 'f32le', '-']).catch(() => {
    throw new FatalError('Nie udało się odczytać pliku z muzyką. Wgraj inny.');
  });
  const beat = estimateBeat(new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - (pcm.length % 4))), 11_025);
  await db.update(films).set({ music: { ...film.music, bpm: beat?.bpm ?? null } }).where(eq(films.id, filmId));
  if (film.kind === 'short') await cutTo(db, filmId, beat?.bpm ?? DEFAULT_BPM);
}

const Weather = z.object({ daily: z.object({ time: z.array(z.string()), temperature_2m_max: z.array(z.number().nullable()), temperature_2m_min: z.array(z.number().nullable()), precipitation_sum: z.array(z.number().nullable()) }) });

/** Pogoda z archiwum Open-Meteo: wychodzi tylko punkt zaokrąglony do ok. 10 km i daty pobytu. */
export async function weatherJob({ db, job, progress, urls }: Context): Promise<void> {
  const [project] = await db.select().from(projects).where(eq(projects.id, job.projectId));
  if (!project?.settings.weather) throw new FatalError('Pogoda jest wyłączona w ustawieniach roku.');
  const data = await loadYear(db, project.id, urls);
  const rows = await db.select().from(stops);
  const dates = new Map(rows.map((stop) => [stop.id, stop]));
  const wanted = data.trips.flatMap((trip) => trip.stops.map((stop) => ({ trip, stop, from: dates.get(stop.id)?.from ?? trip.start, to: dates.get(stop.id)?.to ?? trip.end })));
  // Archiwum ma kilka dni opóźnienia.
  const last = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  for (const [i, { trip, stop, from, to }] of wanted.entries()) {
    if (to > last) continue;
    await progress(i / wanted.length, `Pogoda: ${stop.name}`);
    const query = new URLSearchParams({ latitude: stop.lat.toFixed(1), longitude: stop.lng.toFixed(1), start_date: from, end_date: to, daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum', timezone: 'auto' });
    const response = await fetch(`https://archive-api.open-meteo.com/v1/archive?${query}`, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Open-Meteo odpowiedziało HTTP ${response.status}.`);
    const { daily } = Weather.parse(await response.json());
    const [high, low] = [daily.temperature_2m_max, daily.temperature_2m_min].map((list) => list.filter((value) => value !== null));
    if (!high?.length || !low?.length) continue;
    const wet = daily.precipitation_sum.filter((value) => (value ?? 0) >= 1).length;
    const top = Math.round(Math.max(...high));
    const text = `${stop.name}, ${dateRange(from, to)}: najcieplejszy dzień miał ${formatNumber(top)} °C, najchłodniejsza noc ${formatNumber(Math.round(Math.min(...low)))} °C, dni z deszczem: ${wet}.`;
    await db.insert(facts).values({ projectId: project.id, tripId: trip.id, key: `pogoda:${stop.id}`, text, value: top, unit: '°C', source: 'weather', state: 'confirmed' }).onDuplicateKeyUpdate({ set: { text, value: top } });
  }
}

/** Rok z Expedition Plannera. Ponowny import odświeża tylko wyjazdy z importu, których użytkownik nie zmienił. */
export async function importJob({ db, job, progress, urls }: Context): Promise<void> {
  const source = String(job.data.file);
  const parsed = YearFile.safeParse(JSON.parse(await readFile(dataFile(source), 'utf8').catch(() => 'null')));
  if (!parsed.success) throw new FatalError(`Plik importu ma zły format: ${z.prettifyError(parsed.error).slice(0, 400)}`);
  const [project] = await db.select().from(projects).where(eq(projects.id, job.projectId));
  if (!project) return;
  if (parsed.data.year !== project.year) throw new FatalError(`Plik jest z roku ${parsed.data.year}, a projekt z ${project.year}.`);
  const total = parsed.data.trips.reduce((sum, trip) => sum + 1 + trip.photos.length, 0);
  let done = 0;
  for (const trip of parsed.data.trips) {
    const [old] = await db.select().from(trips).where(and(eq(trips.projectId, project.id), eq(trips.externalId, trip.id)));
    const tripId = old?.id ?? newId();
    if (!old) {
      await db.transaction(async (tx) => {
        await tx.insert(trips).values({ id: tripId, projectId: project.id, title: trip.title.slice(0, 160), start: trip.start, end: trip.end, kind: trip.kind ?? 'inne', rating: trip.rating ?? null, state: 'proposed', source: 'ep', externalId: trip.id });
        const ids = new Map(trip.stops.map((stop) => [stop.id, newId()]));
        if (trip.stops.length > 0) await tx.insert(stops).values(trip.stops.map((stop, position) => {
          const city = cityNear(stop, 60);
          return { id: ids.get(stop.id)!, tripId, position, name: ((stop.lodging && city?.name) || stop.name).slice(0, 160), country: stop.country ?? city?.country ?? null, lat: stop.lat, lng: stop.lng, from: stop.from ?? null, to: stop.to ?? null };
        }));
        const rides = [
          ...trip.legs.map((leg) => ({ fromStopId: leg.from ? (ids.get(leg.from) ?? null) : null, toStopId: leg.to ? (ids.get(leg.to) ?? null) : null, mode: leg.mode, km: leg.km ?? 0, date: leg.date ?? null })),
          ...trip.tracks.map((track) => ({ mode: track.mode, km: track.km, date: track.date ?? null, track: true, name: track.name.slice(0, 160), line: track.line, ascentM: track.ascentM ?? null })),
        ];
        if (rides.length > 0) await tx.insert(legs).values(rides.map((ride, position) => ({ ...ride, tripId, position })));
        // Dopisuje brakujące przejazdy i kilometry, a środek transportu z pliku zostawia.
        await rebuildLegs(tx as unknown as Db, tripId);
        for (const name of new Set(trip.people.map((each) => each.trim().slice(0, 80)))) {
          await tx.insert(people).ignore().values({ userId: project.userId, name });
          const [person] = await tx.select().from(people).where(and(eq(people.userId, project.userId), eq(people.name, name)));
          await tx.insert(tripPeople).ignore().values({ tripId, personId: person!.id });
        }
        if (trip.notes.length > 0) await tx.insert(notes).values(trip.notes.map((note) => ({ tripId, date: note.date ?? null, text: note.text, source: 'ep' as const })));
      });
    }
    done += 1;
    for (const photo of trip.photos) {
      if (done % 5 === 0) await progress(done / total, `Zdjęcia: ${trip.title}`);
      done += 1;
      const response = await fetch(photo.url, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
      if (!response?.ok) {
        console.warn(`Import: nie udało się pobrać zdjęcia ${photo.name} (${response?.status ?? 'brak odpowiedzi'}).`);
        continue;
      }
      await addMedia(db, project.id, await saveTemp(new Uint8Array(await response.arrayBuffer())), photo.name, { tripId, ...(photo.at ? { at: Date.parse(photo.at) } : {}), ...(photo.caption ? { caption: photo.caption } : {}) });
    }
  }
  if (parsed.data.next.length > 0) await db.update(projects).set({ settings: { ...project.settings, next: parsed.data.next } }).where(eq(projects.id, project.id));
  await refreshFacts(db, project.id, await loadYear(db, project.id, urls));
  await rm(dataFile(source), { force: true });
}
