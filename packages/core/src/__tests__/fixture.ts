import { arcLine, distanceKm, type LngLat } from '../geo.ts';
import type { Place, TravelMode } from '../film.ts';
import type { TripKind, YearData, YearTrip } from '../year.ts';

/** Zmyślony rok do testów: sześć wyjazdów z Wrocławia. */
const home: Place = { name: 'Wrocław', lat: 51.11, lng: 17.03, country: 'PL' };

function trip(id: string, title: string, start: string, end: string, kind: TripKind, mode: TravelMode, to: Place, photos: number, extra: Partial<YearTrip> = {}): YearTrip {
  const km = Math.round(distanceKm(home, to));
  return {
    id, title, start, end, kind, people: ['Ala', 'Olek'], starts: [], notes: [], clips: [],
    stops: [{ ...to, id: `${id}-s1` }],
    legs: [
      { id: `${id}-out`, mode, km, from: home, to, date: start, track: false },
      { id: `${id}-back`, mode, km, from: to, to: home, date: end, track: false },
    ],
    photos: Array.from({ length: photos }, (_, i) => ({ id: `${id}-f${i}`, url: `/${id}/${i}.jpg`, width: 1600, height: 1200, local: `${i < photos / 2 ? start : end}T${String(8 + (i % 12)).padStart(2, '0')}:00:00`, score: ((i * 37) % 100) / 100 })),
    ...extra,
  };
}

const track = arcLine({ lat: 49.23, lng: 19.98 }, { lat: 49.18, lng: 20.09 }, 30).map(([lng, lat], i): LngLat => [lng + Math.sin(i) * 0.002, lat]);

export const sample: YearData = {
  year: 2026, title: 'Nasz rok 2026', home, knownCountries: ['PL', 'CZ'], next: [{ title: 'Gruzja', when: 'maj 2027' }],
  trips: [
    trip('narty', 'Szczyrk', '2026-01-17', '2026-01-24', 'zima', 'car', { name: 'Szczyrk', lat: 49.72, lng: 19.03, country: 'PL' }, 12),
    trip('maroko', 'Maroko', '2026-04-28', '2026-05-06', 'miasto', 'flight', { name: 'Marrakesz', lat: 31.63, lng: -7.99, country: 'MA' }, 40, { rating: 5 }),
    trip('praga', 'Praga', '2026-06-04', '2026-06-06', 'miasto', 'train', { name: 'Praga', lat: 50.08, lng: 14.43, country: 'CZ' }, 9),
    trip('baltyk', 'Hel', '2026-07-10', '2026-07-18', 'morze', 'car', { name: 'Hel', lat: 54.61, lng: 18.8, country: 'PL' }, 22, { rating: 4 }),
    trip('tatry', 'Tatry', '2026-09-11', '2026-09-13', 'gory', 'car', { name: 'Zakopane', lat: 49.3, lng: 19.95, country: 'PL' }, 15, { rating: 5 }),
    trip('barcelona', 'Barcelona', '2026-10-22', '2026-10-26', 'miasto', 'flight', { name: 'Barcelona', lat: 41.39, lng: 2.17, country: 'ES' }, 18),
  ],
};
sample.trips[4]!.legs.push({ id: 'tatry-szlak', mode: 'walk', km: 14.2, ascentM: 890, from: sample.trips[4]!.stops[0]!, to: sample.trips[4]!.stops[0]!, name: 'Dolina Pięciu Stawów', line: track, track: true, profile: Array.from({ length: 40 }, (_, i) => ({ km: i * 0.36, ele: Math.round(1000 + 700 * Math.sin((i / 39) * Math.PI)) })) });
