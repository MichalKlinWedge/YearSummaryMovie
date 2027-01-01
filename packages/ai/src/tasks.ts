import { checkNarration, type ConceptPick, CONCEPT_LABEL, conceptPicks, CONCEPTS, countryName, type Fact, plainNarration, sceneFacts, SCENE_LABEL, type StoryScene, type TextIssue, type Tone, TONE_LABEL, tripCountries, tripDays, TRIP_KIND_LABEL, type YearData, yearStats, type YearTrip } from '@film/core';
import { z } from 'zod';

import { type AiConfig, AiError, askJson, type Picture } from './gemini.ts';

/** Zadania AI: ocena zdjęć, wybór koncepcji, fakty z notatek i miejsc, teksty lektora i podpisy do shorta. */

const PhotoNotes = z.object({ photos: z.array(z.object({ index: z.number().int(), description: z.string().max(300), quality: z.number().min(0).max(1), useful: z.boolean() })) });
export const PHOTO_BATCH = 8;

/** Opis i jakość do 8 miniatur naraz. Opisów nie traktujemy jak faktów, dopóki człowiek ich nie potwierdzi. */
export async function describePhotos(config: AiConfig, pictures: readonly Picture[]): Promise<{ description: string; quality: number; useful: boolean }[]> {
  const answer = await askJson(config, PhotoNotes, 'Oceniasz zdjęcia do rodzinnego filmu z podróży.', [
    `Dostajesz ${pictures.length} zdjęć, w kolejności od numeru 0. Dla każdego podaj:`,
    '- description: jedno krótkie zdanie po polsku, co widać (miejsce, pogoda, co się dzieje). Nie zgaduj nazw miejsc, imion, relacji między ludźmi ani ich cech;',
    '- quality: 0–1, jak dobrze wyglądałoby w filmie (kompozycja, światło, ostrość, emocje);',
    '- useful: false dla zrzutów ekranu, dokumentów, paragonów, zdjęć przypadkowych.',
  ].join('\n'), pictures);
  return pictures.map((_, index) => answer.photos.find((each) => each.index === index) ?? { description: '', quality: 0.5, useful: true });
}

const Picks = z.object({ concepts: z.array(z.object({ id: z.enum(CONCEPTS), title: z.string().min(1).max(80), why: z.string().max(300), highlights: z.array(z.string()).max(4) })).min(1).max(6) });

export async function proposeConcepts(config: AiConfig, data: YearData): Promise<ConceptPick[]> {
  const stats = yearStats(data);
  const fallback = conceptPicks(data, CONCEPTS.length);
  const answer = await askJson(config, Picks, 'Jesteś reżyserem krótkich filmów podsumowujących rok podróży.', [
    `Zaproponuj 3 różne sposoby opowiedzenia roku ${data.year}, od najlepszego. Wybieraj tylko z listy koncepcji.`,
    'title: tytuł filmu po polsku, bez cudzysłowów. why: jedno–dwa zdania po polsku, dlaczego ta koncepcja pasuje do tych konkretnych wyjazdów. highlights: id 1–4 wyjazdów, które dostaną więcej czasu.',
    `<koncepcje>${JSON.stringify(fallback.map((pick) => ({ id: pick.id, nazwa: CONCEPT_LABEL[pick.id].name, opis: CONCEPT_LABEL[pick.id].about })))}</koncepcje>`,
    `<rok>${JSON.stringify({ wyjazdy: stats.trips, dniPozaDomem: stats.daysAway, km: stats.km, kraje: stats.countries.map(countryName), zdjecia: stats.photos })}</rok>`,
    `<wyjazdy>${JSON.stringify(data.trips.map((trip) => ({ id: trip.id, tytul: trip.title, od: trip.start, dni: tripDays(trip), rodzaj: TRIP_KIND_LABEL[trip.kind], kraje: tripCountries(trip).map(countryName), zdjecia: trip.photos.length, ocena: trip.rating ?? null, notatki: trip.notes.map((note) => note.text.slice(0, 200)).slice(0, 4) })))}</wyjazdy>`,
  ].join('\n'));
  const known = new Set(data.trips.map((trip) => trip.id));
  const picks = answer.concepts.filter((pick, i, all) => all.findIndex((each) => each.id === pick.id) === i).map((pick) => ({ ...pick, highlights: pick.highlights.filter((id) => known.has(id)) }));
  // Za mało różnych propozycji: resztę dokładają reguły.
  return [...picks, ...fallback.filter((pick) => !picks.some((each) => each.id === pick.id))].slice(0, 3);
}

