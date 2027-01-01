import { describe, expect, it } from 'vitest';

import { alongArc, arcLine, beatView, checkNarration, computedFacts, CONCEPTS, conceptPicks, dateRange, detectTrips, distanceKm, factsOf, FILM_LENGTHS, gallery, nearestAirport, numbersIn, onlyTrips, pickPhotos, plainNarration, plural, readGpx, readPoint, sceneChoices, sceneFacts, sceneMs, sceneView, type Shot, sliceLine, storyboard, subtitleLines, yearAwards, yearStats } from '../index.ts';
import { sample } from './fixture.ts';

const home = { name: 'Wrocław', lat: 51.11, lng: 17.03 };
const shot = (id: string, when: string, lat: number, lng: number): Shot => ({ id, at: Date.parse(`${when}Z`), local: when, lat, lng });

describe('geometria', () => {
  it('liczy odległość i łuk', () => {
    expect(distanceKm(home, { lat: 31.63, lng: -7.99 })).toBeGreaterThan(2800);
    const middle = alongArc({ lat: 0, lng: 0 }, { lat: 0, lng: 90 }, 0.5);
    expect(middle.lng).toBeCloseTo(45);
    const pacific = arcLine({ lat: 35, lng: 140 }, { lat: 37, lng: -122 });
    expect(pacific.every(([lng], i) => i === 0 || Math.abs(lng - pacific[i - 1]![0]) < 20)).toBe(true);
  });
  it('na mecie zachowuje kierunek', () => {
    const { at, next } = sliceLine([[0, 0], [10, 0]], 1);
    expect(at).toEqual([10, 0]);
    expect(next[0]).toBeGreaterThan(10);
  });
  it('czyta współrzędne wklejone z mapy', () => {
    for (const text of ['51.1079, 17.0385', '51.1079,17.0385', '(51.1079, 17.0385)', '51,1079 17,0385', '51,1079, 17,0385', '51.1079° N, 17.0385° E', '17.0385E 51.1079N']) expect(readPoint(text), text).toEqual({ lat: 51.1079, lng: 17.0385 });
    const south = readPoint(`33°51'24.5"S 151°12'55.1"W`)!;
    expect(south.lat).toBeCloseTo(-33.85681, 4);
    expect(south.lng).toBeCloseTo(-151.21531, 4);
    expect(readPoint('-33.8568, -151.2153')).toEqual({ lat: -33.8568, lng: -151.2153 });
    for (const text of ['', 'Wrocław', '51.1079', '51,107', '91.5, 17.0', '51.1, 181.5', '51.1N 17.0N']) expect(readPoint(text), text).toBeNull();
  });
  it('znajduje lotnisko', () => expect(nearestAirport(home)?.code).toBe('WRO'));
});

describe('wykrywanie wyjazdów', () => {
  const shots = [
    shot('d1', '2026-05-02T18:00:00', 51.1, 17.0),
    shot('m1', '2026-05-03T10:00:00', 31.63, -7.99), shot('m2', '2026-05-03T18:00:00', 31.63, -7.98), shot('m3', '2026-05-04T12:00:00', 31.62, -7.99),
    shot('e1', '2026-05-05T12:00:00', 31.51, -9.77), shot('e2', '2026-05-05T15:00:00', 31.51, -9.77), shot('e3', '2026-05-06T09:00:00', 31.51, -9.76),
    shot('d2', '2026-05-07T20:00:00', 51.1, 17.0),
    shot('p1', '2026-06-01T12:00:00', 50.77, 16.28),
    shot('j1', '2026-06-20T09:00:00', 50.9, 15.7), shot('j2', '2026-06-21T09:00:00', 50.9, 15.7), shot('j3', '2026-06-21T10:00:00', 50.9, 15.7),
  ];
  const trips = detectTrips(shots, [home]);
  it('zamyka wyjazd powrotem do domu i pomija krótką wycieczkę', () => expect(trips.map((trip) => [trip.start, trip.end])).toEqual([['2026-05-03', '2026-05-06'], ['2026-06-20', '2026-06-21']]));
  it('rozpoznaje lot, przejazd i postoje', () => {
    expect(trips[0]!.stops).toHaveLength(2);
    expect(trips[0]!.legs.map((leg) => leg.mode)).toEqual(['flight', 'car', 'flight']);
    expect(trips[1]!.legs.map((leg) => leg.mode)).toEqual(['car', 'car']);
  });
  it('uwzględnia przeprowadzkę', () => {
    const homes = [{ ...home, to: '2026-05-31' }, { name: 'Jelenia Góra', lat: 50.9, lng: 15.73, from: '2026-06-01' }];
    expect(detectTrips(shots, homes)).toHaveLength(1);
  });
  it('dzieli po długiej przerwie bez zdjęć', () => {
    const split = detectTrips([shot('a', '2026-07-01T10:00:00', 54, 18), shot('b', '2026-07-02T10:00:00', 54, 18), shot('c', '2026-08-01T10:00:00', 54, 18), shot('d', '2026-08-02T10:00:00', 54, 18)], [home]);
    expect(split).toHaveLength(2);
  });
});

