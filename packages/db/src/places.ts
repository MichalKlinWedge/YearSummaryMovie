import { distanceKm, type Point } from '@film/core';
import { createRequire } from 'node:module';

/**
 * Nazwy miejscowości i strefy czasowe bez internetu (GeoNames, miasta od 1000 mieszkańców), żeby współrzędne
 * zdjęć nie wychodziły z komputera.
 */

type City = { name: string; country: string; featureCode: string; population: number; loc: { coordinates: [number, number] } };
export type FoundCity = Point & { name: string; country: string; population: number };

/** Polskie nazwy; GeoNames podaje miejscowe albo angielskie. */
const POLISH: Record<string, string> = {
  'MA:Marrakesh': 'Marrakesz', 'MA:Fes': 'Fez', 'MA:Agadir': 'Agadir', 'CZ:Prague': 'Praga', 'CZ:Brno': 'Brno', 'AT:Vienna': 'Wiedeń', 'AT:Salzburg': 'Salzburg', 'DE:Berlin': 'Berlin', 'DE:Munich': 'Monachium', 'DE:Köln': 'Kolonia', 'DE:Dresden': 'Drezno', 'DE:Leipzig': 'Lipsk', 'DE:Hamburg': 'Hamburg', 'DE:Nürnberg': 'Norymberga', 'DE:Frankfurt am Main': 'Frankfurt nad Menem',
  'IT:Rome': 'Rzym', 'IT:Milan': 'Mediolan', 'IT:Venice': 'Wenecja', 'IT:Florence': 'Florencja', 'IT:Naples': 'Neapol', 'IT:Turin': 'Turyn', 'IT:Genoa': 'Genua', 'IT:Bologna': 'Bolonia', 'IT:Verona': 'Werona', 'IT:Pisa': 'Piza', 'IT:Padova': 'Padwa', 'FR:Paris': 'Paryż', 'FR:Nice': 'Nicea', 'FR:Marseille': 'Marsylia', 'FR:Strasbourg': 'Strasburg', 'FR:Lyon': 'Lyon',
  'ES:Sevilla': 'Sewilla', 'ES:Seville': 'Sewilla', 'ES:Valencia': 'Walencja', 'ES:Córdoba': 'Kordoba', 'ES:Granada': 'Grenada', 'ES:Madrid': 'Madryt', 'PT:Lisbon': 'Lizbona', 'PT:Porto': 'Porto', 'GB:London': 'Londyn', 'GB:Edinburgh': 'Edynburg', 'IE:Dublin': 'Dublin', 'BE:Brussels': 'Bruksela', 'BE:Antwerpen': 'Antwerpia', 'BE:Gent': 'Gandawa', 'BE:Brugge': 'Brugia', 'NL:Amsterdam': 'Amsterdam', 'NL:The Hague': 'Haga', 'CH:Zürich': 'Zurych', 'CH:Geneva': 'Genewa', 'CH:Bern': 'Berno', 'CH:Basel': 'Bazylea', 'LU:Luxembourg': 'Luksemburg',
  'DK:Copenhagen': 'Kopenhaga', 'SE:Stockholm': 'Sztokholm', 'SE:Göteborg': 'Göteborg', 'NO:Oslo': 'Oslo', 'FI:Helsinki': 'Helsinki', 'IS:Reykjavík': 'Reykjavik', 'EE:Tallinn': 'Tallinn', 'LV:Riga': 'Ryga', 'LT:Vilnius': 'Wilno', 'LT:Kaunas': 'Kowno', 'UA:Lviv': 'Lwów', 'UA:Kyiv': 'Kijów', 'HU:Budapest': 'Budapeszt', 'SK:Bratislava': 'Bratysława', 'SK:Košice': 'Koszyce', 'SI:Ljubljana': 'Lublana', 'HR:Zagreb': 'Zagrzeb', 'RS:Belgrade': 'Belgrad', 'RO:Bucharest': 'Bukareszt', 'BG:Sofia': 'Sofia', 'BA:Sarajevo': 'Sarajewo', 'MK:Skopje': 'Skopje',
  'GR:Athens': 'Ateny', 'GR:Thessaloníki': 'Saloniki', 'GR:Thessaloniki': 'Saloniki', 'GR:Irákleion': 'Heraklion', 'TR:Istanbul': 'Stambuł', 'TR:Antalya': 'Antalya', 'IL:Jerusalem': 'Jerozolima', 'IL:Tel Aviv': 'Tel Awiw', 'EG:Cairo': 'Kair', 'EG:Hurghada': 'Hurghada', 'GE:Tbilisi': 'Tbilisi', 'GE:K\'ut\'aisi': 'Kutaisi', 'AM:Yerevan': 'Erywań', 'AE:Dubai': 'Dubaj', 'AE:Abu Dhabi': 'Abu Zabi', 'JP:Tokyo': 'Tokio', 'JP:Kyoto': 'Kioto', 'JP:Ōsaka': 'Osaka', 'CN:Beijing': 'Pekin', 'CN:Shanghai': 'Szanghaj', 'TH:Bangkok': 'Bangkok', 'VN:Hanoi': 'Hanoi', 'KR:Seoul': 'Seul', 'SG:Singapore': 'Singapur', 'US:New York City': 'Nowy Jork', 'CU:Havana': 'Hawana', 'MX:Mexico City': 'Meksyk',
};

