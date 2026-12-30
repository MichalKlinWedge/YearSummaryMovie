import type { FilmFormat, ThemeName } from './film.ts';
import type { Draft } from './story.ts';
import { MONTHS, monthOf } from './text.ts';
import { distanceKm } from './geo.ts';
import { mainStop, outboundLeg, pickPhotos, TRIP_KIND_LABEL, TRIP_KINDS, tripWeight, type YearData, yearStats, type YearTrip } from './year.ts';

/**
 * Sposoby opowiedzenia roku. Każda koncepcja ma ocenę dopasowania (`fits`) i układa scenariusz (`storyboard`)
 * na zadaną długość. AI wybiera spośród nich i podaje, które wyjazdy wyróżnić; układ scen liczy zawsze kod.
 */

export const CONCEPTS = ['kronika', 'atlas', 'liczby', 'ranking', 'tematy', 'opowiesc'] as const;
export type ConceptId = (typeof CONCEPTS)[number];
export const CONCEPT_LABEL: Record<ConceptId, { name: string; about: string }> = {
  kronika: { name: 'Kronika', about: 'miesiąc po miesiącu, kalendarz się zapełnia' },
  atlas: { name: 'Atlas', about: 'kamera leci po globusie od miejsca do miejsca, dom jest węzłem' },
  liczby: { name: 'Rok w liczbach', about: 'szybkie plansze z rekordami i nagrodami' },
  ranking: { name: 'Ranking', about: 'odliczanie do najlepszego wyjazdu roku' },
  tematy: { name: 'Tematy', about: 'góry, morze, miasta: wyjazdy pogrupowane według rodzaju' },
  opowiesc: { name: 'Opowieść', about: 'najważniejsze wyprawy szeroko, reszta w skrócie' },
};

export const TONES = ['cieply', 'zartobliwy', 'reporterski'] as const;
export type Tone = (typeof TONES)[number];
export const TONE_LABEL: Record<Tone, string> = { cieply: 'ciepły, jak wspomnienie', zartobliwy: 'żartobliwy', reporterski: 'reporterski' };
export const FILM_LENGTHS = [60, 180, 300, 600] as const;

export type FilmOptions = { concept: ConceptId; lengthS: number; format: FilmFormat; theme: ThemeName; tone: Tone; highlights?: readonly string[] };
export type ConceptPick = { id: ConceptId; title: string; why: string; highlights: string[] };

/** Trzy najlepiej pasujące koncepcje z uzasadnieniem z liczb: propozycja bez AI i dane dla AI. */
export function conceptPicks(data: YearData, count = 3): ConceptPick[] {
  const { trips } = data;
  const months = new Set(trips.map((trip) => monthOf(trip.start))).size;
  const far = trips.filter((trip) => distanceKm(data.home, mainStop(trip, data.home)) > 700);
  const kinds = new Map(TRIP_KINDS.map((kind) => [kind, trips.filter((trip) => trip.kind === kind && kind !== 'inne').length]));
  const repeated = [...kinds.values()].filter((n) => n >= 2).length;
  const ranked = [...trips].sort((a, b) => tripWeight(b, data.home) - tripWeight(a, data.home));
  const weights = ranked.map((trip) => tripWeight(trip, data.home));
  const lead = weights.length > 1 ? weights[0]! / (weights.reduce((sum, weight) => sum + weight, 0) / weights.length) : 1.5;
  const rated = trips.filter((trip) => trip.rating !== undefined).length;
  const fewNotes = trips.filter((trip) => trip.notes.length > 0).length < trips.length / 2;
  const scores: [ConceptId, number, string][] = [
    ['kronika', 1.5 + months * 0.45, `Wyjazdy wypadły w ${months} ${months === 1 ? 'miesiącu' : 'różnych miesiącach'}, więc kalendarz dobrze poprowadzi opowieść.`],
    ['atlas', 1 + far.length * 1.1, `Dalekich wyjazdów (ponad 700 km od domu): ${far.length}. Loty na globusie zrobią wrażenie.`],
    ['liczby', 1.2 + (fewNotes ? 1.2 : 0) + Math.min(trips.length, 10) * 0.22, `Wyjazdów jest ${trips.length}, a notatek ${fewNotes ? 'mało' : 'dużo'}: liczby opowiedzą rok szybko.`],
    ['ranking', trips.length < 4 ? 0 : 1 + rated * 0.45 + Math.min(trips.length, 10) * 0.12, `Oceniłeś ${rated} z ${trips.length} wyjazdów, jest co odliczać.`],
    ['tematy', repeated < 2 ? 0 : 1.6 + repeated * 1.1, `Rodzaje wyjazdów się powtarzają (${[...kinds].filter(([, n]) => n >= 2).map(([kind]) => TRIP_KIND_LABEL[kind].toLowerCase()).join(', ')}).`],
    ['opowiesc', 1.3 + (lead - 1) * 3 + (trips.length <= 4 ? 1.2 : 0), ranked[0] ? `„${ranked[0].title}” wyraźnie wyróżnia się w roku i zasługuje na więcej czasu.` : ''],
  ];
  const titles: Record<ConceptId, string> = { kronika: `${data.year}, miesiąc po miesiącu`, atlas: `Dokąd nas poniosło w ${data.year}`, liczby: `${data.year} w liczbach`, ranking: `Najlepsze wyjazdy ${data.year}`, tematy: `Nasz rok ${data.year}`, opowiesc: ranked[0] ? `${data.year}: ${ranked[0].title} i cała reszta` : `Nasz rok ${data.year}` };
  return scores.sort((a, b) => b[1] - a[1]).slice(0, count).map(([id, , why]) => ({ id, title: titles[id], why, highlights: ranked.slice(0, 3).map((trip) => trip.id) }));
}

