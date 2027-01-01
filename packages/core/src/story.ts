import { z } from 'zod';

import { nearestAirport } from './airports.ts';
import { type FilmImage, type FilmStat, type FilmView, PHOTO_LAYOUTS, type Place, type ViewType } from './film.ts';
import { countryName, counted, dateRange, dayMonth, MONTHS, monthOf } from './text.ts';
import { allLegs, type Fact, joiningLegs, legKm, mainStop, MODE_BY, outboundLeg, pickPhotos, tripCountries, tripDays, yearAwards, type YearData, type YearLeg, type YearPhoto, yearStats, type YearTrip } from './year.ts';

/**
 * Scenariusz: lista scen zapisana w bazie. Scena trzyma typ, wyjazd, wybory użytkownika (`params`) i tekst lektora;
 * obraz (`FilmView`) liczy `sceneView` z danych roku.
 */

export const SceneParams = z.object({
  heading: z.string().max(120).optional(),
  sub: z.string().max(200).optional(),
  photoIds: z.array(z.string()).max(40).optional(),
  layout: z.enum(PHOTO_LAYOUTS).optional(),
  legId: z.string().optional(),
  clipId: z.string().optional(),
  startS: z.number().min(0).optional(),
  lengthS: z.number().min(1).max(30).optional(),
  pass: z.boolean().optional(),
  rank: z.number().int().positive().optional(),
  /** Short: długość i tempo cięć. */
  bpm: z.number().min(60).max(200).optional(),
  captions: z.record(z.string(), z.string().max(60)).optional(),
});
export type SceneParams = z.infer<typeof SceneParams>;

export const SCENE_TYPES = ['title', 'chapter', 'travel', 'card', 'photos', 'track', 'clip', 'stats', 'calendar', 'star', 'countries', 'awards', 'earth', 'months', 'mosaic', 'about', 'next', 'beat', 'outro'] as const satisfies readonly ViewType[];
export const SCENE_LABEL: Record<ViewType, string> = {
  title: 'Tytuł', chapter: 'Rozdział', travel: 'Podróż na mapie', card: 'Plansza wyjazdu', photos: 'Zdjęcia', track: 'Trasa GPX', clip: 'Klip wideo', stats: 'Liczby roku', calendar: 'Kalendarz',
  star: 'Wszystkie trasy z domu', countries: 'Kraje i pieczątki', awards: 'Nagrody roku', earth: 'Dookoła Ziemi', months: 'Rok w 12 sekund', mosaic: 'Mozaika', about: 'O miejscu', next: 'Za rok', beat: 'Short w rytm muzyki', outro: 'Zakończenie',
};
/** Sceny, które potrzebują wyjazdu. */
export const TRIP_SCENES: ReadonlySet<ViewType> = new Set(['travel', 'card', 'photos', 'track', 'clip', 'about']);

export type StoryScene = { key: string; type: ViewType; tripId?: string; params: SceneParams; text: string; locked: boolean; factIds: string[] };
export type Draft = Omit<StoryScene, 'key' | 'text' | 'locked' | 'factIds'>;

const image = ({ id, url, width, height, caption }: YearPhoto): FilmImage => ({ id, url, width, height, ...(caption ? { caption } : {}) });
const allPhotos = (data: YearData) => data.trips.flatMap((trip) => trip.photos);

/** Zdjęcia sceny: wybrane ręcznie (w tej kolejności), a bez wyboru najlepsze z puli. */
function photosOf(scene: Pick<StoryScene, 'params'>, pool: readonly YearPhoto[], everything: readonly YearPhoto[], count: number): FilmImage[] {
  const chosen = scene.params.photoIds;
  if (chosen === undefined) return pickPhotos(pool, count).map(image);
  const byId = new Map(everything.map((photo) => [photo.id, photo]));
  return chosen.flatMap((id) => (byId.has(id) ? [image(byId.get(id)!)] : []));
}

const withCode = (place: Place): Place => {
  const code = nearestAirport(place)?.code;
  return code ? { ...place, code } : place;
};

export function tripStats(trip: YearTrip): FilmStat[] {
  const days = tripDays(trip);
  const km = Math.round(legKm(trip));
  const climb = Math.round(trip.legs.reduce((sum, leg) => sum + (leg.ascentM ?? 0), 0));
  return [
    { label: days === 1 ? 'dzień' : 'dni', value: days },
    ...(km > 0 ? [{ label: 'w trasie', value: km, unit: 'km' }] : []),
    ...(climb > 0 ? [{ label: 'podejść', value: climb, unit: 'm' }] : []),
    ...(trip.stops.length > 1 ? [{ label: trip.stops.length < 5 ? 'miejsca' : 'miejsc', value: trip.stops.length }] : []),
  ].slice(0, 4);
}

