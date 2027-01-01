import { describe, expect, it } from 'vitest';

import { CONCEPTS, conceptVariants, FILM_LENGTHS, filmFrames, framesOf, storyboard } from '../index.ts';
import { sample } from './fixture.ts';

const options = { lengthS: 180, format: '16:9', theme: 'atlas', tone: 'cieply' } as const;
const of = (id: (typeof CONCEPTS)[number], lengthS = 180) => conceptVariants(sample, { ...options, lengthS }).find((each) => each.id === id)!;

describe('porównanie sposobów opowieści', () => {
  it.each(FILM_LENGTHS)('%s s: każdy sposób ma te same sceny, co ułożony film', (lengthS) => {
    const all = conceptVariants(sample, { ...options, lengthS });
    expect(all.map((each) => each.id)).toEqual([...CONCEPTS]);
    for (const each of all) expect(each.scenes.map((scene) => scene.view.type), each.id).toEqual(storyboard(sample, { ...options, lengthS, concept: each.id }).map((draft) => draft.type));
  });
  it('fragmenty pokrywają cały film po kolei', () => {
    for (const { id, parts, scenes, ms } of conceptVariants(sample, options)) {
      expect(parts.reduce((sum, part) => sum + part.ms, 0), id).toBe(ms);
      expect(parts[0]!.frame, id).toBe(0);
      expect(parts.at(-1)!.frame + framesOf(parts.at(-1)!.ms), id).toBe(filmFrames(scenes));
      for (const [i, part] of parts.slice(1).entries()) expect(part.frame, id).toBeGreaterThan(parts[i]!.frame);
    }
  });
  it('sceny wyjazdu są jednym fragmentem, a ranking odlicza do pierwszego miejsca', () => {
    expect(of('atlas').parts.filter((part) => part.label === 'Maroko')).toHaveLength(1);
    expect(of('ranking').parts.flatMap((part) => part.label.match(/^Miejsce (\d+)/)?.[1] ?? [])).toEqual(['6', '5', '4', '3', '2', '1']);
  });
  it('mówi, których wyjazdów nie pokaże', () => {
    expect(of('kronika')).toMatchObject({ trips: 6, skipped: [] });
    const short = of('liczby', 60);
    expect(short.trips).toBe(2);
    expect(short.skipped).toHaveLength(4);
  });
  it('wyróżnione wyjazdy liczą się osobno dla każdego sposobu', () => {
    const plain = conceptVariants(sample, { ...options, lengthS: 60 });
    const marked = conceptVariants(sample, { ...options, lengthS: 60 }, (concept) => (concept === 'liczby' ? ['barcelona'] : []));
    expect(marked.filter((each, i) => JSON.stringify(each) !== JSON.stringify(plain[i])).map((each) => each.id)).toEqual(['liczby']);
    expect(marked.find((each) => each.id === 'liczby')!.skipped).not.toContain('Barcelona');
  });
  it('rok bez wyjazdów nie kończy się błędem', () => expect(conceptVariants({ ...sample, trips: [] }, options)).toHaveLength(CONCEPTS.length));
});
