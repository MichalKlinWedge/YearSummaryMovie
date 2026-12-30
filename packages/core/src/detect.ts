import { distanceKm, type Point } from './geo.ts';
import type { TravelMode } from './film.ts';
import { daysBetween } from './text.ts';

/**
 * Wyjazdy ze zdjęć, bez AI: ciąg punktów poza domem z noclegiem albo daleko od domu. Wynik to propozycja —
 * użytkownik ją potwierdza, łączy, dzieli i nazywa.
 */

/** `at` — chwila (ms UTC), `local` — data i godzina na miejscu (`YYYY-MM-DDTHH:mm:ss`). */
export type Shot = Point & { id: string; at: number; local: string };
export type HomePeriod = Point & { name: string; from?: string | null; to?: string | null };
export type FoundStop = Point & { from: string; to: string; shots: number };
/** `from`/`to` to numery postojów, -1 = dom. */
export type FoundLeg = { from: number; to: number; km: number; mode: TravelMode; date: string };
export type FoundTrip = { start: string; end: string; shotIds: string[]; stops: FoundStop[]; legs: FoundLeg[]; farKm: number };

export type DetectOptions = { homeKm: number; farKm: number; stopKm: number; gapDays: number };
export const DETECT: DetectOptions = { homeKm: 50, farKm: 100, stopKm: 15, gapDays: 4 };

const HOUR = 3_600_000;
const FLIGHT_MIN_KM = 300;
const FLIGHT_KMH = 250;
/** Bez zdjęcia z domu nie znamy prędkości: tak daleko zwykle się leci. */
const FLIGHT_GUESS_KM = 900;

export function homeOn(homes: readonly HomePeriod[], date: string): HomePeriod | null {
  return homes.find((home) => (!home.from || home.from <= date) && (!home.to || home.to >= date)) ?? homes[0] ?? null;
}

function guessMode(km: number, hours: number | null): TravelMode {
  if (km >= FLIGHT_MIN_KM && hours !== null && hours > 0 && km / hours >= FLIGHT_KMH) return 'flight';
  return km >= FLIGHT_GUESS_KM && (hours === null || km / hours > 110) ? 'flight' : 'car';
}

export function detectTrips(shots: readonly Shot[], homes: readonly HomePeriod[], options: Partial<DetectOptions> = {}): FoundTrip[] {
  const set = { ...DETECT, ...options };
  const sorted = [...shots].sort((a, b) => a.at - b.at);
  const runs: { shots: Shot[]; before: Shot | null; after: Shot | null }[] = [];
  let run: Shot[] = [];
  let before: Shot | null = null;
  const close = (after: Shot | null) => {
    if (run.length > 0) runs.push({ shots: run, before, after });
    run = [];
  };
  for (const shot of sorted) {
    const home = homeOn(homes, shot.local.slice(0, 10));
    if (home === null) continue;
    if (distanceKm(home, shot) <= set.homeKm) {
      close(shot);
      before = shot;
      continue;
    }
    const last = run.at(-1);
    if (last && shot.at - last.at > set.gapDays * 24 * HOUR) {
      close(null);
      before = null;
    }
    run.push(shot);
  }
  close(null);

  return runs.flatMap(({ shots: points, before: from, after }) => {
    const [first, last] = [points[0]!, points.at(-1)!];
    const [start, end] = [first.local.slice(0, 10), last.local.slice(0, 10)];
    const home = homeOn(homes, start)!;
    const farKm = Math.max(...points.map((point) => distanceKm(home, point)));
    if (daysBetween(start, end) < 2 && farKm < set.farKm) return [];
    const { stops, arrivals } = findStops(points, set.stopKm);
    // Zdjęcie z domu sprzed tygodnia nic nie mówi o prędkości.
    const hours = (a: Shot | null, b: Shot | null) => (a === null || b === null || b.at - a.at > 36 * HOUR ? null : (b.at - a.at) / HOUR);
    const legs: FoundLeg[] = [];
    const add = (fromStop: number, toStop: number, gap: number | null, date: string) => {
      const km = distanceKm(fromStop < 0 ? home : stops[fromStop]!, toStop < 0 ? home : stops[toStop]!);
      if (km >= 5) legs.push({ from: fromStop, to: toStop, km: Math.round(km), mode: guessMode(km, gap), date });
    };
    add(-1, 0, hours(from, first), start);
    for (let i = 1; i < stops.length; i += 1) add(i - 1, i, hours(arrivals[i]!.left, arrivals[i]!.came), arrivals[i]!.came.local.slice(0, 10));
    add(stops.length - 1, -1, hours(last, after), end);
    // Kto przyleciał, ten zwykle wraca samolotem; zdjęcie z domu bywa zrobione dopiero następnego dnia.
    const [out, back] = [legs[0], legs.at(-1)];
    if (out && back && out !== back && back.to === -1 && out.from === -1 && back.km >= FLIGHT_MIN_KM && out.mode === 'flight') back.mode = 'flight';
    return [{ start, end, shotIds: points.map((point) => point.id), stops, legs, farKm: Math.round(farKm) }];
  });
}

/** Postoje: kolejne zdjęcia w promieniu `radius` km; krótkie przystanki po drodze (1–2 zdjęcia, bez noclegu) odpadają. */
function findStops(points: readonly Shot[], radius: number): { stops: FoundStop[]; arrivals: { left: Shot; came: Shot }[] } {
  type Group = { shots: Shot[]; lat: number; lng: number };
  const groups: Group[] = [];
  for (const shot of points) {
    const last = groups.at(-1);
    if (last && distanceKm(last, shot) <= radius) {
      last.shots.push(shot);
      const n = last.shots.length;
      last.lat += (shot.lat - last.lat) / n;
      last.lng += (shot.lng - last.lng) / n;
    } else groups.push({ shots: [shot], lat: shot.lat, lng: shot.lng });
  }
  const date = (shot: Shot) => shot.local.slice(0, 10);
  const weight = (group: Group) => group.shots.length + 20 * (daysBetween(date(group.shots[0]!), date(group.shots.at(-1)!)) - 1);
  let kept = groups.filter((group) => weight(group) >= 3);
  if (kept.length === 0) kept = [groups.reduce((best, group) => (weight(group) > weight(best) ? group : best))];
  const limit = [...kept].sort((a, b) => weight(b) - weight(a)).slice(0, 12);
  const merged: Group[] = [];
  for (const group of kept.filter((each) => limit.includes(each))) {
    const last = merged.at(-1);
    if (last && distanceKm(last, group) <= radius) last.shots.push(...group.shots);
    else merged.push({ ...group, shots: [...group.shots] });
  }
  return {
    stops: merged.map((group) => ({ lat: group.lat, lng: group.lng, from: date(group.shots[0]!), to: date(group.shots.at(-1)!), shots: group.shots.length })),
    arrivals: merged.map((group, i) => ({ left: merged[Math.max(i - 1, 0)]!.shots.at(-1)!, came: group.shots[0]! })),
  };
}

/** Zdjęcia bez GPS: wyjazd, w którego datach zrobiono zdjęcie (niepewne, do sprawdzenia). */
export function tripByDate<T extends { start: string; end: string }>(trips: readonly T[], date: string): T | null {
  return trips.find((trip) => trip.start <= date && date <= trip.end) ?? null;
}