describe('wybrane wyjazdy', () => {
  const facts = computedFacts(sample).map((fact, i) => ({ ...fact, id: `f${i}`, state: 'confirmed' as const }));
  it('bez wyboru zostaje cały rok', () => {
    expect(onlyTrips(sample, null)).toBe(sample);
    expect(factsOf(facts, sample)).toEqual(facts);
  });
  it('liczby roku i fakty obejmują tylko wybrane', () => {
    const data = onlyTrips(sample, ['praga', 'tatry']);
    const own = { id: 'moj', key: 'wlasny:1', text: 'Kupiliśmy namiot.', source: 'user' as const, state: 'confirmed' as const };
    const rejected = facts.map((fact) => (fact.key === 'rok:km' ? { ...fact, state: 'rejected' as const } : fact));
    const left = factsOf([...rejected, own], data);
    expect(new Set(left.flatMap((fact) => fact.tripId ?? []))).toEqual(new Set(['praga', 'tatry']));
    const trips = left.find((fact) => fact.key === 'rok:wyjazdy')!;
    expect(trips).toMatchObject({ value: 2, id: facts.find((fact) => fact.key === 'rok:wyjazdy')!.id });
    expect(left.some((fact) => fact.key === 'rok:loty')).toBe(false);
    expect(left.find((fact) => fact.key === 'rok:km')!.state).toBe('rejected');
    expect(left).toContainEqual(own);
    for (const concept of CONCEPTS) expect(storyboard(data, { concept, lengthS: 180, format: '16:9', theme: 'atlas', tone: 'cieply', highlights: ['maroko'] }).every((scene) => !scene.tripId || ['praga', 'tatry'].includes(scene.tripId)), concept).toBe(true);
  });
});