const TripFacts = z.object({ facts: z.array(z.object({ source: z.string(), text: z.string().min(1).max(500) })) });

/** Podział wyjazdów na zapytania: po kilka w jednym, bo darmowy klucz ma mało zapytań dziennie, ale tak, żeby model zdążył przerobić wszystkie notatki. */
export function factBatches<T extends { notes: number }>(trips: readonly T[]): T[][] {
  const out: T[][] = [];
  for (const trip of trips) {
    const last = out.at(-1);
    if (last && last.length < 5 && last.reduce((sum, each) => sum + each.notes, trip.notes) <= 12) last.push(trip);
    else out.push([trip]);
  }
  return out;
}

/**
 * Propozycje faktów o wyjazdach: luźne notatki ubrane w zdania i pewna wiedza o odwiedzonych miejscach.
 * Każda ma `sourceId` notatki albo postoju. Zdanie z notatki z liczbą, której nikt nie podał, odpada.
 */
export async function composeFacts(config: AiConfig, trips: readonly (YearTrip & { known?: readonly string[] })[]): Promise<{ tripId: string; sourceId: string; text: string }[]> {
  // Krótkie znaczniki zamiast UUID, wspólne dla wszystkich wyjazdów: model ich nie przekręci.
  const sources = new Map<string, { trip: YearTrip; id: string; note?: string }>();
  const tag = (kind: 'n' | 'm', source: { trip: YearTrip; id: string; note?: string }) => {
    const id = `${kind}${sources.size + 1}`;
    sources.set(id, source);
    return id;
  };
  const list = trips.map((trip) => ({
    tytul: trip.title, od: trip.start, do: trip.end, rodzaj: TRIP_KIND_LABEL[trip.kind], uczestnicy: trip.people,
    notatki: trip.notes.map((note) => ({ id: tag('n', { trip, id: note.id, note: `${note.date ?? ''} ${note.text}` }), ...(note.date ? { dzien: note.date } : {}), tekst: note.text })),
    miejsca: trip.stops.map((stop) => ({ id: tag('m', { trip, id: stop.id }), nazwa: stop.name, ...(stop.country ? { kraj: countryName(stop.country) } : {}) })),
    znane: trip.known ?? [],
  }));
  const answer = await askJson(config, TripFacts, 'Przygotowujesz fakty, z których powstanie tekst lektora do rodzinnego filmu z podróży.', [
    'Notatki to luźne uwagi: skróty, hasła, literówki. Ułóż z nich i z odwiedzonych miejsc krótkie fakty po polsku. source: id notatki albo miejsca, z którego pochodzi fakt.',
    'Każdy wyjazd opracuj osobno: żadnego nie pomijaj i nie przenoś niczego między wyjazdami.',
    'Fakty z notatek (source n…):',
    '- każda notatka daje 1–3 fakty, po jednym na osobną myśl; żadnej nie pomijaj, chyba że nic nie mówi o wyjeździe;',
    '- każdy to 1–2 ładne, pełne zdania w czasie przeszłym i pierwszej osobie liczby mnogiej, żywe i naturalne, bez patosu i frazesów;',
    '- popraw literówki i rozwiń skróty, a zachowaj wszystkie konkrety i humor: nazwy, liczby, imiona, kto co zrobił;',
    '- liczby większe niż dziesięć zapisuj cyframi;',
    '- nie dopisuj niczego, czego w notatce nie ma: zdarzeń, przyczyn, emocji, pogody ani liczb. Gdy coś jest niejasne, zostań przy słowach notatki.',
    'Fakty o miejscach (source m…):',
    '- 2–4 na każdy wyjazd, każdy to jedno zdanie w czasie teraźniejszym: z czego miejsce jest znane, przyroda, historia, kuchnia, zwyczaje;',
    '- najpierw to, co łączy się z notatkami albo rodzajem wyjazdu; unikaj ogólników pasujących do każdego miejsca;',
    '- tylko wiedza powszechna, której jesteś pewien; bez danych, które się zmieniają (ceny, rekordy, liczba mieszkańców). O miejscu, którego dobrze nie znasz, nie pisz nic;',
    '- nie twierdź, że uczestnicy coś tam widzieli albo robili.',
    'Nie powtarzaj faktów z pola znane, także innymi słowami.',
    `<wyjazdy>${JSON.stringify(list)}</wyjazdy>`,
  ].join('\n'));
  const seen = new Set(trips.flatMap((trip) => trip.known ?? []));
  return answer.facts.flatMap(({ source, text: raw }) => {
    const [from, text] = [sources.get(source), raw.replace(/\s+/g, ' ').trim()];
    if (!from || text === '' || seen.has(text)) return [];
    const { trip, id, note } = from;
    if (note !== undefined && checkNarration(text, [{ text: note }], [trip.title, trip.start, trip.end]).some((issue) => issue.level === 'error')) return [];
    seen.add(text);
    return [{ tripId: trip.id, sourceId: id, text }];
  });
}

