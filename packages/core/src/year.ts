import { FACT_SOURCES, TRIP_KINDS } from './enums.ts';
import type { FilmImage, Place, TravelMode } from './film.ts';
import { distanceKm, EARTH_KM, type LngLat } from './geo.ts';
import { countryName, counted, dateRange, dayMonth, dayNumber, daysBetween, formatNumber } from './text.ts';

export { FACT_SOURCES, TRIP_KINDS };

/** Dane roku, z których powstają fakty, koncepcje i sceny. Wchodzą tu tylko wyjazdy potwierdzone przez użytkownika. */

export type TripKind = (typeof TRIP_KINDS)[number];
export const TRIP_KIND_LABEL: Record<TripKind, string> = { gory: 'Góry', morze: 'Morze', miasto: 'Miasta', natura: 'Natura', rodzina: 'Rodzinnie', znajomi: 'Ze znajomymi', zima: 'Zima', inne: 'Po drodze' };

export type YearPhoto = FilmImage & { local: string; score: number; description?: string };
export type YearClip = { id: string; url: string; seconds: number; local: string; caption?: string };
export type YearLeg = { id: string; mode: TravelMode; km: number; from: Place; to: Place; date?: string; line?: LngLat[]; name?: string; ascentM?: number; profile?: { km: number; ele: number }[]; track: boolean };
/** Dodatkowe miejsce startu z osobami, które stamtąd jadą. Ich przejazdy nie wchodzą do kilometrów i lotów wyjazdu: te liczą się trasą z domu. */
export type YearStart = { id: string; place: Place; people: string[]; legs: YearLeg[] };
export type YearTrip = {
  id: string;
  title: string;
  start: string;
  end: string;
  kind: TripKind;
  rating?: number;
  weight?: number;
  stops: (Place & { id: string })[];
  legs: YearLeg[];
  starts: YearStart[];
  people: string[];
  notes: { id: string; date?: string; text: string }[];
  photos: YearPhoto[];
  clips: YearClip[];
};
export type YearData = { year: number; title: string; home: Place; trips: YearTrip[]; next: { title: string; when: string }[]; knownCountries: string[] };

export type FactSource = (typeof FACT_SOURCES)[number];
export const FACT_SOURCE_LABEL: Record<FactSource, string> = { exif: 'zdjęcia', gpx: 'ślad GPX', ep: 'Expedition Planner', user: 'Ty', computed: 'policzone', ai_vision: 'AI ze zdjęcia', weather: 'pogoda', ai: 'AI' };
export type FactState = 'proposed' | 'confirmed' | 'rejected';
/** `key` jest stały, więc ponowne liczenie poprawia fakt zamiast dodawać drugi. */
export type Fact = { id: string; key: string; tripId?: string; text: string; value?: number; unit?: string; source: FactSource; state: FactState };
export type NewFact = Omit<Fact, 'id' | 'state'>;

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
export const legKm = (trip: YearTrip) => sum(trip.legs.filter((leg) => !leg.track).map((leg) => leg.km));
export const tripDays = (trip: Pick<YearTrip, 'start' | 'end'>) => daysBetween(trip.start, trip.end);
export const tripCountries = (trip: YearTrip) => [...new Set(trip.stops.flatMap((stop) => (stop.country ? [stop.country] : [])))];
/** Najdalszy postój od domu. */
export const farthest = (trip: YearTrip, home: Place) => [...trip.stops].sort((a, b) => distanceKm(home, b) - distanceKm(home, a))[0];
export const mainStop = (trip: YearTrip, home: Place): Place => farthest(trip, home) ?? home;
/** Przejazd z domu na miejsce: pierwszy odcinek wyjazdu, który nie jest śladem GPX. */
export const outboundLeg = (trip: YearTrip) => trip.legs.find((leg) => !leg.track);
/** Wszystkie przejazdy, także z innych miejsc startu. */
export const allLegs = (trip: YearTrip) => [...trip.legs, ...trip.starts.flatMap((start) => start.legs)];

/** Przejazdy z innych miejsc startu, które dzieją się razem z `leg`: dojazdy do tego samego postoju albo powroty z niego. */
export function joiningLegs(trip: YearTrip, leg: YearLeg): YearLeg[] {
  const main = trip.legs.filter((each) => !each.track);
  const same = (a: Place, b: Place) => a.lat === b.lat && a.lng === b.lng;
  const others = trip.starts.flatMap((start) => start.legs.map((each) => ({ each, out: same(each.from, start.place) })));
  if (leg.id === main[0]?.id) return others.filter(({ each, out }) => out && same(each.to, leg.to)).map(({ each }) => each);
  if (leg.id === main.at(-1)?.id) return others.filter(({ each, out }) => !out && same(each.from, leg.from)).map(({ each }) => each);
  return [];
}

export type YearStats = { trips: number; daysAway: number; nights: number; km: number; flightKm: number; flights: number; countries: string[]; newCountries: string[]; photos: number; earth: number; ascentM: number; walkKm: number };