describe('rok', () => {
  it('liczy statystyki', () => {
    const stats = yearStats(sample);
    expect(stats).toMatchObject({ trips: 6, flights: 4, daysAway: 8 + 9 + 3 + 9 + 3 + 5, photos: 116, newCountries: ['MA', 'ES'] });
    expect(yearAwards(sample).map((award) => award.key)).toEqual(['far', 'long', 'climb', 'shots']);
  });
  it('fakty mają stałe, różne klucze', () => {
    const keys = computedFacts(sample).map((fact) => fact.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('wybiera zdjęcia z całego wyjazdu', () => {
    const picked = pickPhotos(sample.trips[1]!.photos, 6);
    expect(picked).toHaveLength(6);
    expect(new Set(picked.map((photo) => photo.local.slice(0, 10))).size).toBe(2);
  });
  it('odmienia i formatuje', () => {
    expect([1, 2, 5, 12, 22].map((n) => plural(n, 'dzień', 'dni', 'dni!'))).toEqual(['dzień', 'dni', 'dni!', 'dni!', 'dni']);
    expect(dateRange('2026-04-28', '2026-05-06')).toBe('28 kwietnia – 6 maja');
  });
});

describe('inne miejsca startu', () => {
  const krakow = { name: 'Kraków', lat: 50.06, lng: 19.94, country: 'PL' };
  const tatry = sample.trips.find((trip) => trip.id === 'tatry')!;
  const stop = tatry.stops[0]!;
  const starts = [{ id: 'k', place: krakow, people: ['Olek'], legs: [
    { id: 'k-out', mode: 'bus' as const, km: 84, from: krakow, to: stop, track: false },
    { id: 'k-back', mode: 'bus' as const, km: 84, from: stop, to: krakow, track: false },
  ] }];
  const data = { ...sample, trips: sample.trips.map((trip) => (trip === tatry ? { ...trip, starts } : trip)) };
  const travel = (legId?: string) => sceneView({ type: 'travel', tripId: 'tatry', params: legId ? { legId } : {} }, data);

  it('dojeżdżają na mapie razem z główną trasą, a na powrocie się rozjeżdżają', () => {
    expect(travel()).toMatchObject({ from: { name: 'Wrocław' }, joins: [{ mode: 'bus', from: { name: 'Kraków' }, to: { name: 'Zakopane' } }] });
    expect(travel('tatry-back')).toMatchObject({ to: { name: 'Wrocław' }, joins: [{ from: { name: 'Zakopane' }, to: { name: 'Kraków' } }] });
    expect(travel('k-out')).toMatchObject({ from: { name: 'Kraków' }, km: 84 });
    expect(travel('k-out')).not.toHaveProperty('joins');
    expect(sceneView({ type: 'travel', tripId: 'maroko', params: {} }, data)).not.toHaveProperty('joins');
  });

  it('dają fakt, ale nie dokładają kilometrów do roku', () => {
    expect(computedFacts(data).find((fact) => fact.key === 'wyjazd:tatry:start:k')?.text).toBe('Inne miejsce startu (Olek): Kraków – Zakopane, autobusem, 84 km.');
    expect(yearStats(data)).toEqual(yearStats(sample));
  });
});

describe('kontrola lektora', () => {
  const facts = [{ text: 'Dojazd: Wrocław – Marrakesz, samolotem, 2 824 km.', value: 2824 }, { text: 'Maroko: 28 kwietnia – 6 maja 2026, 9 dni.', value: 9 }];
  it('czyta liczby po polsku', () => expect(numbersIn('2 824 km, 12,4 i 2026')).toEqual([2824, 12.4, 2026]));
  it('przepuszcza tekst z faktów', () => expect(checkNarration('Polecieliśmy z Wrocławia do Marrakeszu, 2824 kilometry w jedną stronę. Spędziliśmy tam 9 dni.', facts)).toEqual([]));
  it('zna liczby zapisane w notatkach słowami', () => expect(checkNarration('Chłopiec odprowadził nas za dwie mandarynki.', [{ text: 'Pomoc kosztowała dwie mandarynki.' }])).toEqual([]));
  it('łapie zmyśloną liczbę i nazwę', () => {
    const issues = checkNarration('Pojechaliśmy do Agadiru, 300 kilometrów, na trzy dni.', facts);
    expect(issues.filter((issue) => issue.level === 'error')).toHaveLength(1);
    expect(issues.filter((issue) => issue.level === 'warning')).toHaveLength(2);
  });
});

describe('scenariusz', () => {
  it('proponuje trzy różne koncepcje', () => expect(new Set(conceptPicks(sample).map((pick) => pick.id)).size).toBe(3));
  for (const concept of CONCEPTS) {
    for (const lengthS of FILM_LENGTHS) {
      it(`${concept} na ${lengthS} s: wszystkie sceny dają obraz, a długość jest bliska zadanej`, () => {
        const scenes = storyboard(sample, { concept, lengthS, format: '16:9', theme: 'atlas', tone: 'cieply' });
        const views = scenes.map((scene) => sceneView(scene, sample));
        expect(views.every((view) => view !== null)).toBe(true);
        expect(scenes[0]!.type).toBe('title');
        expect(scenes.at(-1)!.type).toBe('outro');
        const total = scenes.reduce((sum, scene, i) => sum + sceneMs(views[i]!, plainNarration(scene, sample)), 0) / 1000;
        // Przy 10 minutach kończy się materiał (116 zdjęć w fixture), więc film wychodzi krótszy.
        expect(total).toBeGreaterThan(Math.min(lengthS * 0.55, 200));
        expect(total).toBeLessThan(lengthS * 1.45);
      });
    }
  }
  const shown = (concept: (typeof CONCEPTS)[number], lengthS: number) => storyboard(sample, { concept, lengthS, format: '16:9', theme: 'atlas', tone: 'cieply' }).flatMap((scene) => (scene.type === 'photos' ? [scene.params] : []));
  it.each(CONCEPTS)('%s: długi film pokazuje wszystkie zdjęcia, każde raz', (concept) => {
    for (const lengthS of [300, 600]) {
      const ids = shown(concept, lengthS).flatMap((params) => params.photoIds!);
      expect(new Set(ids).size).toBe(ids.length);
      if (lengthS === 600) expect(ids.length).toBe(116);
    }
  });
  it('galeria mieści się w czasie i w układzie, a przy braku czasu gubi jak najmniej zdjęć', () => {
    const { photos } = sample.trips[1]!;
    let before = 0;
    for (const seconds of [3, 5, 8, 12, 20, 30, 45, 80]) {
      const scenes = gallery(photos, seconds);
      const views = scenes.map((params) => sceneView({ type: 'photos', tripId: 'maroko', params }, sample)!);
      expect(views.reduce((sum, view) => sum + sceneMs(view, ''), 0) / 1000).toBeLessThanOrEqual(Math.max(seconds, 5) + 0.02);
      for (const { layout, photoIds } of scenes) expect(photoIds.length).toBeLessThanOrEqual(layout === 'collage' ? 9 : layout === 'polaroids' ? 8 : 6);
      const count = scenes.flatMap((params) => params.photoIds).length;
      expect(count).toBeGreaterThanOrEqual(before);
      before = count;
    }
    expect(before).toBe(40);
    expect(gallery(photos, 5)[0]!.photoIds).toHaveLength(9);
    expect(gallery([], 30)).toEqual([]);
  });
  it('do dodania są tylko sceny, które dadzą obraz', () => {
    const choices = sceneChoices(sample);
    const types = choices.map((each) => each.type);
    expect(types).toEqual(expect.arrayContaining(['title', 'chapter', 'photos', 'outro']));
    expect(types).not.toContain('beat');
    expect(types).not.toContain('clip');
    expect(choices.find((each) => each.type === 'track')!.tripIds).toEqual(['tatry']);
    expect(choices.find((each) => each.type === 'stats')!.tripIds).toBeNull();
  });
  it('tekst zastępczy przechodzi własną kontrolę', () => {
    const facts = computedFacts(sample).map((fact, i) => ({ ...fact, id: String(i), state: 'confirmed' as const }));
    for (const scene of storyboard(sample, { concept: 'kronika', lengthS: 300, format: '16:9', theme: 'atlas', tone: 'cieply' })) {
      const text = plainNarration(scene, sample);
      expect(checkNarration(text, sceneFacts(scene, facts)).filter((issue) => issue.level === 'error'), text).toEqual([]);
    }
  });
  it('short trafia w rytm i długość', () => {
    for (const [lengthS, bpm] of [[15, 90], [30, 110], [60, 130]] as const) {
      const view = beatView(sample, { lengthS, bpm })!;
      const total = view.cuts.reduce((sum, cut) => sum + cut.ms, 0);
      expect(Math.abs(total / 1000 - lengthS)).toBeLessThan(1);
      let at = 0;
      for (const cut of view.cuts) {
        at += cut.ms;
        expect(cut.ms).toBeGreaterThan(200);
        const beats = at / (60_000 / bpm);
        expect(Math.abs(beats - Math.round(beats))).toBeLessThan(0.02);
      }
    }
  });
  it('napisy wypełniają czas mowy', () => {
    const lines = subtitleLines('Pierwsze zdanie. Drugie, trochę dłuższe zdanie!', 6000);
    expect(lines).toHaveLength(2);
    expect(lines.at(-1)!.to).toBeCloseTo(6000);
  });
});

it('czyta ślad GPX', () => {
  const points = Array.from({ length: 50 }, (_, i) => `<trkpt lat="${49.2 + i * 0.001}" lon="20.0"><ele>${1000 + (i < 25 ? i * 10 : 500 - i * 10)}</ele><time>2026-09-12T08:00:00Z</time></trkpt>`).join('');
  const track = readGpx(`<gpx><trk><name>Zawrat &amp; Pięć Stawów</name><trkseg>${points}</trkseg></trk></gpx>`);
  expect(track).toMatchObject({ name: 'Zawrat & Pięć Stawów', date: '2026-09-12' });
  expect(track.km).toBeCloseTo(5.4, 1);
  expect(track.ascentM).toBeGreaterThanOrEqual(240);
});