const SECONDS = { travel: 9, card: 5, track: 8, photo: 2.6 };

/** Sceny jednego wyjazdu na `seconds` sekund: im mniej czasu, tym prościej (sama plansza ze zdjęciem). */
function tripScenes(trip: YearTrip, seconds: number, options: { rank?: number; about?: boolean }): Draft[] {
  const out: Draft[] = [];
  let left = seconds;
  const leg = outboundLeg(trip);
  const add = (type: Draft['type'], params: Draft['params'], cost: number) => {
    out.push({ type, tripId: trip.id, params });
    left -= cost;
  };
  if (leg && seconds >= 13) add('travel', { legId: leg.id, ...(leg.mode === 'flight' && seconds >= 20 ? { pass: true } : {}) }, SECONDS.travel);
  add('card', options.rank ? { rank: options.rank } : {}, SECONDS.card);
  if (options.about && left >= 25) add('about', {}, 9);
  const track = trip.legs.find((each) => each.track && each.line);
  if (track && left >= 16) add('track', { legId: track.id }, SECONDS.track);
  for (const clip of [...trip.clips].slice(0, Math.max(0, Math.floor(left / 30) + (left >= 14 ? 1 : 0)))) add('clip', { clipId: clip.id, lengthS: clipSeconds(clip.seconds) }, clipSeconds(clip.seconds));
  if (trip.photos.length === 0 || left < 3) return out;

  const photos = pickPhotos(trip.photos, Math.min(Math.max(3, Math.floor(left / SECONDS.photo)), 30)).map((photo) => photo.id);
  if (photos.length <= 6) {
    add('photos', { photoIds: photos, layout: left < 8 && photos.length >= 3 ? 'collage' : 'kenburns' }, 0);
    return out;
  }
  // Dłuższa galeria na zmianę: pełny kadr, polaroidy na mapie, kolaż.
  const layouts = ['kenburns', 'polaroids', 'kenburns', 'collage'] as const;
  for (let at = 0, turn = 0; at < photos.length; turn += 1) {
    const layout = layouts[turn % layouts.length]!;
    let size = layout === 'kenburns' ? 4 : 5;
    if (photos.length - at - size < 3) size = photos.length - at;
    add('photos', { photoIds: photos.slice(at, at + size), layout }, 0);
    at += size;
  }
  return out;
}

