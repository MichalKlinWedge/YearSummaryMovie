import rows from './airports.json' with { type: 'json' };
import { distanceKm, type Point } from './geo.ts';

/** Lotniska z rozkładem lotów (OurAirports, domena publiczna). */
export type Airport = Point & { code: string; name: string; city: string; country: string; large: boolean };
const airports: Airport[] = (rows as [string, string, string, string, number, number, number][]).map(([code, name, city, country, lat, lng, large]) => ({ code, name, city, country, lat, lng, large: large === 1 }));

/** Najbliższe lotnisko; duże wygrywa z małym, gdy jest najwyżej 60 km dalej. */
export function nearestAirport(at: Point, maxKm = 150): Airport | null {
  let best: { airport: Airport; cost: number } | null = null;
  for (const airport of airports) {
    if (Math.abs(airport.lat - at.lat) > 3) continue;
    const km = distanceKm(airport, at);
    const cost = km + (airport.large ? 0 : 60);
    if (km <= maxKm && (best === null || cost < best.cost)) best = { airport, cost };
  }
  return best?.airport ?? null;
}
