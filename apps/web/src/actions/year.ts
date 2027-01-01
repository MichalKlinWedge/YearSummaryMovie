'use server';

import { factBatches } from '@film/ai';
import { counted, type TravelMode, TRAVEL_MODES, TRIP_KINDS } from '@film/core';
import { aiFactsOf, type Db, dataFile, enqueue, facts, films, jobs, legs, media, moveLegDates, newId, notes, people, projects, rebuildLegs, stops, tripPeople, trips, tripStarts } from '@film/db';
import { and, asc, countDistinct, eq, inArray, max } from 'drizzle-orm';
import { rm } from 'node:fs/promises';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { act, Day, placeFrom, type Result, Said, text } from '@/lib/action';
import { ownMedia, ownProject, ownTrip, recount } from '@/lib/server';

export async function saveSettings(projectId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownProject(projectId);
    const km = (name: string, low: number, high: number) => (text(form, name) === '' ? undefined : z.coerce.number().min(low).max(high).parse(text(form, name)));
    const next = text(form, 'next').split('\n').map((line) => line.split('|').map((part) => part.trim())).filter(([title]) => title).slice(0, 10).map(([title, when]) => ({ title: title!.slice(0, 60), when: (when ?? '').slice(0, 40) }));
    const [homeKm, farKm] = [km('homeKm', 1, 500), km('farKm', 1, 2000)];
    const settings = {
      ...(homeKm ? { homeKm } : {}), ...(farKm ? { farKm } : {}), next, aiPhotos: form.get('aiPhotos') === 'on', weather: form.get('weather') === 'on',
      knownCountries: [...new Set(text(form, 'knownCountries').toUpperCase().match(/\b[A-Z]{2}\b/g) ?? [])],
    };
    await db.update(projects).set({ title: text(form, 'title').slice(0, 160) || project.title, settings }).where(eq(projects.id, projectId));
    await recount(db, projectId);
    if (settings.homeKm !== project.settings.homeKm || settings.farKm !== project.settings.farKm) await enqueue(db, projectId, 'detect', {}, { once: true });
    return { done: 'Zapisane.' };
  });
}

/** Usuwa rok razem z plikami; formularz wymaga przepisania roku. */
export async function removeYear(projectId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownProject(projectId);
    if (text(form, 'confirm') !== String(project.year)) throw new Said(`Wpisz ${project.year}, żeby potwierdzić.`);
    const mine = await db.select({ id: films.id }).from(films).where(eq(films.projectId, projectId));
    await db.delete(projects).where(eq(projects.id, projectId));
    for (const dir of [`media/${projectId}`, ...mine.flatMap(({ id }) => [`films/${id}`, `narration/${id}`, `music/${id}`])]) await rm(dataFile(dir), { recursive: true, force: true });
    redirect('/');
  });
}

export async function runJob(projectId: string, type: 'detect' | 'photos_ai' | 'weather' | 'concepts'): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    await enqueue(db, projectId, z.enum(['detect', 'photos_ai', 'weather', 'concepts']).parse(type), {}, { once: true });
  });
}

/** Schowanie komunikatu o nieudanym zadaniu razem z takimi samymi. */
export async function hideFailed(projectId: string, jobId: string): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    const mine = and(eq(jobs.projectId, projectId), eq(jobs.state, 'failed'));
    const [job] = await db.select().from(jobs).where(and(mine, eq(jobs.id, jobId)));
    if (job) await db.delete(jobs).where(and(mine, eq(jobs.type, job.type), job.error === null ? undefined : eq(jobs.error, job.error)));
  });
}

export async function setTripState(tripId: string, state: 'confirmed' | 'rejected' | 'proposed'): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    await db.update(trips).set({ state: z.enum(['confirmed', 'rejected', 'proposed']).parse(state) }).where(eq(trips.id, tripId));
    await recount(db, project.id);
  });
}
export async function confirmAll(projectId: string): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    await db.update(trips).set({ state: 'confirmed' }).where(and(eq(trips.projectId, projectId), eq(trips.state, 'proposed')));
    await recount(db, projectId);
  });
}

export async function addTrip(projectId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    const [title, start, end] = [z.string().min(1, 'Podaj nazwę wyjazdu.').max(160).parse(text(form, 'title')), Day.parse(text(form, 'start')), Day.parse(text(form, 'end'))];
    if (end < start) throw new Said('Koniec jest przed początkiem.');
    const place = placeFrom(form);
    const id = newId();
    await db.insert(trips).values({ id, projectId, title, start, end, state: 'confirmed', source: 'user' });
    if (place) await db.insert(stops).values({ tripId: id, position: 0, name: place.name.slice(0, 160), country: place.country, lat: place.lat, lng: place.lng });
    await rebuildLegs(db, id);
    await enqueue(db, projectId, 'detect', {}, { once: true });
    await recount(db, projectId);
    redirect(`/rok/${projectId}/wyjazd/${id}`);
  });
}