export function storyboard(data: YearData, options: FilmOptions): Draft[] {
  const { concept, lengthS } = options;
  const stats = yearStats(data);
  const weight = (trip: YearTrip) => tripWeight(trip, data.home) * (options.highlights?.includes(trip.id) ? 1.35 : 1);
  const byDate = [...data.trips].sort((a, b) => a.start.localeCompare(b.start));
  const byWeight = [...data.trips].sort((a, b) => weight(b) - weight(a));
  const photos = data.trips.reduce((sum, trip) => sum + trip.photos.length, 0);
  const months = new Set(data.trips.flatMap((trip) => trip.photos.map((photo) => monthOf(photo.local)))).size;
  const long = lengthS >= 180;
  const scene = (type: Draft['type'], params: Draft['params'] = {}): Draft => ({ type, params });

  const extras = {
    stats: scene('stats'),
    calendar: scene('calendar'),
    star: scene('star'),
    countries: stats.countries.length >= 2 ? [scene('countries')] : [],
    earth: stats.km >= 4000 ? [scene('earth')] : [],
    awards: data.trips.length >= 3 ? [scene('awards')] : [],
    months: months >= 5 ? [scene('months')] : [],
    mosaic: photos >= 40 && long ? [scene('mosaic')] : [],
    next: data.next.length > 0 && long ? [scene('next')] : [],
  };

  /** Podział czasu między wyjazdy według wagi, z minimum na samą planszę. */
  const share = (trips: readonly YearTrip[], seconds: number) => {
    const total = trips.reduce((sum, trip) => sum + weight(trip), 0) || 1;
    return new Map(trips.map((trip) => [trip.id, Math.max(5, (seconds * weight(trip)) / total)]));
  };
  const head = [scene('title')];
  const tail = [...extras.next, scene('outro')];
  const cost = (scenes: readonly Draft[]) => scenes.reduce((sum, each) => sum + ({ title: 6, outro: 6, stats: 9, calendar: 7, star: 8, countries: 8, earth: 6, awards: 11, months: 9, mosaic: 6, next: 6, chapter: 3 } as Record<string, number>)[each.type]!, 0);

  switch (concept) {
    case 'kronika': {
      const before = [...head, extras.calendar];
      const after = [...(long ? extras.months : []), extras.stats, extras.star, ...extras.mosaic, ...tail];
      const chapters = long && new Set(byDate.map((trip) => monthOf(trip.start))).size >= 3;
      const time = share(byDate, lengthS - cost(before) - cost(after) - (chapters ? 3 * byDate.length : 0));
      let month = -1;
      const body = byDate.flatMap((trip) => {
        const now = monthOf(trip.start);
        const chapter = chapters && now !== month ? [scene('chapter', { heading: capital(MONTHS[now]!) })] : [];
        month = now;
        return [...chapter, ...tripScenes(trip, time.get(trip.id)!, {})];
      });
      return [...before, ...body, ...after];
    }
    case 'atlas': {
      const after = [...extras.countries, ...extras.earth, extras.star, ...(long ? [extras.stats] : []), ...tail];
      const time = share(byDate, lengthS - cost(head) - cost(after));
      return [...head, ...byDate.flatMap((trip) => tripScenes(trip, time.get(trip.id)!, { about: lengthS >= 300 })), ...after];
    }
    case 'liczby': {
      const top = byWeight.slice(0, long ? 5 : 2).sort((a, b) => a.start.localeCompare(b.start));
      const before = [...head, extras.calendar, extras.stats, ...extras.earth];
      const after = [...extras.countries, ...extras.awards, ...extras.months, extras.star, ...extras.mosaic, ...tail];
      const time = share(top, lengthS - cost(before) - cost(after));
      return [...before, ...top.flatMap((trip) => tripScenes(trip, time.get(trip.id)!, {})), ...after];
    }
    case 'ranking': {
      const top = byWeight.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || weight(b) - weight(a)).slice(0, 10);
      const after = [...(long ? extras.awards : []), extras.star, ...tail];
      const time = share(top, lengthS - cost(head) - cost(after));
      return [...head, ...top.map((trip, index) => ({ trip, rank: index + 1 })).reverse().flatMap(({ trip, rank }) => tripScenes(trip, time.get(trip.id)!, { rank })), ...after];
    }
    case 'tematy': {
      const groups = TRIP_KINDS.map((kind) => ({ kind, trips: byDate.filter((trip) => trip.kind === kind) })).filter((group) => group.trips.length > 0);
      const after = [...extras.countries, extras.stats, extras.star, ...extras.mosaic, ...tail];
      const time = share(byDate, lengthS - cost(head) - cost(after) - 3 * groups.length);
      return [...head, ...groups.flatMap((group) => [scene('chapter', { heading: TRIP_KIND_LABEL[group.kind] }), ...group.trips.flatMap((trip) => tripScenes(trip, time.get(trip.id)!, {}))]), ...after];
    }
    case 'opowiesc': {
      const main = byWeight.slice(0, lengthS >= 300 ? 3 : lengthS >= 180 ? 2 : 1).sort((a, b) => a.start.localeCompare(b.start));
      const rest = byDate.filter((trip) => !main.includes(trip)).slice(0, Math.floor(lengthS / 12));
      const after = [extras.stats, extras.star, ...extras.mosaic, ...tail];
      const time = share(main, lengthS - cost(head) - cost(after) - rest.length * 5 - (rest.length > 0 ? 3 : 0));
      return [...head, ...main.flatMap((trip) => tripScenes(trip, time.get(trip.id)!, { about: true })), ...(rest.length > 0 ? [scene('chapter', { heading: 'A poza tym' }), ...rest.flatMap((trip) => tripScenes(trip, 5, {}))] : []), ...after];
    }
  }
}

const capital = (text: string) => text.charAt(0).toLocaleUpperCase('pl') + text.slice(1);
/** Z klipu bierzemy 3–6 sekund. */
const clipSeconds = (seconds: number) => Math.min(Math.max(Math.min(seconds, 5), 3), seconds);