const load = createRequire(import.meta.url);
let cities: FoundCity[] | null = null;
/** Komórki 1° × 1°, żeby nie liczyć odległości do 130 tysięcy miast. */
let grid: Map<string, FoundCity[]> | null = null;
const cell = (lat: number, lng: number) => `${Math.floor(lat)}:${((Math.floor(lng) + 540) % 360) - 180}`;

function all(): { cities: FoundCity[]; grid: Map<string, FoundCity[]> } {
  if (cities && grid) return { cities, grid };
  // Dzielnice (PPLX) i opuszczone osady odpadają: „Barcelona”, a nie „el Raval”.
  cities = (load('all-the-cities') as City[]).filter((city) => !['PPLX', 'PPLQ', 'PPLH', 'PPLW'].includes(city.featureCode)).map((city) => ({ name: POLISH[`${city.country}:${city.name}`] ?? city.name, country: city.country, population: city.population, lng: city.loc.coordinates[0], lat: city.loc.coordinates[1] }));
  grid = new Map();
  for (const city of cities) {
    const key = cell(city.lat, city.lng);
    const list = grid.get(key);
    if (list) list.push(city);
    else grid.set(key, [city]);
  }
  return { cities, grid };
}

/** Miejscowość dla punktu: blisko i raczej większa niż przysiółek obok. */
export function cityNear(at: Point, maxKm = 40): FoundCity | null {
  const near = all().grid;
  let best: FoundCity | null = null;
  let cost = Infinity;
  for (let dLat = -1; dLat <= 1; dLat += 1) for (let dLng = -1; dLng <= 1; dLng += 1) for (const city of near.get(cell(at.lat + dLat, at.lng + dLng)) ?? []) {
    const km = distanceKm(at, city);
    const value = Math.max(km, 1) / Math.max(city.population, 500) ** 0.25;
    if (km <= maxKm && value < cost) [best, cost] = [city, value];
  }
  return best;
}

const plain = (text: string) => text.toLocaleLowerCase('pl').replaceAll('ł', 'l').normalize('NFD').replace(/\p{Diacritic}/gu, '');
let index: { key: string; city: FoundCity }[] | null = null;
export function searchCities(query: string, limit = 8): FoundCity[] {
  const wanted = plain(query.trim());
  if (wanted.length < 2) return [];
  index ??= all().cities.map((city) => ({ key: plain(city.name), city })).sort((a, b) => b.city.population - a.city.population);
  const exact = index.filter((each) => each.key === wanted);
  const starts = index.filter((each) => each.key !== wanted && each.key.startsWith(wanted));
  return [...exact, ...starts].slice(0, limit).map((each) => each.city);
}

export function zoneAt(at: Point): string {
  return (load('@photostructure/tz-lookup') as (lat: number, lng: number) => string)(at.lat, at.lng);
}

/** Data i godzina na miejscu (`YYYY-MM-DDTHH:mm:ss`). */
export function localTime(at: number, zone: string): string {
  return new Date(at).toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T');
}
/** Chwila dla godziny na ścianie w danej strefie; dwa przybliżenia wystarczą przy zmianie czasu. */
export function utcTime(local: string, zone: string): number {
  const wall = Date.parse(`${local}Z`);
  let at = wall;
  for (let i = 0; i < 2; i += 1) at += wall - Date.parse(`${localTime(at, zone)}Z`);
  return at;
}
