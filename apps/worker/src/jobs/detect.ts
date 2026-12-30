import { countryName, daysBetween, detectTrips, distanceKm, type FoundTrip, homeOn, type HomePeriod, type Shot, tripByDate, type TripKind } from '@film/core';
import { cityNear, type Db, FatalError, homes, legs, loadYear, media, newId, notes, projects, refreshFacts, stops, trips } from '@film/db';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';

import type { Context } from '../context.ts';
import { hashDistance } from '../image.ts';

type Item = typeof media.$inferSelect;
type Trip = typeof trips.$inferSelect;

/**
 * Wyjazdy ze zdjęć. Ruszamy tylko propozycje: wyjazd potwierdzony, odrzucony albo ręczny zostaje taki, jaki jest,
 * dochodzą do niego najwyżej nowe zdjęcia z jego dat.
 */
export async function detectJob({ db, job, progress, urls }: Context): Promise<void> {
  const [project] = await db.select().from(projects).where(eq(projects.id, job.projectId));
  if (!project) return;
  const homeRows = await db.select().from(homes).where(eq(homes.userId, project.userId));
  if (homeRows.length === 0) throw new FatalError('Dodaj dom w ustawieniach: bez niego nie wiadomo, co jest wyjazdem.');
  await progress(0.1, 'Szukanie duplikatów');
  await hideDuplicates(db, project.id);

  await progress(0.4, 'Szukanie wyjazdów');
  const items = await db.select().from(media).where(and(eq(media.projectId, project.id), eq(media.state, 'ready'), isNotNull(media.takenLocal))).orderBy(asc(media.takenAt));
  const shots = items.flatMap((item): Shot[] => (item.lat !== null && item.lng !== null && item.takenAt && !item.guessed ? [{ id: item.id, lat: item.lat, lng: item.lng, at: item.takenAt.getTime(), local: item.takenLocal! }] : []));
  const { homeKm, farKm } = project.settings;
  const found = detectTrips(shots, homeRows, { ...(homeKm ? { homeKm } : {}), ...(farKm ? { farKm } : {}) }).filter((trip) => trip.start.startsWith(String(project.year)) || trip.end.startsWith(String(project.year)));

  await db.transaction(async (tx) => {
    const existing = await tx.select().from(trips).where(eq(trips.projectId, project.id));
    const open = new Set(existing.filter((trip) => trip.state === 'proposed' && (trip.source === 'exif' || trip.source === 'gpx')).map((trip) => trip.id));
    const overlaps = (trip: Trip, each: FoundTrip) => trip.start <= each.end && trip.end >= each.start;
    const used = new Set<string>();
    for (const each of found) {
      if (existing.some((trip) => !open.has(trip.id) && overlaps(trip, each))) continue;
      const twins = existing.filter((trip) => open.has(trip.id) && overlaps(trip, each) && !used.has(trip.id));
      const id = twins[0]?.id ?? newId();
      await saveTrip(tx as unknown as Db, project.id, id, each, twins[0] ?? null);
      used.add(id);
      for (const twin of twins.slice(1)) {
        await tx.update(legs).set({ tripId: id }).where(and(eq(legs.tripId, twin.id), eq(legs.track, true)));
        await tx.update(notes).set({ tripId: id }).where(eq(notes.tripId, twin.id));
        await tx.delete(trips).where(eq(trips.id, twin.id));
      }
    }
    // Propozycja, której zdjęcia już nie potwierdzają, znika; ślad GPX i notatka to dość, żeby została.
    for (const trip of existing.filter((each) => open.has(each.id) && !used.has(each.id) && each.source === 'exif')) {
      const kept = [...(await tx.select({ id: legs.id }).from(legs).where(and(eq(legs.tripId, trip.id), eq(legs.track, true))).limit(1)), ...(await tx.select({ id: notes.id }).from(notes).where(eq(notes.tripId, trip.id)).limit(1))];
      if (kept.length === 0 && !existing.some((other) => other.id !== trip.id && used.has(other.id) && overlaps(other, { start: trip.start, end: trip.end } as FoundTrip))) await tx.delete(trips).where(eq(trips.id, trip.id));
    }
    await assign(tx as unknown as Db, project.id, items, homeRows, homeKm ?? 50);
  });
  await progress(0.9, 'Liczenie faktów');
  await refreshFacts(db, project.id, await loadYear(db, project.id, urls));
}

/** Zdjęcia bez wyjazdu do wyjazdu z ich dat. Zrobione w domu (dzień wylotu) zostają poza nim. */
async function assign(db: Db, projectId: string, items: readonly Item[], homeRows: readonly HomePeriod[], homeKm: number) {
  const live = (await db.select().from(trips).where(eq(trips.projectId, projectId))).filter((trip) => trip.state !== 'rejected');
  const known = new Set(live.map((trip) => trip.id));
  const groups = new Map<string, string[]>();
  for (const item of items) {
    if (item.tripId && known.has(item.tripId)) continue;
    const date = item.takenLocal!.slice(0, 10);
    const located = item.lat !== null && item.lng !== null;
    const home = homeOn(homeRows, date);
    if (located && home && distanceKm(home, { lat: item.lat!, lng: item.lng! }) <= homeKm) continue;
    const trip = tripByDate(live, date);
    if (!trip) continue;
    const key = `${trip.id}|${located ? 0 : 1}`;
    groups.set(key, [...(groups.get(key) ?? []), item.id]);
  }
  for (const [key, ids] of groups) {
    const [tripId, guessed] = key.split('|') as [string, string];
    for (let i = 0; i < ids.length; i += 500) await db.update(media).set({ tripId, guessed: guessed === '1' }).where(inArray(media.id, ids.slice(i, i + 500)));
  }
}

