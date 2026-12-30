import { computedFacts, storyboard, type StoryScene } from '@film/core';
import { sample } from '@film/core/fixture';
import { describe, expect, it } from 'vitest';

import { type AiConfig, AiError, asWav, describePhotos, pickModels, proposeConcepts, speak, wavMs, writeScript } from '../index.ts';

const facts = computedFacts(sample).map((fact, i) => ({ ...fact, id: `f${i}`, state: 'confirmed' as const }));
const scenes: (StoryScene & { ms: number })[] = storyboard(sample, { concept: 'atlas', lengthS: 60, format: '16:9', theme: 'atlas', tone: 'cieply' }).map((draft, i) => ({ ...draft, key: `s${i}`, text: i === 0 ? 'Mój tekst.' : '', locked: i === 0, factIds: [], ms: 5000 }));

/** Udawany Gemini: kolejne odpowiedzi z listy; zapamiętuje zapytania. */
function fake(answers: (object | { status: number; body: object })[]) {
  const asked: { url: string; body: string; headers: Record<string, string> }[] = [];
  const config: AiConfig = {
    key: `k${Math.random()}`, textModel: 'gemini-9-flash', speechModel: 'gemini-9-flash-tts',
    fetch: (async (url: string, init: RequestInit) => {
      asked.push({ url, body: String(init.body), headers: init.headers as Record<string, string> });
      const next = answers.shift()!;
      if ('status' in next) return new Response(JSON.stringify(next.body), { status: next.status });
      return new Response(JSON.stringify('raw' in next ? next.raw : { candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }] }));
    }) as unknown as typeof fetch,
  };
  return { config, asked };
}

describe('Gemini', () => {
  it('wybiera najnowsze stabilne modele', () => {
    expect(pickModels(['gemini-3.8-flash', 'gemini-4-flash-preview', 'gemini-3.5-flash', 'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite'])).toEqual({ text: 'gemini-3.8-flash', speech: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] });
  });
  it('trzyma klucz poza adresem i rozróżnia limity', async () => {
    const { config, asked } = fake([{ status: 429, body: { error: { details: [{ retryDelay: '12s' }] } } }]);
    const error = await describePhotos(config, [{ mimeType: 'image/jpeg', data: 'x' }]).catch((each: unknown) => each);
    expect(error).toBeInstanceOf(AiError);
    expect((error as AiError).retryAfterMs).toBe(12_000);
    expect(asked[0]!.url).not.toContain(config.key);
  });
  it('zamienia PCM na WAV i mierzy czas', async () => {
    expect(wavMs(asWav(Buffer.alloc(48_000), 'audio/L16;rate=24000'))).toBe(1000);
    const { config } = fake([{ raw: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.alloc(96_000).toString('base64') } }] } }] } }]);
    expect((await speak(config, 'Dzień dobry.', 'Sulafat')).ms).toBe(2000);
  });
});

it('koncepcje: odrzuca powtórki i obce wyjazdy, dokłada brakujące', async () => {
  const { config } = fake([{ concepts: [{ id: 'atlas', title: 'A', why: '', highlights: ['maroko', 'obcy'] }, { id: 'atlas', title: 'B', why: '', highlights: [] }] }]);
  const picks = await proposeConcepts(config, sample);
  expect(picks).toHaveLength(3);
  expect(picks[0]).toMatchObject({ id: 'atlas', title: 'A', highlights: ['maroko'] });
  expect(new Set(picks.map((pick) => pick.id)).size).toBe(3);
});

describe('scenariusz', () => {
  const card = scenes.find((scene) => scene.type === 'card' && scene.tripId === 'maroko')!;
  const factId = facts.find((fact) => fact.key.includes('maroko:termin'))!.id;
  it('wysyła zmyśloną liczbę do poprawki i nie rusza zatwierdzonych scen', async () => {
    const { config, asked } = fake([
      { scenes: [{ key: 's0', text: 'Nadpisuję!', factIds: [] }, { key: card.key, text: 'W Maroku spędziliśmy 14 dni.', factIds: [factId, 'obcy'] }] },
      { scenes: [{ key: card.key, text: 'W Maroku spędziliśmy 9 dni.', factIds: [factId] }] },
    ]);
    const texts = await writeScript(config, { scenes, facts, data: sample, tone: 'cieply', title: 'Test' });
    expect(asked).toHaveLength(2);
    expect(asked[1]!.body).toContain('Liczby 14 nie ma');
    expect(texts.some((text) => text.key === 's0')).toBe(false);
    expect(texts.find((text) => text.key === card.key)).toMatchObject({ text: 'W Maroku spędziliśmy 9 dni.', factIds: [factId], issues: [] });
  });
  it('nie daje AI faktów odrzuconych ani cudzych', async () => {
    const { config, asked } = fake([{ scenes: [] }]);
    await writeScript(config, { scenes: [card], facts: facts.map((fact) => ({ ...fact, state: fact.id === factId ? ('rejected' as const) : fact.state })), data: sample, tone: 'cieply', title: 'Test' });
    expect(asked[0]!.body).not.toContain(`\\"id\\":\\"${factId}\\"`);
    expect(asked[0]!.body).not.toContain('Barcelona');
  });
});