export function yearStats(data: YearData): YearStats {
  const [from, to] = [dayNumber(`${data.year}-01-01`), dayNumber(`${data.year}-12-31`)];
  const away = new Set<number>();
  let nights = 0;
  for (const trip of data.trips) {
    for (let day = Math.max(dayNumber(trip.start), from); day <= Math.min(dayNumber(trip.end), to); day += 1) away.add(day);
    nights += tripDays(trip) - 1;
  }
  const legs = data.trips.flatMap((trip) => trip.legs);
  const km = Math.round(sum(data.trips.map(legKm)));
  const countries = [...new Set(data.trips.flatMap(tripCountries))].filter((code) => code !== data.home.country);
  const flights = legs.filter((leg) => leg.mode === 'flight');
  return {
    trips: data.trips.length,
    daysAway: away.size,
    nights,
    km,
    flightKm: Math.round(sum(flights.map((leg) => leg.km))),
    flights: flights.length,
    countries,
    newCountries: countries.filter((code) => !data.knownCountries.includes(code)),
    photos: sum(data.trips.map((trip) => trip.photos.length)),
    earth: Math.round((km / EARTH_KM) * 10) / 10,
    ascentM: Math.round(sum(legs.map((leg) => leg.ascentM ?? 0))),
    walkKm: Math.round(sum(legs.filter((leg) => leg.track).map((leg) => leg.km))),
  };
}

