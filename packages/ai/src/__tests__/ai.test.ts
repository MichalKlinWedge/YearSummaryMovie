import { computedFacts, storyboard, type StoryScene } from '@film/core';
import { sample } from '@film/core/fixture';
import { describe, expect, it, vi } from 'vitest';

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
    expect(pickModels(['gemini-3.8-flash', 'gemini-4-flash-preview', 'gemini-3.5-flash', 'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite'])).toEqual({ text: ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.8-flash-lite'], speech: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] });
  });
  it('trzyma klucz poza adresem i rozróżnia limity', async () => {
    const { config, asked } = fake([{ status: 429, body: { error: { details: [{ retryDelay: '12s' }] } } }]);
    const error = await describePhotos(config, [{ mimeType: 'image/jpeg', data: 'x' }]).catch((each: unknown) => each);
    expect(error).toBeInstanceOf(AiError);
    expect((error as AiError).retryAfterMs).toBe(12_000);
    expect(asked[0]!.url).not.toContain(config.key);
  });
  it('przeciążony model zastępuje zapasowym i przez chwilę do niego nie wraca', async () => {
    const list = { raw: { models: ['gemini-7-flash', 'gemini-7-flash-lite'].map((name) => ({ name: `models/${name}` })) } };
    const { config, asked } = fake([list, { status: 503, body: {} }, { photos: [] }, { photos: [] }, { status: 503, body: {} }, { status: 503, body: {} }]);
    config.textModel = undefined;
    const picture = [{ mimeType: 'image/jpeg', data: 'x' }];
    await describePhotos(config, picture);
    await describePhotos(config, picture);
    const names = () => asked.slice(1).map(({ url }) => /models\/([^:]+)/.exec(url)![1]);
    expect(names()).toEqual(['gemini-7-flash-lite', 'gemini-7-flash', 'gemini-7-flash']);
    const error = await describePhotos(config, picture).catch((each: unknown) => each);
    expect((error as AiError).retryAfterMs).toBe(20_000);
    expect(names().slice(3)).toEqual(['gemini-7-flash', 'gemini-7-flash-lite']);
  });
  it('gdy model milczy, po 30 s pyta następny i przerywa pierwszy', async () => {
    vi.useFakeTimers();
    let stopped = false;
    const config: AiConfig = { key: 'cichy', fetch: (async (url: string, init: RequestInit) => {
      if (url.includes('pageSize')) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-6-flash' }, { name: 'models/gemini-6-flash-lite' }] }));
      if (url.includes('lite')) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"scenes":[]}' }] } }] }));
      return new Promise((_, reject) => init.signal!.addEventListener('abort', () => { stopped = true; reject(new Error('stop')); }));
    }) as unknown as typeof fetch };
    let over = false;
    const work = writeScript(config, { scenes, facts, data: sample, tone: 'cieply', title: 'Test' }).then(() => { over = true; });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(over).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    await work;
    expect(stopped).toBe(true);
    vi.useRealTimers();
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
  it('nie zostawia planszy bez tekstu', async () => {
    const { config, asked } = fake([{ scenes: [{ key: card.key, text: '', factIds: [] }] }, { scenes: [] }]);
    const [text] = await writeScript(config, { scenes: [card], facts, data: sample, tone: 'cieply', title: 'Test' });
    expect(asked[1]!.body).toContain('musi mieć tekst');
    expect(text!.text).toContain('Maroko');
  });
  it('nie daje AI faktów odrzuconych ani cudzych', async () => {
    const { config, asked } = fake([{ scenes: [] }, { scenes: [] }]);
    await writeScript(config, { scenes: [card], facts: facts.map((fact) => ({ ...fact, state: fact.id === factId ? ('rejected' as const) : fact.state })), data: sample, tone: 'cieply', title: 'Test' });
    expect(asked[0]!.body).not.toContain(`\\"id\\":\\"${factId}\\"`);
    expect(asked[0]!.body).not.toContain('Barcelona');
  });
});
