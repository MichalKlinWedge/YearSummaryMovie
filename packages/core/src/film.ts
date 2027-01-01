import { THEMES, TRAVEL_MODES } from './enums.ts';
import type { LngLat, Point } from './geo.ts';

export { THEMES, TRAVEL_MODES };

/**
 * Film gotowy do pokazania: sceny z policzonym obrazem i czasem. Podgląd w przeglądarce i render dostają te same dane
 * (`FilmProps`), więc plik wygląda tak jak podgląd.
 */

export type TravelMode = (typeof TRAVEL_MODES)[number];
export const TRAVEL_LABEL: Record<TravelMode, string> = { flight: 'samolot', car: 'samochód', train: 'pociąg', bus: 'autobus', ferry: 'prom', bike: 'rower', walk: 'pieszo' };

/** `code`: kod lotniska na kartę pokładową. */
export type Place = Point & { name: string; country?: string; code?: string };
export type FilmImage = { id: string; url: string; width: number; height: number; caption?: string };
export type FilmStat = { label: string; value: number; unit?: string; decimals?: number };

export const PHOTO_LAYOUTS = ['kenburns', 'collage', 'polaroids'] as const;
export type PhotoLayout = (typeof PHOTO_LAYOUTS)[number];

export type BeatCut = { ms: number; effect: 'punch' | 'pan-left' | 'zoom' | 'pan-right' | 'tilt'; caption?: string } & (
  | { kind: 'photo'; image: FilmImage }
  | { kind: 'text'; heading: string; sub?: string }
  | { kind: 'map'; from: Place; to: Place; mode: TravelMode }
);

export type FilmView =
  | { type: 'title'; heading: string; sub: string; images: FilmImage[] }
  | { type: 'chapter'; heading: string; sub?: string }
  | { type: 'travel'; mode: TravelMode; from: Place; to: Place; km: number; date?: string; line?: LngLat[]; pass?: boolean; /** Przejazdy reszty grupy z innych miejsc startu, w tym samym czasie. */ joins?: { mode: TravelMode; from: Place; to: Place }[] }
  | { type: 'card'; heading: string; sub: string; people: string[]; stats: FilmStat[]; image?: FilmImage; rank?: number; stamp?: string }
  | { type: 'photos'; layout: PhotoLayout; images: FilmImage[]; heading?: string; at?: Place }
  | { type: 'track'; heading: string; line: LngLat[]; km: number; ascentM?: number; profile?: { km: number; ele: number }[] }
  | { type: 'stats'; heading: string; items: FilmStat[] }
  | { type: 'calendar'; year: number; spans: { from: string; to: string; title: string }[]; daysAway: number }
  | { type: 'star'; heading: string; home: Place; trips: (Place & { mode: TravelMode })[] }
  | { type: 'countries'; heading: string; items: { code: string; name: string; isNew: boolean }[] }
  | { type: 'awards'; heading: string; items: { label: string; title: string; detail: string; image?: FilmImage }[] }
  | { type: 'earth'; km: number }
  | { type: 'months'; year: number; items: { month: string; image: FilmImage }[] }
  | { type: 'mosaic'; text: string; images: FilmImage[] }
  | { type: 'clip'; url: string; startS: number; lengthS: number; heading?: string }
  | { type: 'about'; heading: string; sub?: string; image?: FilmImage }
  | { type: 'next'; heading: string; items: { title: string; when: string }[] }
  | { type: 'beat'; cuts: BeatCut[] }
  | { type: 'outro'; heading: string; sub: string; credits: string[] };

export type ViewType = FilmView['type'];

export type FilmScene = { key: string; view: FilmView; text: string; ms: number; audio?: { url: string; ms: number } };

export type ThemeName = (typeof THEMES)[number];
export const THEME_LABEL: Record<ThemeName, string> = { atlas: 'Atlas (papier i terakota)', noc: 'Noc (granat i światła)', ocean: 'Ocean (błękit i koral)', retro: 'Retro (pocztówka)' };

export type FilmFormat = '16:9' | '9:16';
export const FRAME: Record<FilmFormat, { width: number; height: number }> = { '16:9': { width: 1920, height: 1080 }, '9:16': { width: 1080, height: 1920 } };
export const FPS = 30;

