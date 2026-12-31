import { distanceKm, homeOn, type TravelMode } from '@film/core';
import { and, asc, eq } from 'drizzle-orm';

import type { Db } from './client.ts';
import { homes, legs, projects, stops, trips } from './schema.ts';

/** Pokazywany punkt domu w danym dniu. */
export async function homeFor(db: Db, userId: string, date: string): Promise<{ name: string; lat: number; lng: number } | null> {
  const rows = await db.select().from(homes).where(eq(homes.userId, userId));
  return homeOn(rows.map((home) => ({ name: home.name, lat: home.shownLat, lng: home.shownLng, from: home.from, to: home.to })), date);
}

/** Po zmianie dat wyjazdu: dojazd idzie na nowy początek, powrót na nowy koniec. Data podana inaczej zostaje, o ile mieści się w wyjeździe. */
export async function moveLegDates(db: Db, tripId: string, old: { start: string; end: string }, now: { start: string; end: string }): Promise<void> {
  const rides = await db.select({ id: legs.id, date: legs.date, from: legs.fromStopId, to: legs.toStopId }).from(legs).where(and(eq(legs.tripId, tripId), eq(legs.track, false)));
  for (const leg of rides) {
    if (leg.from !== null && leg.to !== null) continue;
    const [before, after] = leg.from === null ? [old.start, now.start] : [old.end, now.end];
    if (leg.date !== null && leg.date !== before && leg.date >= now.start && leg.date <= now.end) continue;
    if (leg.date !== after) await db.update(legs).set({ date: after }).where(eq(legs.id, leg.id));
  }
}

/** Przejazdy dom → postoje → dom na nowo; środek transportu zostaje tam, gdzie para miejsc się nie zmieniła. `changed` to postój dodany albo przeniesiony: jego przejazdy dostają nowe kilometry i, gdy podany, środek transportu. */
export async function rebuildLegs(db: Db, tripId: string, changed?: { stopId: string; mode?: TravelMode | undefined }): Promise<void> {
  const [trip] = await db.select({ start: trips.start, end: trips.end, userId: projects.userId }).from(trips).innerJoin(projects, eq(projects.id, trips.projectId)).where(eq(trips.id, tripId));
  const [places, old, home] = [await db.select().from(stops).where(eq(stops.tripId, tripId)).orderBy(asc(stops.position)), await db.select().from(legs).where(eq(legs.tripId, tripId)).orderBy(asc(legs.position)), await homeFor(db, trip!.userId, trip!.start)];
  const chain = home ? [null, ...places, null] : places;
  const fresh = chain.slice(1).flatMap((to, i) => {
    const from = chain[i]!;
    const [a, b] = [from ?? home, to ?? home];
    if (!a || !b || (from === null && to === null)) return [];
    const km = Math.round(distanceKm(a, b));
    if (km < 5) return [];
    const known = old.find((leg) => !leg.track && leg.fromStopId === (from?.id ?? null) && leg.toStopId === (to?.id ?? null));
    const touched = changed !== undefined && (from?.id === changed.stopId || to?.id === changed.stopId);
    return [{ tripId, fromStopId: from?.id ?? null, toStopId: to?.id ?? null, mode: (touched ? changed.mode : undefined) ?? known?.mode ?? ((km >= 700 ? 'flight' : 'car') as TravelMode), km: known && known.km > 0 && !touched ? known.km : km, date: known?.date ?? (from === null ? trip!.start : to === null ? trip!.end : (to.from ?? null)) }];
  });
  await db.delete(legs).where(and(eq(legs.tripId, tripId), eq(legs.track, false)));
  if (fresh.length > 0) await db.insert(legs).values(fresh.map((leg, position) => ({ ...leg, position })));
  for (const [i, track] of old.filter((leg) => leg.track).entries()) await db.update(legs).set({ position: fresh.length + i }).where(eq(legs.id, track.id));
}