/** Obraz sceny albo `null`, gdy brakuje danych (np. usunięty wyjazd): taka scena wypada z filmu. */
export function sceneView(scene: Pick<StoryScene, 'type' | 'tripId' | 'params'>, data: YearData): FilmView | null {
  const { params } = scene;
  const trip = data.trips.find((each) => each.id === scene.tripId);
  if (TRIP_SCENES.has(scene.type) && trip === undefined) return null;
  const everything = allPhotos(data);
  const stats = yearStats(data);
  const leg = (track: boolean): YearLeg | undefined => (trip && allLegs(trip).find((each) => each.id === params.legId)) ?? (track ? trip?.legs.find((each) => each.track) : trip && outboundLeg(trip));

  switch (scene.type) {
    case 'title':
      return { type: 'title', heading: params.heading ?? data.title, sub: params.sub ?? `${counted(stats.trips, 'wyjazd', 'wyjazdy', 'wyjazdów')} · ${counted(stats.daysAway, 'dzień', 'dni', 'dni')} poza domem`, images: photosOf(scene, everything, everything, 9) };
    case 'chapter':
      return { type: 'chapter', heading: params.heading ?? 'Rozdział', ...(params.sub ? { sub: params.sub } : {}) };
    case 'travel': {
      const used = leg(false);
      if (!used) return null;
      const flight = used.mode === 'flight';
      const joins = joiningLegs(trip!, used).map(({ mode, from, to }) => ({ mode, from, to }));
      return { type: 'travel', mode: used.mode, from: flight ? withCode(used.from) : used.from, to: flight ? withCode(used.to) : used.to, km: used.km, ...(used.date ? { date: dayMonth(used.date) } : {}), ...(used.line ? { line: used.line } : {}), pass: flight && params.pass === true, ...(joins.length > 0 ? { joins } : {}) };
    }
    case 'card': {
      const countries = tripCountries(trip!).filter((code) => stats.newCountries.includes(code) && data.knownCountries.length > 0);
      return { type: 'card', heading: params.heading ?? trip!.title, sub: params.sub ?? dateRange(trip!.start, trip!.end), people: trip!.people, stats: tripStats(trip!), ...optionalImage(photosOf(scene, trip!.photos, everything, 1)[0]), ...(params.rank ? { rank: params.rank } : {}), ...(countries[0] ? { stamp: countryName(countries[0]) } : {}) };
    }
    case 'photos': {
      const images = photosOf(scene, trip!.photos, everything, 5);
      return images.length === 0 ? null : { type: 'photos', layout: params.layout ?? 'kenburns', images, ...(params.heading ? { heading: params.heading } : {}), at: mainStop(trip!, data.home) };
    }
    case 'track': {
      const used = leg(true);
      return used?.line && used.line.length > 1 ? { type: 'track', heading: params.heading ?? used.name ?? trip!.title, line: used.line, km: used.km, ...(used.ascentM ? { ascentM: used.ascentM } : {}), ...(used.profile ? { profile: used.profile } : {}) } : null;
    }
    case 'clip': {
      const clip = trip!.clips.find((each) => each.id === params.clipId) ?? trip!.clips[0];
      if (!clip) return null;
      const lengthS = Math.min(params.lengthS ?? 5, clip.seconds);
      return { type: 'clip', url: clip.url, startS: Math.max(0, Math.min(params.startS ?? Math.max(0, (clip.seconds - lengthS) / 2), clip.seconds - lengthS)), lengthS, ...(params.heading ? { heading: params.heading } : {}) };
    }
    case 'stats': {
      const items: FilmStat[] = [
        { label: plain(stats.trips, 'wyjazd', 'wyjazdy', 'wyjazdów'), value: stats.trips },
        { label: 'dni poza domem', value: stats.daysAway },
        ...(stats.km > 0 ? [{ label: 'w drodze', value: stats.km, unit: 'km' }] : []),
        ...(stats.countries.length > 0 ? [{ label: plain(stats.countries.length, 'kraj', 'kraje', 'krajów'), value: stats.countries.length }] : []),
        ...(stats.flights > 0 ? [{ label: plain(stats.flights, 'lot', 'loty', 'lotów'), value: stats.flights }] : []),
        ...(stats.walkKm > 0 ? [{ label: 'na szlakach', value: stats.walkKm, unit: 'km' }] : []),
        ...(stats.photos > 0 ? [{ label: plain(stats.photos, 'zdjęcie', 'zdjęcia', 'zdjęć'), value: stats.photos }] : []),
      ];
      return { type: 'stats', heading: params.heading ?? 'Rok w liczbach', items: items.slice(0, 6) };
    }
    case 'calendar':
      return { type: 'calendar', year: data.year, daysAway: stats.daysAway, spans: data.trips.map((each) => ({ from: each.start, to: each.end, title: each.title })) };
    case 'star': {
      const trips = data.trips.flatMap((each) => (each.stops.length > 0 ? [{ ...mainStop(each, data.home), mode: outboundLeg(each)?.mode ?? ('car' as const) }] : []));
      return trips.length === 0 ? null : { type: 'star', heading: params.heading ?? 'Wszystkie drogi z domu', home: data.home, trips };
    }
    case 'countries':
      return stats.countries.length === 0 ? null : { type: 'countries', heading: params.heading ?? plain(stats.countries.length, 'Jeden kraj', 'Kraje', 'Kraje') + ` ${data.year}`, items: stats.countries.map((code) => ({ code, name: countryName(code), isNew: data.knownCountries.length > 0 && stats.newCountries.includes(code) })) };
    case 'awards': {
      const items = yearAwards(data).map(({ label, title, detail, tripId }) => ({ label, title, detail, ...optionalImage(photosOf({ params: {} }, data.trips.find((each) => each.id === tripId)!.photos, everything, 1)[0]) }));
      return items.length === 0 ? null : { type: 'awards', heading: params.heading ?? 'Nagrody roku', items };
    }
    case 'earth':
      return stats.km < 1000 ? null : { type: 'earth', km: stats.km };
    case 'months': {
      const items = MONTHS.flatMap((month, index) => {
        const best = pickPhotos(everything.filter((photo) => monthOf(photo.local) === index), 1)[0];
        return best ? [{ month, image: image(best) }] : [];
      });
      return items.length < 2 ? null : { type: 'months', year: data.year, items };
    }
    case 'mosaic': {
      const images = photosOf(scene, everything, everything, 120);
      return images.length < 12 ? null : { type: 'mosaic', text: params.heading ?? String(data.year), images };
    }
    case 'about':
      return { type: 'about', heading: params.heading ?? mainStop(trip!, data.home).name, ...(params.sub ? { sub: params.sub } : {}), ...optionalImage(photosOf(scene, trip!.photos, everything, 1)[0]) };
    case 'next':
      return data.next.length === 0 ? null : { type: 'next', heading: params.heading ?? `A w ${data.year + 1}?`, items: data.next.slice(0, 5) };
    case 'outro':
      return { type: 'outro', heading: params.heading ?? `Do zobaczenia w ${data.year + 1}`, sub: params.sub ?? '', credits: ['Mapy: OpenStreetMap, OpenMapTiles, OpenFreeMap, Natural Earth'] };
    // Cięcia shorta liczy `beatView`, bo zależą od długości i tempa.
    case 'beat':
      return null;
  }
}

