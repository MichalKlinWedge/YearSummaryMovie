import { type ConceptId, CONCEPTS, type FilmOptions, storyboard } from './concepts.ts';
import { type FilmScene, framesOf, sceneMs } from './film.ts';
import { SCENE_LABEL, sceneView } from './story.ts';
import { counted } from './text.ts';
import type { YearData } from './year.ts';

/** Te same wyjazdy ułożone każdym sposobem opowieści, do porównania przed wyborem. Bez tekstów lektora, więc nic nie trzeba pisać ani zapisywać. */

/** Kolejny fragment filmu: wszystkie sceny wyjazdu razem albo jedna scena wspólna. `frame` to jego początek. */
export type VariantPart = { key: string; label: string; detail: string; ms: number; frame: number };
export type Variant = { id: ConceptId; scenes: FilmScene[]; parts: VariantPart[]; ms: number; trips: number; photos: number; /** Tytuły wyjazdów, których ten układ nie pokazuje. */ skipped: string[] };

export function conceptVariant(data: YearData, options: FilmOptions): Variant {
  const scenes: FilmScene[] = [];
  const groups: { tripId?: string; label: string; what: string[]; photos: number; ms: number; frame: number }[] = [];
  const [trips, photos] = [new Set<string>(), new Set<string>()];
  let frame = 0;
  for (const [i, draft] of storyboard(data, options).entries()) {
    const view = sceneView(draft, data);
    if (view === null) continue;
    const ms = sceneMs(view, '');
    scenes.push({ key: `${options.concept}-${i}`, view, text: '', ms });
    const title = data.trips.find((trip) => trip.id === draft.tripId)?.title;
    let group = groups.at(-1);
    if (!group || !draft.tripId || group.tripId !== draft.tripId) {
      group = { ...(draft.tripId ? { tripId: draft.tripId } : {}), label: title ?? draft.params.heading ?? SCENE_LABEL[draft.type], what: [], photos: 0, ms: 0, frame };
      groups.push(group);
    }
    if (draft.tripId) trips.add(draft.tripId);
    if (draft.params.rank) group.label = `Miejsce ${draft.params.rank}: ${title}`;
    if (view.type === 'photos') {
      group.photos += view.images.length;
      for (const image of view.images) photos.add(image.id);
    } else if (draft.tripId && !group.what.includes(SCENE_LABEL[draft.type])) group.what.push(SCENE_LABEL[draft.type]);
    else if (draft.type === 'chapter') group.what.push(SCENE_LABEL.chapter);
    group.ms += ms;
    frame += framesOf(ms);
  }
  return {
    id: options.concept, scenes, trips: trips.size, photos: photos.size,
    ms: scenes.reduce((sum, scene) => sum + scene.ms, 0),
    skipped: data.trips.filter((trip) => !trips.has(trip.id)).map((trip) => trip.title),
    parts: groups.map(({ label, what, photos: count, ms, frame: start }, i) => ({ key: `${options.concept}-p${i}`, label, ms, frame: start, detail: [...what, ...(count > 0 ? [counted(count, 'zdjęcie', 'zdjęcia', 'zdjęć')] : [])].map((each, at) => (at === 0 ? each : each.charAt(0).toLocaleLowerCase('pl') + each.slice(1))).join(', ') })),
  };
}

export const conceptVariants = (data: YearData, options: Omit<FilmOptions, 'concept' | 'highlights'>, highlights: (concept: ConceptId) => readonly string[] = () => []): Variant[] => CONCEPTS.map((concept) => conceptVariant(data, { ...options, concept, highlights: highlights(concept) }));