const Script = z.object({ scenes: z.array(z.object({ key: z.string(), text: z.string().max(1500), factIds: z.array(z.string()) })) });
export type ScriptInput = { scenes: readonly (StoryScene & { ms: number })[]; facts: readonly Fact[]; data: YearData; tone: Tone; title: string };
export type ScriptText = { key: string; text: string; factIds: string[]; issues: TextIssue[] };

const TONE: Record<Tone, string> = {
  cieply: 'Ton ciepły, jak wspomnienie opowiadane bliskim.',
  zartobliwy: 'Ton lekki i żartobliwy, z autoironią, bez kpin z ludzi.',
  reporterski: 'Ton reporterski: konkretnie, dynamicznie, krótkie zdania.',
};

const SILENT: ReadonlySet<string> = new Set(['chapter', 'months', 'mosaic', 'beat']);

/**
 * Teksty lektora dla niezatwierdzonych scen. Każda scena dostaje tylko swoje fakty; kod sprawdza liczby i nazwy,
 * a sceny z uwagami i puste idą raz do poprawki. Pusta mimo to dostaje proste zdanie z faktów. Co dalej się nie zgadza, wraca z listą problemów do edytora.
 */
export async function writeScript(config: AiConfig, input: ScriptInput): Promise<ScriptText[]> {
  const factsOf = new Map(input.scenes.map((scene) => [scene.key, sceneFacts(scene, input.facts)]));
  const extra = [String(input.data.year), input.data.title, input.data.home.name, String(input.data.year + 1)];
  const placed = input.scenes.map((scene, i) => ({
    key: scene.key, rodzaj: SCENE_LABEL[scene.type], poprzednia: i > 0 ? SCENE_LABEL[input.scenes[i - 1]!.type] : null,
    ...(scene.tripId ? { wyjazd: input.data.trips.find((trip) => trip.id === scene.tripId)?.title } : {}), ...(scene.params.heading ? { naglowek: scene.params.heading } : {}), ...(scene.params.rank ? { miejsceWRankingu: scene.params.rank } : {}),
    // Napis i lektor czytają ok. 15 znaków na sekundę; reszta czasu to oddech.
    maksZnakow: SILENT.has(scene.type) ? 0 : Math.round((scene.ms / 1000) * 12),
    ...(scene.locked ? { gotowyTekst: scene.text } : {}),
    fakty: (factsOf.get(scene.key) ?? []).map((fact) => ({ id: fact.id, tekst: fact.text })),
  }));
  const system = 'Piszesz tekst lektora do filmu podsumowującego rok podróży.';
  const rules = [
    `Film „${input.title}”. Napisz po polsku tekst lektora dla scen bez pola gotowyTekst, w kolejności scen, jako jedną płynną opowieść w czasie przeszłym i pierwszej osobie liczby mnogiej. ${TONE[input.tone]}`,
    'Zasady:',
    '- pisz wyłącznie z faktów danej sceny; czego w nich nie ma, tego nie dopowiadaj: żadnych wymyślonych zdarzeń, pogody, potraw ani emocji innych osób;',
    '- każda liczba w tekście musi być w faktach tej sceny, zapisana cyframi i niezaokrąglona;',
    '- factIds: identyfikatory wszystkich faktów, z których korzystasz w scenie;',
    '- nie przekraczaj maksZnakow; 0 znaczy scenę bez lektora (text pusty); pusty może być też tekst sceny zdjęć, gdy brakuje faktów, a przy kilku takich scenach z jednego wyjazdu nie powtarzaj się; każda inna scena musi mieć tekst;',
    '- tekst jest czytany na głos: pełne zdania, bez wypunktowań, nawiasów, emoji i skrótów (pisz „kilometrów”, nie „km”);',
    '- to ma być opowieść, nie raport: daty i kilometry widać na planszach, więc rok podaj raz w całym filmie, a liczby tylko tam, gdzie coś mówią (najdalej, najdłużej, łącznie);',
    '- jeśli scena ma fakt z notatki, oprzyj tekst na nim: to wspomnienie, dla którego powstaje film;',
    '- wykorzystaj 60–100% maksZnakow, łącz sceny przejściami („potem”, „latem”, „na koniec roku”, zgodnie z datami) i nie zaczynaj kolejnych scen tak samo;',
    '- scena „O miejscu”: 2–3 zdania pewnej, ogólnej wiedzy o tym miejscu, a liczby i daty tylko z faktów; to jedyny wyjątek od zasady faktów;',
    '- gotowyTekst to kontekst: nawiązuj do niego, ale nie zwracaj tych scen.',
  ].join('\n');

  const open = input.scenes.filter((scene) => !scene.locked);
  const review = (scene: StoryScene, text: string) => checkNarration(text, factsOf.get(scene.key) ?? [], extra).filter((issue) => scene.type !== 'about' || issue.level === 'error');
  const collect = (answer: z.infer<typeof Script>) => open.map((scene): ScriptText => {
    const found = answer.scenes.find((each) => each.key === scene.key);
    const known = new Set((factsOf.get(scene.key) ?? []).map((fact) => fact.id));
    const text = (found?.text ?? '').replace(/\s+/g, ' ').trim();
    return { key: scene.key, text, factIds: (found?.factIds ?? []).filter((id) => known.has(id)), issues: review(scene, text) };
  });

  const texts = collect(await askJson(config, Script, system, `${rules}\n<sceny>${JSON.stringify(placed)}</sceny>`));
  const sceneOf = new Map(open.map((scene) => [scene.key, scene]));
  const empty = (each: ScriptText) => each.text === '' && !SILENT.has(sceneOf.get(each.key)!.type) && sceneOf.get(each.key)!.type !== 'photos';
  const wrong = texts.filter((each) => each.issues.length > 0 || empty(each));
  if (wrong.length === 0) return texts;
  const fixed = await askJson(config, Script, system, [
    rules, 'Popraw tylko poniższe sceny: usuń albo zmień to, co wskazują uwagi. Zwróć tylko te sceny.',
    `<uwagi>${JSON.stringify(wrong.map((each) => ({ key: each.key, tekst: each.text, uwagi: empty(each) ? ['Ta scena musi mieć tekst.'] : each.issues.map((issue) => issue.text) })))}</uwagi>`,
    `<sceny>${JSON.stringify(placed.filter((scene) => wrong.some((each) => each.key === scene.key)))}</sceny>`,
  ].join('\n')).catch((error: unknown) => {
    // Bez poprawki zostają pierwsze teksty; uwagi pokaże edytor.
    if (error instanceof AiError) return { scenes: [] };
    throw error;
  });
  const second = new Map(collect(fixed).map((each) => [each.key, each]));
  return texts.map((each) => {
    const better = second.get(each.key);
    const best = wrong.includes(each) && better?.text && (empty(each) || better.issues.length <= each.issues.length) ? better : each;
    return empty(best) ? { ...best, text: plainNarration(sceneOf.get(best.key)!, input.data) } : best;
  });
}