const TripForm = z.object({ title: z.string().min(1, 'Podaj nazwę wyjazdu.').max(160), start: Day, end: Day, kind: z.enum(TRIP_KINDS), rating: z.coerce.number().int().min(1).max(5).nullable(), weight: z.coerce.number().min(0.1).max(10).nullable() });
/** Zmiana wyjazdu przez użytkownika to też jego potwierdzenie. */
export async function saveTrip(tripId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project, trip } = await ownTrip(tripId);
    const change = TripForm.parse({ title: text(form, 'title'), start: text(form, 'start'), end: text(form, 'end'), kind: text(form, 'kind'), rating: text(form, 'rating') || null, weight: text(form, 'weight') || null });
    if (change.end < change.start) throw new Said('Koniec jest przed początkiem.');
    await db.transaction(async (tx) => {
      await tx.update(trips).set({ ...change, state: 'confirmed' }).where(eq(trips.id, tripId));
      await moveLegDates(tx as unknown as Db, tripId, trip, change);
    });
    await recount(db, project.id);
    return { done: 'Zapisane.' };
  });
}

export async function mergeTrip(tripId: string, intoId: string): Promise<Result> {
  return act(async () => {
    const { db, project, trip } = await ownTrip(tripId);
    const [into] = await db.select().from(trips).where(and(eq(trips.id, intoId), eq(trips.projectId, project.id)));
    if (!into || into.id === trip.id) throw new Said('Nie ma takiego wyjazdu.');
    await db.transaction(async (tx) => {
      const mine = await tx.select().from(stops).where(eq(stops.tripId, tripId)).orderBy(asc(stops.position));
      const theirs = await tx.select().from(stops).where(eq(stops.tripId, intoId)).orderBy(asc(stops.position));
      const ordered = trip.start < into.start ? [...mine, ...theirs] : [...theirs, ...mine];
      for (const [position, stop] of ordered.entries()) await tx.update(stops).set({ tripId: intoId, position }).where(eq(stops.id, stop.id));
      await tx.update(tripStarts).set({ tripId: intoId }).where(eq(tripStarts.tripId, tripId));
      await tx.update(legs).set({ tripId: intoId }).where(eq(legs.tripId, tripId));
      await tx.update(notes).set({ tripId: intoId }).where(eq(notes.tripId, tripId));
      await tx.update(media).set({ tripId: intoId }).where(eq(media.tripId, tripId));
      await tx.update(facts).set({ tripId: intoId }).where(and(eq(facts.tripId, tripId), eq(facts.source, 'ai')));
      const who = await tx.select().from(tripPeople).where(eq(tripPeople.tripId, tripId));
      if (who.length > 0) await tx.insert(tripPeople).ignore().values(who.map((each) => ({ ...each, tripId: intoId })));
      await tx.update(trips).set({ start: trip.start < into.start ? trip.start : into.start, end: trip.end > into.end ? trip.end : into.end, state: 'confirmed' }).where(eq(trips.id, intoId));
      await tx.delete(trips).where(eq(trips.id, tripId));
      await rebuildLegs(tx as unknown as Db, intoId);
    });
    await recount(db, project.id);
    redirect(`/rok/${project.id}/wyjazd/${intoId}`);
  });
}

