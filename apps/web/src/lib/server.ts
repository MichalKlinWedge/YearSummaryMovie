import 'server-only';

import { dateRange, TRAVEL_MODES } from '@film/core';
import { type Db, films, legs, loadYear, media, mediaFile, openDb, people, projects, refreshFacts, renders, sessions, tripPeople, trips, type Urls, users } from '@film/db';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

import type { TripChoice } from '@/components/trip-picker';

/** Sesja, hasła i dostęp do danych: każdy zapytany obiekt sprawdzamy z właścicielem, a cudzy to zwykłe 404. */

const COOKIE = 'film_sesja';
const DAYS = 60;
export type User = { id: string; email: string; role: 'admin' | 'user' };
export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolve(key))));
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}
export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  // Nieznany adres liczy się tak samo długo jak złe hasło.
  const [salt, key] = (stored ?? `${'00'.repeat(16)}:${'00'.repeat(64)}`).split(':') as [string, string];
  const same = timingSafeEqual(await derive(password, Buffer.from(salt, 'hex')), Buffer.from(key, 'hex'));
  return same && stored !== undefined;
}

export async function startSession(db: Db, userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1', path: '/', expires: expiresAt });
}
export async function endSession(db: Db): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  store.delete(COOKIE);
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await openDb();
  const [row] = await db.select({ id: users.id, email: users.email, role: users.role }).from(sessions).innerJoin(users, eq(users.id, sessions.userId)).where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())));
  return row ?? null;
});

export async function requireUser(): Promise<{ db: Db; user: User }> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return { db: await openDb(), user };
}

const isId = (id: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

export async function ownProject(id: string) {
  const { db, user } = await requireUser();
  const [project] = isId(id) ? await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.userId, user.id))) : [];
  return { db, user, project: project ?? notFound() };
}
export async function ownTrip(id: string) {
  const { db, user } = await requireUser();
  const [row] = isId(id) ? await db.select({ trip: trips, project: projects }).from(trips).innerJoin(projects, eq(projects.id, trips.projectId)).where(and(eq(trips.id, id), eq(projects.userId, user.id))) : [];
  return { db, user, ...(row ?? notFound()) };
}
export async function ownMedia(id: string) {
  const { db, user } = await requireUser();
  const [row] = isId(id) ? await db.select({ item: media, project: projects }).from(media).innerJoin(projects, eq(projects.id, media.projectId)).where(and(eq(media.id, id), eq(projects.userId, user.id))) : [];
  return { db, user, ...(row ?? notFound()) };
}
export async function ownFilm(id: string) {
  const { db, user } = await requireUser();
  const [row] = isId(id) ? await db.select({ film: films, project: projects }).from(films).innerJoin(projects, eq(projects.id, films.projectId)).where(and(eq(films.id, id), eq(projects.userId, user.id))) : [];
  return { db, user, ...(row ?? notFound()) };
}
export async function ownRender(id: string) {
  const { db, user } = await requireUser();
  const [row] = isId(id) ? await db.select({ render: renders, film: films }).from(renders).innerJoin(films, eq(films.id, renders.filmId)).innerJoin(projects, eq(projects.id, films.projectId)).where(and(eq(renders.id, id), eq(projects.userId, user.id))) : [];
  return { db, user, ...(row ?? notFound()) };
}

/** Potwierdzone wyjazdy do wyboru w filmie. Transport to same przejazdy głównej trasy, bez śladów GPX z wędrówek i dojazdów z innych miejsc startu. Widzi je tylko właściciel, więc są tu też osoby bez zgody na imię w filmie. */
export async function tripChoices(db: Db, projectId: string): Promise<TripChoice[]> {
  const [list, who, rides] = await Promise.all([
    db.select({ id: trips.id, title: trips.title, start: trips.start, end: trips.end }).from(trips).where(and(eq(trips.projectId, projectId), eq(trips.state, 'confirmed'))).orderBy(asc(trips.start)),
    db.select({ tripId: tripPeople.tripId, name: people.name }).from(tripPeople).innerJoin(people, eq(people.id, tripPeople.personId)).innerJoin(trips, eq(trips.id, tripPeople.tripId)).where(eq(trips.projectId, projectId)).orderBy(asc(people.name)),
    db.selectDistinct({ tripId: legs.tripId, mode: legs.mode }).from(legs).innerJoin(trips, eq(trips.id, legs.tripId)).where(and(eq(trips.projectId, projectId), eq(legs.track, false), isNull(legs.startId))),
  ]);
  return list.map(({ id, title, start, end }) => ({ id, title, when: dateRange(start, end), people: who.filter((each) => each.tripId === id).map((each) => each.name), modes: TRAVEL_MODES.filter((mode) => rides.some((each) => each.tripId === id && each.mode === mode)) }));
}

/** Adresy plików dla przeglądarki; ścieżek na dysku nie pokazujemy. */
export const webUrls = (filmId = ''): Urls => ({
  media: (item) => `/api/media/${item.id}/${mediaFile(item).split('/').at(-1)}`,
  file: (path) => `/api/films/${filmId}/audio/${path.split('/').at(-1)}`,
});

/** Po każdej zmianie wyjazdu fakty liczą się od nowa. */
export async function recount(db: Db, projectId: string): Promise<void> {
  await refreshFacts(db, projectId, await loadYear(db, projectId, webUrls()));
}