/** Sceny, które da się dodać przy obecnych danych. `tripIds`: wyjazdy, do których scena pasuje, a `null` dla scen o całym roku. */
export function sceneChoices(data: YearData): { type: ViewType; tripIds: string[] | null }[] {
  return SCENE_TYPES.flatMap((type): { type: ViewType; tripIds: string[] | null }[] => {
    if (!TRIP_SCENES.has(type)) return sceneView({ type, params: {} }, data) ? [{ type, tripIds: null }] : [];
    const tripIds = data.trips.filter((trip) => sceneView({ type, tripId: trip.id, params: {} }, data)).map((trip) => trip.id);
    return tripIds.length > 0 ? [{ type, tripIds }] : [];
  });
}

const optionalImage = (found: FilmImage | undefined) => (found ? { image: found } : {});
const plain = (count: number, one: string, few: string, many: string) => counted(count, one, few, many).replace(/^[\d ,]+ /, '');

/** Fakty, z których wolno napisać tekst sceny: wyjazdu, a dla scen o całym roku — roku. Tylko potwierdzone. */
export function sceneFacts(scene: Pick<StoryScene, 'type' | 'tripId'>, facts: readonly Fact[]): Fact[] {
  const usable = facts.filter((fact) => fact.state === 'confirmed');
  if (scene.type === 'awards') return usable.filter((fact) => fact.key.startsWith('rok:nagroda:'));
  return scene.tripId === undefined ? usable.filter((fact) => fact.tripId === undefined) : usable.filter((fact) => fact.tripId === scene.tripId);
}

/** Tekst zastępczy z samych faktów, gdy nie ma klucza AI: krótko i bez odmiany nazw. */
export function plainNarration(scene: Pick<StoryScene, 'type' | 'tripId' | 'params'>, data: YearData): string {
  const trip = data.trips.find((each) => each.id === scene.tripId);
  const stats = yearStats(data);
  switch (scene.type) {
    case 'title': return `Rok ${data.year}. ${capital(counted(stats.trips, 'wyjazd', 'wyjazdy', 'wyjazdów'))} i ${counted(stats.daysAway, 'dzień', 'dni', 'dni')} poza domem.`;
    case 'travel': {
      const leg = trip && (allLegs(trip).find((each) => each.id === scene.params.legId) ?? outboundLeg(trip));
      return leg ? `Kierunek: ${leg.to.name}. ${capital(MODE_BY[leg.mode])}, ${counted(leg.km, 'kilometr', 'kilometry', 'kilometrów')}.` : '';
    }
    case 'card': return trip ? `${trip.title}. ${capital(dateRange(trip.start, trip.end).replace('–', ' do ').replace(/\s+/g, ' '))}.` : '';
    case 'stats': return `${capital(counted(stats.daysAway, 'dzień', 'dni', 'dni'))} poza domem i ${counted(stats.km, 'kilometr', 'kilometry', 'kilometrów')} w drodze.`;
    case 'countries': return `Odwiedzone kraje: ${stats.countries.map(countryName).join(', ')}.`;
    case 'outro': return 'To był dobry rok. Do zobaczenia w następnym.';
    default: return '';
  }
}

const capital = (text: string) => text.charAt(0).toLocaleUpperCase('pl') + text.slice(1);