/** Od `date` zaczyna się osobny wyjazd: przechodzą zdjęcia, postoje, ślady i notatki z późniejszych dni. */
export async function splitTrip(tripId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project, trip } = await ownTrip(tripId);
    const date = Day.parse(text(form, 'date'));
    if (date <= trip.start || date > trip.end) throw new Said('Wybierz dzień w środku wyjazdu.');
    const id = newId();
    await db.transaction(async (tx) => {
      await tx.insert(trips).values({ id, projectId: project.id, title: `${trip.title.slice(0, 150)} (2)`, start: date, end: trip.end, kind: trip.kind, state: 'confirmed', source: 'user' });
      const [places, rides, texts, items] = await Promise.all([tx.select().from(stops).where(eq(stops.tripId, tripId)), tx.select().from(legs).where(and(eq(legs.tripId, tripId), eq(legs.track, true))), tx.select().from(notes).where(eq(notes.tripId, tripId)), tx.select({ id: media.id, local: media.takenLocal }).from(media).where(eq(media.tripId, tripId))]);
      const move = async (table: typeof stops | typeof legs | typeof notes | typeof media, ids: string[]) => {
        if (ids.length > 0) await tx.update(table).set({ tripId: id }).where(inArray(table.id, ids));
      };
      const [laterStops, laterNotes] = [places.filter((stop) => (stop.from ?? trip.start) >= date).map((stop) => stop.id), texts.filter((note) => (note.date ?? '') >= date).map((note) => note.id)];
      await move(stops, laterStops);
      await move(legs, rides.filter((leg) => (leg.date ?? '') >= date).map((leg) => leg.id));
      await move(notes, laterNotes);
      await tx.update(facts).set({ tripId: id }).where(aiFactsOf(project.id, [...laterStops, ...laterNotes]));
      await move(media, items.filter((item) => (item.local ?? '').slice(0, 10) >= date).map((item) => item.id));
      await tx.update(trips).set({ end: new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10), state: 'confirmed' }).where(eq(trips.id, tripId));
      await rebuildLegs(tx as unknown as Db, tripId);
      await rebuildLegs(tx as unknown as Db, id);
    });
    await recount(db, project.id);
    redirect(`/rok/${project.id}/wyjazd/${id}`);
  });
}

export async function addStop(tripId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    const place = placeFrom(form);
    if (!place) throw new Said('Wybierz miejscowość z listy albo podaj współrzędne.');
    const mode = text(form, 'mode') ? z.enum(TRAVEL_MODES).parse(text(form, 'mode')) : undefined;
    const [last] = await db.select({ at: max(stops.position) }).from(stops).where(eq(stops.tripId, tripId));
    const id = newId();
    await db.insert(stops).values({ id, tripId, position: (last?.at ?? -1) + 1, name: place.name.slice(0, 160), country: place.country, lat: place.lat, lng: place.lng });
    await changedTrip(db, project.id, tripId, { stopId: id, mode });
  });
}
/** Inne miejsce tego samego postoju: kolejność, daty i środek transportu zostają, kilometry liczą się od nowa. */
export async function moveStop(tripId: string, stopId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    const [stop] = await db.select({ id: stops.id }).from(stops).where(and(eq(stops.id, stopId), eq(stops.tripId, tripId)));
    if (!stop) throw new Said('Nie ma takiego postoju.');
    const place = placeFrom(form);
    if (!place) throw new Said('Wybierz miejscowość z listy albo podaj współrzędne.');
    await db.update(stops).set({ name: place.name.slice(0, 160), country: place.country, lat: place.lat, lng: place.lng }).where(eq(stops.id, stopId));
    // Pogoda i fakty od AI dotyczyły starego miejsca.
    await db.delete(facts).where(aiFactsOf(project.id, [stopId]));
    await db.delete(facts).where(and(eq(facts.projectId, project.id), eq(facts.key, `pogoda:${stopId}`)));
    await changedTrip(db, project.id, tripId, { stopId });
    return { done: 'Miejsce zmienione.' };
  });
}
async function changedTrip(db: Db, projectId: string, tripId: string, changed?: Parameters<typeof rebuildLegs>[2]) {
  await db.update(trips).set({ state: 'confirmed' }).where(eq(trips.id, tripId));
  await rebuildLegs(db, tripId, changed);
  await recount(db, projectId);
}
export async function editStop(tripId: string, stopId: string, change: { name?: string; move?: -1 | 1; remove?: true }): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    const list = await db.select().from(stops).where(eq(stops.tripId, tripId)).orderBy(asc(stops.position));
    const at = list.findIndex((stop) => stop.id === stopId);
    if (at < 0) throw new Said('Nie ma takiego postoju.');
    if (change.remove) {
      await db.delete(stops).where(eq(stops.id, stopId));
      await db.delete(facts).where(aiFactsOf(project.id, [stopId]));
    }
    if (change.name?.trim()) await db.update(stops).set({ name: change.name.trim().slice(0, 160) }).where(eq(stops.id, stopId));
    const other = change.move ? list[at + change.move] : undefined;
    if (other) {
      await db.update(stops).set({ position: at + change.move! }).where(eq(stops.id, stopId));
      await db.update(stops).set({ position: at }).where(eq(stops.id, other.id));
    }
    await changedTrip(db, project.id, tripId);
  });
}
/** Dodatkowe miejsce startu dla części osób. Współrzędne wpisane z ręki zaokrąglamy do ok. 1 km, żeby w filmie nie było czyjegoś adresu. */
export async function addStart(tripId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    const place = placeFrom(form);
    if (!place) throw new Said('Wybierz miejscowość z listy albo podaj współrzędne.');
    const mode = text(form, 'mode') ? z.enum(TRAVEL_MODES).parse(text(form, 'mode')) : undefined;
    const who = z.array(z.uuid()).max(100).parse(form.getAll('people'));
    const point = (value: number) => (place.typed ? Math.round(value * 100) / 100 : value);
    const id = newId();
    await db.transaction(async (tx) => {
      await tx.insert(tripStarts).values({ id, tripId, name: place.name.slice(0, 160), country: place.country, lat: point(place.lat), lng: point(place.lng) });
      if (who.length > 0) await tx.update(tripPeople).set({ startId: id }).where(and(eq(tripPeople.tripId, tripId), inArray(tripPeople.personId, who)));
    });
    await changedTrip(db, project.id, tripId, { startId: id, mode });
    return { done: 'Miejsce startu dodane.' };
  });
}
export async function removeStart(tripId: string, startId: string): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    await db.delete(tripStarts).where(and(eq(tripStarts.id, startId), eq(tripStarts.tripId, tripId)));
    await changedTrip(db, project.id, tripId);
  });
}
/** Skąd jedzie osoba; `null` = z domu. */
export async function setPersonStart(tripId: string, personId: string, startId: string | null): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    if (startId !== null) {
      const [start] = await db.select({ id: tripStarts.id }).from(tripStarts).where(and(eq(tripStarts.id, startId), eq(tripStarts.tripId, tripId)));
      if (!start) throw new Said('Nie ma takiego miejsca startu.');
    }
    await db.update(tripPeople).set({ startId }).where(and(eq(tripPeople.tripId, tripId), eq(tripPeople.personId, personId)));
    await recount(db, project.id);
  });
}
export async function editLeg(tripId: string, legId: string, change: { mode?: TravelMode; km?: number; name?: string; remove?: true }): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    const where = and(eq(legs.id, legId), eq(legs.tripId, tripId));
    if (change.remove) await db.delete(legs).where(where);
    else await db.update(legs).set({ ...(change.mode ? { mode: z.enum(TRAVEL_MODES).parse(change.mode) } : {}), ...(change.km !== undefined ? { km: z.number('Podaj kilometry.').min(0).max(45_000).parse(change.km) } : {}), ...(change.name ? { name: change.name.slice(0, 160) } : {}) }).where(where);
    await db.update(trips).set({ state: 'confirmed' }).where(eq(trips.id, tripId));
    await recount(db, project.id);
  });
}