export type FilmMusic = { url: string; volume: number; skipS: number };

export type FilmProps = {
  scenes: FilmScene[];
  theme: ThemeName;
  format: FilmFormat;
  subtitles: boolean;
  /** Skąd mapa bierze kafle: OpenFreeMap albo pamięć kafli workera. */
  mapBase: string;
  music?: FilmMusic;
};

export const MAP_BASE = 'https://tiles.openfreemap.org';
export const MAP_CREDIT = '© OpenStreetMap · OpenMapTiles · OpenFreeMap';

/** Cisza przed lektorem i po nim. */
export const LEAD_MS = 600;
export const TAIL_MS = 800;
const READ_CHARS_PER_S = 15;

/** Czas czytania tekstu bez nagrania (ok. 15 znaków na sekundę). */
export const readingMs = (text: string): number => (text.trim() === '' ? 0 : Math.max(2_500, Math.round((text.trim().length / READ_CHARS_PER_S) * 1000)));

/** Najkrótszy czas, w którym widać całą animację sceny. */
export function viewMs(view: FilmView): number {
  switch (view.type) {
    case 'title': return 5_000;
    case 'chapter': return 2_800;
    case 'travel': return view.mode === 'flight' ? 8_500 : 6_500;
    case 'card': return 4_500;
    case 'photos': return view.layout === 'collage' ? 5_000 : view.layout === 'polaroids' ? 2_000 + view.images.length * 900 : Math.max(3_000, view.images.length * 2_600);
    case 'track': return 7_000;
    case 'stats': return 2_500 + view.items.length * 900;
    case 'calendar': return 6_500;
    case 'star': return 7_000;
    case 'countries': return 4_000 + Math.min(view.items.length, 8) * 500;
    case 'awards': return 1_000 + view.items.length * 2_600;
    case 'earth': return 6_000;
    case 'months': return Math.max(view.items.length, 1) * 1_000;
    case 'mosaic': return 6_000;
    case 'clip': return Math.round(view.lengthS * 1000);
    case 'about': return 5_000;
    case 'next': return 2_500 + view.items.length * 1_200;
    case 'beat': return view.cuts.reduce((sum, cut) => sum + cut.ms, 0);
    case 'outro': return 5_000;
  }
}

/** Czas sceny: animacja albo lektor z ciszą po bokach, co dłuższe. */
export function sceneMs(view: FilmView, text: string, audioMs?: number): number {
  const voice = audioMs ?? readingMs(text);
  if (view.type === 'beat') return viewMs(view);
  return Math.max(viewMs(view), voice === 0 ? 0 : LEAD_MS + voice + TAIL_MS);
}

export const framesOf = (ms: number): number => Math.max(1, Math.round((ms / 1000) * FPS));
export const filmFrames = (scenes: readonly Pick<FilmScene, 'ms'>[]): number => scenes.reduce((sum, scene) => sum + framesOf(scene.ms), 0);

/** Napisy: zdania sceny z czasem według długości, liczonym od początku mowy. */
export function subtitleLines(text: string, voiceMs: number): { text: string; from: number; to: number }[] {
  const parts = (text.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]*\s*/g) ?? []).flatMap((part) => splitLong(part.trim())).filter((part) => part !== '');
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  let at = 0;
  return parts.map((part) => {
    const from = at;
    at += (part.length / total) * voiceMs;
    return { text: part, from, to: at };
  });
}

/** Zbyt długie zdanie dzielimy na dwa wiersze napisów, najlepiej po przecinku. */
function splitLong(text: string, limit = 110): string[] {
  if (text.length <= limit) return [text];
  const middle = text.length / 2;
  const cuts = [...text.matchAll(/[,;–] |\s/g)].map((match) => ({ at: match.index + match[0].length, cost: Math.abs(match.index - middle) - (match[0].trim() === '' ? 0 : 25) }));
  const best = cuts.sort((a, b) => a.cost - b.cost)[0];
  return best === undefined ? [text] : [...splitLong(text.slice(0, best.at).trim(), limit), ...splitLong(text.slice(best.at).trim(), limit)];
}