const Captions = z.object({ hook: z.string().max(40), end: z.string().max(40), trips: z.array(z.object({ id: z.string(), caption: z.string().max(30) })) });

export async function writeCaptions(config: AiConfig, data: YearData, tone: Tone): Promise<Record<string, string>> {
  const answer = await askJson(config, Captions, 'Piszesz krótkie napisy do pionowego filmu o podróżach.', [
    `Rok ${data.year}, ton: ${TONE_LABEL[tone]}. hook: napis pod rokiem (do 30 znaków), end: podpis pod liczbą kilometrów (do 20 znaków), trips: podpis każdego wyjazdu (do 20 znaków).`,
    'Po polsku, bez emoji, hasztagów i liczb. Nie wymyślaj zdarzeń.',
    `<wyjazdy>${JSON.stringify(data.trips.map((trip) => ({ id: trip.id, tytul: trip.title, miejsca: trip.stops.map((stop) => stop.name), notatki: trip.notes.map((note) => note.text.slice(0, 150)) })))}</wyjazdy>`,
  ].join('\n'));
  const known = new Set(data.trips.map((trip) => trip.id));
  return { hook: answer.hook, end: answer.end, ...Object.fromEntries(answer.trips.filter((each) => known.has(each.id)).map((each) => [each.id, each.caption])) };
}

/** Szacunek kosztu oceny zdjęć: ile tokenów wejścia (miniatura 768 px to ok. 1100 tokenów) i wyjścia. */
export const photoTokens = (count: number) => ({ input: count * 1_100 + Math.ceil(count / PHOTO_BATCH) * 400, output: count * 70 });