export async function addPerson(tripId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project, user } = await ownTrip(tripId);
    const name = z.string().min(1, 'Podaj imię.').max(80).parse(text(form, 'name'));
    await db.insert(people).ignore().values({ userId: user.id, name });
    const [person] = await db.select().from(people).where(and(eq(people.userId, user.id), eq(people.name, name)));
    await db.insert(tripPeople).ignore().values({ tripId, personId: person!.id });
    await recount(db, project.id);
  });
}
export async function dropPerson(tripId: string, personId: string): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    await db.delete(tripPeople).where(and(eq(tripPeople.tripId, tripId), eq(tripPeople.personId, personId)));
    await recount(db, project.id);
  });
}

export async function addNote(tripId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    const body = z.string().min(1, 'Napisz notatkę.').max(4000).parse(text(form, 'text'));
    await db.insert(notes).values({ tripId, text: body, question: text(form, 'question').slice(0, 160) || null, date: text(form, 'date') ? Day.parse(text(form, 'date')) : null });
    await recount(db, project.id);
    return { done: 'Notatka zapisana.' };
  });
}
export async function removeNote(tripId: string, noteId: string): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownTrip(tripId);
    await db.delete(notes).where(and(eq(notes.id, noteId), eq(notes.tripId, tripId)));
    await db.delete(facts).where(and(eq(facts.tripId, tripId), aiFactsOf(project.id, [noteId])));
    await recount(db, project.id);
  });
}
/** Kolejkuje układanie faktów dla potwierdzonych wyjazdów, które mają notatkę albo miejsce. Zwraca ich liczbę. */
async function queueFacts(db: Db, projectId: string, tripIds: readonly string[]): Promise<number> {
  const list = await db.select({ id: trips.id, notes: countDistinct(notes.id), stops: countDistinct(stops.id) }).from(trips).leftJoin(notes, eq(notes.tripId, trips.id)).leftJoin(stops, eq(stops.tripId, trips.id))
    .where(and(eq(trips.projectId, projectId), eq(trips.state, 'confirmed'), inArray(trips.id, [...tripIds]))).groupBy(trips.id, trips.start).orderBy(asc(trips.start));
  const ready = list.filter((trip) => trip.notes + trip.stops > 0);
  for (const batch of factBatches(ready)) await enqueue(db, projectId, 'facts', { tripIds: batch.map((trip) => trip.id) }, { once: true });
  return ready.length;
}
const NOTHING = 'Dodaj notatkę albo miejsce, żeby AI miało z czego ułożyć fakty.';
/** AI układa propozycje faktów z notatek i miejsc wyjazdu. */
export async function makeFacts(tripId: string): Promise<Result> {
  return act(async () => {
    const { db, project, trip } = await ownTrip(tripId);
    if (trip.state !== 'confirmed') throw new Said('Najpierw potwierdź wyjazd.');
    if ((await queueFacts(db, project.id, [tripId])) === 0) throw new Said(NOTHING);
    return { done: 'AI układa fakty. Propozycje pojawią się tutaj, może to potrwać parę minut.' };
  });
}
export async function makeManyFacts(projectId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    const ids = z.array(z.uuid()).min(1, 'Zaznacz przynajmniej jeden wyjazd.').max(500).parse(form.getAll('trips'));
    const count = await queueFacts(db, projectId, ids);
    if (count === 0) throw new Said(NOTHING);
    return { done: `AI układa fakty dla ${counted(count, 'wyjazdu', 'wyjazdów', 'wyjazdów')}. Propozycje będą pojawiać się partiami.` };
  });
}
export async function confirmFacts(tripId: string): Promise<Result> {
  return act(async () => {
    const { db } = await ownTrip(tripId);
    await db.update(facts).set({ state: 'confirmed' }).where(and(eq(facts.tripId, tripId), eq(facts.state, 'proposed')));
  });
}
/** Zatwierdza propozycje widoczne na stronie faktów, czyli z potwierdzonych wyjazdów. */
export async function confirmAllFacts(projectId: string): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    const mine = (await db.select({ id: trips.id }).from(trips).where(and(eq(trips.projectId, projectId), eq(trips.state, 'confirmed')))).map((trip) => trip.id);
    if (mine.length > 0) await db.update(facts).set({ state: 'confirmed' }).where(and(inArray(facts.tripId, mine), eq(facts.source, 'ai'), eq(facts.state, 'proposed')));
  });
}
export async function setFact(projectId: string, factId: string, state: 'confirmed' | 'rejected'): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    await db.update(facts).set({ state: z.enum(['confirmed', 'rejected']).parse(state) }).where(and(eq(facts.id, factId), eq(facts.projectId, projectId)));
  });
}