/** Nagrody roku: tylko te, które da się policzyć i które mają sens przy kilku wyjazdach. */
export function yearAwards(data: YearData): { key: string; label: string; title: string; detail: string; tripId: string }[] {
  if (data.trips.length < 2) return [];
  const best = (value: (trip: YearTrip) => number) => [...data.trips].sort((a, b) => value(b) - value(a))[0]!;
  const out: { key: string; label: string; title: string; detail: string; tripId: string }[] = [];
  const far = (trip: YearTrip) => distanceKm(data.home, mainStop(trip, data.home));
  const add = (key: string, label: string, trip: YearTrip, detail: string) => out.push({ key, label, title: trip.title, detail, tripId: trip.id });
  add('far', 'Najdalej', best(far), `${formatNumber(Math.round(far(best(far))))} km od domu w linii prostej`);
  add('long', 'Najdłużej', best(tripDays), counted(tripDays(best(tripDays)), 'dzień', 'dni', 'dni'));
  const climb = (trip: YearTrip) => sum(trip.legs.map((leg) => leg.ascentM ?? 0));
  if (climb(best(climb)) > 0) add('climb', 'Najwięcej podejść', best(climb), `${formatNumber(Math.round(climb(best(climb))))} m w górę`);
  const shots = data.trips.flatMap((trip) => trip.photos.map((photo) => ({ day: photo.local.slice(0, 10), trip })));
  const perDay = Map.groupBy(shots, (shot) => shot.day);
  const top = [...perDay.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  if (top && top[1].length >= 10) add('shots', 'Najwięcej zdjęć jednego dnia', top[1][0]!.trip, `${counted(top[1].length, 'zdjęcie', 'zdjęcia', 'zdjęć')}, ${dayMonth(top[0])}`);
  return out;
}

/** Fakty policzone z potwierdzonych danych roku; do nich dochodzą notatki, pogoda i opisy zdjęć zapisane osobno. */
export function computedFacts(data: YearData): NewFact[] {
  const stats = yearStats(data);
  const facts: NewFact[] = [];
  const year = (key: string, text: string, value?: number, unit?: string) => facts.push({ key: `rok:${key}`, text, source: 'computed', ...(value === undefined ? {} : { value }), ...(unit ? { unit } : {}) });
  year('wyjazdy', `W roku ${data.year} ${stats.trips === 1 ? 'był' : 'było'} ${counted(stats.trips, 'wyjazd', 'wyjazdy', 'wyjazdów')}.`, stats.trips);
  year('dni', `Poza domem: ${counted(stats.daysAway, 'dzień', 'dni', 'dni')}.`, stats.daysAway, 'dni');
  year('noce', `Noclegi poza domem: ${counted(stats.nights, 'noc', 'noce', 'nocy')}.`, stats.nights);
  if (stats.km > 0) {
    year('km', `Trasa wszystkich wyjazdów: ${formatNumber(stats.km)} km.`, stats.km, 'km');
    if (stats.earth >= 0.1) year('ziemia', `To ${formatNumber(stats.earth, 1)} obwodu Ziemi.`, stats.earth);
  }
  if (stats.flights > 0) year('loty', `${counted(stats.flights, 'lot', 'loty', 'lotów')}, razem ${formatNumber(stats.flightKm)} km w powietrzu.`, stats.flightKm, 'km');
  if (stats.countries.length > 0) year('kraje', `Odwiedzone kraje (${stats.countries.length}): ${stats.countries.map(countryName).join(', ')}.`, stats.countries.length);
  if (stats.newCountries.length > 0 && data.knownCountries.length > 0) year('nowe', `Pierwszy raz: ${stats.newCountries.map(countryName).join(', ')}.`, stats.newCountries.length);
  if (stats.walkKm > 0) year('pieszo', `Trasy ze śladów GPX: ${formatNumber(stats.walkKm)} km${stats.ascentM > 0 ? ` i ${formatNumber(stats.ascentM)} m podejść` : ''}.`, stats.walkKm, 'km');
  for (const award of yearAwards(data)) year(`nagroda:${award.key}`, `${award.label}: ${award.title}, ${award.detail}.`);

  for (const trip of data.trips) {
    const days = tripDays(trip);
    const add = (key: string, text: string, value?: number, unit?: string) => facts.push({ key: `wyjazd:${trip.id}:${key}`, tripId: trip.id, text, source: 'computed', ...(value === undefined ? {} : { value }), ...(unit ? { unit } : {}) });
    add('termin', `${trip.title}: ${dateRange(trip.start, trip.end)} ${trip.end.slice(0, 4)}, ${counted(days, 'dzień', 'dni', 'dni')}.`, days, 'dni');
    if (trip.stops.length > 0) add('miejsca', `Miejsca: ${[...new Set(trip.stops.map((stop) => (stop.country ? `${stop.name} (${countryName(stop.country)})` : stop.name)))].join(', ')}.`);
    const out = outboundLeg(trip);
    if (out) add('dojazd', `Dojazd: ${out.from.name} – ${out.to.name}, ${MODE_BY[out.mode]}, ${formatNumber(out.km)} km.`, out.km, 'km');
    for (const start of trip.starts) {
      const way = start.legs[0];
      if (way) add(`start:${start.id}`, `Inne miejsce startu${start.people.length > 0 ? ` (${start.people.join(', ')})` : ''}: ${way.from.name} – ${way.to.name}, ${MODE_BY[way.mode]}, ${formatNumber(way.km)} km.`, way.km, 'km');
    }
    const km = legKm(trip);
    if (km > 0) add('km', `Cała trasa wyjazdu: ${formatNumber(Math.round(km))} km.`, Math.round(km), 'km');
    if (trip.people.length > 0) add('ludzie', `Uczestnicy: ${trip.people.join(', ')}.`);
    for (const leg of trip.legs.filter((each) => each.track)) add(`slad:${leg.id}`, `Trasa „${leg.name ?? 'bez nazwy'}”: ${formatNumber(leg.km, 1)} km${leg.ascentM ? `, ${formatNumber(leg.ascentM)} m podejść` : ''}.`, leg.km, 'km');
  }
  return facts;
}

/** Rok zawężony do wyjazdów wybranych do filmu; `null` = wszystkie. */
export const onlyTrips = (data: YearData, ids: readonly string[] | null | undefined): YearData => (ids ? { ...data, trips: data.trips.filter((trip) => ids.includes(trip.id)) } : data);

/** Fakty zgodne z wyjazdami z `data`: cudze odpadają, a liczby roku liczą się od nowa pod tymi samymi `id`. */
export function factsOf(facts: readonly Fact[], data: YearData): Fact[] {
  const trips = new Set(data.trips.map((trip) => trip.id));
  const year = new Map(computedFacts(data).filter((fact) => fact.tripId === undefined).map((fact) => [fact.key, fact]));
  return facts.flatMap((fact) => {
    if (fact.tripId !== undefined) return trips.has(fact.tripId) ? [fact] : [];
    if (fact.source !== 'computed') return [fact];
    const now = year.get(fact.key);
    return now ? [{ ...now, id: fact.id, state: fact.state }] : [];
  });
}

export const MODE_BY: Record<TravelMode, string> = { flight: 'samolotem', car: 'samochodem', train: 'pociągiem', bus: 'autobusem', ferry: 'promem', bike: 'rowerem', walk: 'pieszo' };

/** Waga wyjazdu w filmie: ręczna albo z długości, odległości, liczby zdjęć i oceny. */
export function tripWeight(trip: YearTrip, home: Place): number {
  if (trip.weight !== undefined && trip.weight > 0) return trip.weight;
  const far = distanceKm(home, mainStop(trip, home));
  return Math.sqrt(tripDays(trip)) + Math.log2(1 + far / 200) + Math.min(Math.sqrt(trip.photos.length) / 3, 3) + (trip.rating ?? 3) * 0.7;
}

/** `count` zdjęć równo z całego wyjazdu, w każdym przedziale czasu najlepsze. */
export function pickPhotos(photos: readonly YearPhoto[], count: number): YearPhoto[] {
  const sorted = [...photos].sort((a, b) => a.local.localeCompare(b.local));
  if (sorted.length <= count) return sorted;
  return Array.from({ length: count }, (_, i) => sorted.slice(Math.floor((i * sorted.length) / count), Math.floor(((i + 1) * sorted.length) / count)).reduce((best, photo) => (photo.score > best.score ? photo : best)));
}