async function saveTrip(db: Db, projectId: string, id: string, found: FoundTrip, old: Trip | null): Promise<void> {
  const places = found.stops.map((stop) => ({ ...stop, id: newId(), city: cityNear(stop) }));
  const { title, kind } = describe(places.map((place) => ({ ...place, name: place.city?.name ?? 'Nieznane miejsce', country: place.city?.country ?? null, population: place.city?.population ?? 0 })), found);
  if (old) {
    await db.delete(legs).where(and(eq(legs.tripId, id), eq(legs.track, false)));
    await db.delete(stops).where(eq(stops.tripId, id));
    await db.update(trips).set({ title: old.source === 'gpx' ? old.title : title, start: found.start < old.start || old.source === 'exif' ? found.start : old.start, end: found.end > old.end || old.source === 'exif' ? found.end : old.end, kind: old.source === 'gpx' ? old.kind : kind }).where(eq(trips.id, id));
  } else await db.insert(trips).values({ id, projectId, title, start: found.start, end: found.end, kind, source: 'exif' });
  if (places.length > 0) await db.insert(stops).values(places.map((place, position) => ({ id: place.id, tripId: id, position, name: place.city?.name ?? 'Nieznane miejsce', country: place.city?.country ?? null, lat: place.lat, lng: place.lng, from: place.from, to: place.to })));
  if (found.legs.length > 0) await db.insert(legs).values(found.legs.map((leg, position) => ({ tripId: id, position, fromStopId: places[leg.from]?.id ?? null, toStopId: places[leg.to]?.id ?? null, mode: leg.mode, km: leg.km, date: leg.date })));
}

type Named = { name: string; country: string | null; population: number; from: string; to: string; shots: number };
export function describe(places: readonly Named[], trip: { start: string; end: string }): { title: string; kind: TripKind } {
  const main = [...places].sort((a, b) => daysBetween(b.from, b.to) - daysBetween(a.from, a.to) || b.shots - a.shots)[0];
  if (!main) return { title: 'Wyjazd', kind: 'inne' };
  const names = [...new Set(places.map((place) => place.name))];
  const countries = [...new Set(places.flatMap((place) => place.country ?? []))];
  const title = names.length === 1 ? names[0]! : countries.length === 1 && countries[0] !== 'PL' ? countryName(countries[0]!) : names.length === 2 ? names.join(' i ') : `${main.name} i okolice`;
  // Bez mapy terenu pewne są tylko duże miasta; góry i morze wskazuje użytkownik.
  return { title: title.slice(0, 160), kind: main.population >= 250_000 && daysBetween(trip.start, trip.end) <= 7 ? 'miasto' : 'inne' };
}

const NEAR_MS = 10 * 60_000;
/** Z serii prawie takich samych zdjęć zostaje najostrzejsze. Decyzja użytkownika (`user`, ulubione) jest ważniejsza. */
async function hideDuplicates(db: Db, projectId: string): Promise<void> {
  const rows = (await db.select().from(media).where(and(eq(media.projectId, projectId), eq(media.type, 'photo'), eq(media.state, 'ready'), isNotNull(media.takenAt))).orderBy(asc(media.takenAt))).filter((row) => row.dhash && row.hiddenWhy !== 'blurry');
  const hide = duplicates(rows.map((row) => ({ id: row.id, at: row.takenAt!.getTime(), dhash: row.dhash!, rank: (row.favorite ? 1000 : 0) + (row.hiddenWhy === 'user' && !row.hidden ? 500 : 0) + (row.sharpness ?? 0) })));
  const now = new Set(hide);
  const [on, off] = [rows.filter((row) => now.has(row.id) && row.hiddenWhy === null && !row.favorite), rows.filter((row) => !now.has(row.id) && row.hiddenWhy === 'duplicate')];
  for (let i = 0; i < on.length; i += 500) await db.update(media).set({ hidden: true, hiddenWhy: 'duplicate' }).where(inArray(media.id, on.slice(i, i + 500).map((row) => row.id)));
  for (let i = 0; i < off.length; i += 500) await db.update(media).set({ hidden: false, hiddenWhy: null }).where(inArray(media.id, off.slice(i, i + 500).map((row) => row.id)));
}

export function duplicates(photos: readonly { id: string; at: number; dhash: string; rank: number }[]): string[] {
  const kept: (typeof photos)[number][] = [];
  const out: string[] = [];
  for (const photo of photos) {
    const twin = kept.findLastIndex((each) => photo.at - each.at <= NEAR_MS && hashDistance(each.dhash, photo.dhash) <= 6);
    if (twin < 0) kept.push(photo);
    else if (photo.rank > kept[twin]!.rank) {
      out.push(kept[twin]!.id);
      kept[twin] = photo;
    } else out.push(photo.id);
  }
  return out;
}