/** Własna wersja faktu od AI; poprawiony fakt jest zatwierdzony. Pozostałe fakty liczą się z danych, więc poprawia się dane. */
export async function editFact(projectId: string, factId: string, body: string): Promise<Result> {
  return act(async () => {
    const { db } = await ownProject(projectId);
    const next = z.string().trim().min(1, 'Wpisz treść faktu.').max(1000).parse(body);
    await db.update(facts).set({ text: next, state: 'confirmed' }).where(and(eq(facts.id, factId), eq(facts.projectId, projectId), eq(facts.source, 'ai')));
    return { done: 'Zapisane.' };
  });
}

export async function editMedia(mediaId: string, change: { favorite?: boolean; hidden?: boolean; caption?: string; tripId?: string | null }): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownMedia(mediaId);
    if (change.tripId) {
      const [trip] = await db.select({ id: trips.id }).from(trips).where(and(eq(trips.id, change.tripId), eq(trips.projectId, project.id)));
      if (!trip) throw new Said('Nie ma takiego wyjazdu.');
    }
    await db.update(media).set({
      ...(change.favorite === undefined ? {} : { favorite: change.favorite }), ...(change.hidden === undefined ? {} : { hidden: change.hidden, hiddenWhy: 'user' as const }),
      ...(change.caption === undefined ? {} : { caption: change.caption.trim().slice(0, 255) || null }), ...(change.tripId === undefined ? {} : { tripId: change.tripId, guessed: false }),
    }).where(eq(media.id, mediaId));
    if (change.hidden !== undefined || change.tripId !== undefined) await recount(db, project.id);
  });
}
export async function removeMedia(mediaId: string): Promise<Result> {
  return act(async () => {
    const { db, item, project } = await ownMedia(mediaId);
    await db.delete(media).where(eq(media.id, mediaId));
    await rm(dataFile(item.dir), { recursive: true, force: true });
    await recount(db, project.id);
  });
}
