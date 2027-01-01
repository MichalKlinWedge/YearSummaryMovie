import { computedFacts, storyboard, type StoryScene } from '@film/core';
import { sample } from '@film/core/fixture';
import { describe, expect, it, vi } from 'vitest';

import { type AiConfig, AiError, asWav, composeFacts, describePhotos, factBatches, geminiAccount, geminiAccounts, modelChoices, pickModels, proposeConcepts, speak, wavMs, writeScript } from '../index.ts';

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
  it('czyta konta z .env i zastępuje konto bez klucza pierwszym z listy', () => {
    const accounts = geminiAccounts({ GEMINI_API_KEY: ' a ', GEMINI_API_KEY_2: '', GEMINI_API_KEY_3: 'c', GEMINI_NAME_3: 'Prywatne' });
    expect(accounts).toEqual([{ id: 1, name: 'Konto 1', key: 'a' }, { id: 3, name: 'Prywatne', key: 'c' }]);
    expect(geminiAccount(3, accounts)?.key).toBe('c');
    expect(geminiAccount(2, accounts)?.key).toBe('a');
    expect(geminiAccount(1, [])).toBeNull();
  });
  it('model przeciążony na jednym koncie nie czeka na drugim', async () => {
    const list = () => ({ raw: { models: ['gemini-8-flash', 'gemini-8-flash-lite'].map((name) => ({ name: `models/${name}` })) } });
    const picture = [{ mimeType: 'image/jpeg', data: 'x' }];
    const [one, two] = [fake([list(), { status: 503, body: {} }, { photos: [] }]), fake([list(), { photos: [] }])];
    for (const { config } of [one, two]) await describePhotos({ ...config, textModel: undefined }, picture);
    expect(one.asked.at(-1)!.url).toContain('/gemini-8-flash:');
    expect(two.asked.at(-1)!.url).toContain('/gemini-8-flash-lite:');
  });
  it('wybiera najnowsze stabilne modele', () => {
    expect(pickModels(['gemini-3.8-flash', 'gemini-4-flash-preview', 'gemini-3.5-flash', 'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite', 'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts', 'gemini-3.1-flash-tts-preview'])).toEqual({ text: ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.8-flash-lite'], speech: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'], spareSpeech: ['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'] });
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
  it('wybrany model pyta pierwszy, a po wyczerpanym limicie albo wycofaniu ruszają pozostałe', async () => {
    const daily = { status: 429, body: { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '10' }] }] } } };
    const { config, asked } = fake([{ photos: [] }, { status: 404, body: {} }, { photos: [] }, daily, daily]);
    const names = () => asked.map(({ url }) => /models\/([^:]+)/.exec(url)![1]);
    const picture = [{ mimeType: 'image/jpeg', data: 'x' }];
    config.textModel = 'gemini-5-flash';
    await describePhotos({ ...config, firstText: 'gemini-5-pro' }, picture);
    await describePhotos({ ...config, firstText: 'gemini-5-stary' }, picture);
    expect(names()).toEqual(['gemini-5-pro', 'gemini-5-stary', 'gemini-5-flash']);
    const limits: [string, number][] = [];
    const error = await speak({ ...config, speechModel: 'gemini-5-flash-tts', firstSpeech: 'gemini-5-pro-tts', onLimit: (model, limit) => void limits.push([model, limit]) }, 'Dzień dobry.', 'Sulafat').catch((each: unknown) => each);
    expect(names().slice(3)).toEqual(['gemini-5-pro-tts', 'gemini-5-flash-tts']);
    expect((error as AiError).message).toContain('Wybierz inny model');
    expect(limits).toEqual([['gemini-5-pro-tts', 10], ['gemini-5-flash-tts', 10]]);
  });
  it('lektor: starsze modele ruszają dopiero po dziennym limicie nowszych', async () => {
    const ids = ['gemini-7-flash-lite-tts', 'gemini-7-flash-tts', 'gemini-6-flash-tts-preview', 'gemini-5-flash-preview-tts', 'gemini-5-pro-preview-tts'];
    const refusal = (quotaId: string, retryDelay?: string) => new Response(JSON.stringify({ error: { details: [{ violations: [{ quotaId, quotaValue: '10' }] }, ...(retryDelay ? [{ retryDelay }] : [])] } }), { status: 429 });
    const [day, minute] = [() => refusal('GenerateRequestsPerDayPerProjectPerModel-FreeTier'), () => refusal('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '20s')];
    const audio = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.alloc(48_000).toString('base64') } }] } }] }));
    const run = async (answers: Record<string, () => Response>) => {
      const asked: string[] = [];
      const config: AiConfig = { key: `k${Math.random()}`, fetch: (async (url: string) => {
        if (url.includes('pageSize')) return new Response(JSON.stringify({ models: ids.map((id) => ({ name: `models/${id}` })) }));
        const model = /models\/([^:]+):/.exec(url)![1]!;
        asked.push(model);
        return (answers[model] ?? day)();
      }) as unknown as typeof fetch };
      const result = await speak(config, 'Dzień dobry.', 'Sulafat').catch((error: unknown) => error as AiError);
      return { asked, result };
    };
    const older = await run({ [ids[3]!]: audio });
    expect(older.result).toMatchObject({ model: ids[3], ms: 1000 });
    expect(older.asked.slice(0, 2).toSorted()).toEqual(ids.slice(0, 2).toSorted());
    expect(older.asked.slice(2)).toEqual(ids.slice(2, 4));
    // Limit na minutę: czekamy na nowszy model zamiast zmieniać głos.
    const wait = await run({ [ids[1]!]: minute, [ids[2]!]: audio });
    expect(wait.result).toMatchObject({ retryAfterMs: 20_000 });
    expect(wait.asked).toHaveLength(2);
    const none = await run({});
    expect(none.asked).toHaveLength(4);
    expect(none.result).toMatchObject({ retryAfterMs: undefined, message: expect.stringContaining('Wszystkie modele lektora') });
  });
  it('do wyboru daje tylko modele do tekstu i do mowy', async () => {
    const ids = ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.8-flash', 'gemini-3.8-flash-image', 'gemini-3.5-transcribe', 'gemini-4-argon', 'gemini-4-carbon', 'gemma-4-31b-it', 'gemini-embedding-2', 'gemini-2.5-pro-preview-tts', 'gemini-3.1-flash-tts-preview'];
    const { config } = fake([{ raw: { models: ids.map((id) => ({ name: `models/${id}`, displayName: id.toUpperCase() })) } }]);
    const choices = await modelChoices(config);
    expect(choices.text.map(({ id }) => id).toSorted()).toEqual(['gemini-3-flash-preview', 'gemini-3.8-flash', 'gemini-4-argon', 'gemini-4-carbon', 'gemma-4-31b-it']);
    expect(choices.speech).toEqual([{ id: 'gemini-3.1-flash-tts-preview', name: 'GEMINI-3.1-FLASH-TTS-PREVIEW' }, { id: 'gemini-2.5-pro-preview-tts', name: 'GEMINI-2.5-PRO-PREVIEW-TTS' }]);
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

it('fakty: kilka wyjazdów w zapytaniu, ale bez nadmiaru notatek', () => {
  const sizes = (notes: number[]) => factBatches(notes.map((each) => ({ notes: each }))).map((batch) => batch.length);
  expect(sizes([0, 0, 0, 0, 0, 0, 0])).toEqual([5, 2]);
  expect(sizes([5, 5, 5, 30, 1])).toEqual([2, 1, 1, 1]);
  expect(sizes([])).toEqual([]);
});

it('fakty: wiąże je z wyjazdem i źródłem, a odrzuca obce źródła, powtórki i zmyślone liczby', async () => {
  const trip = { ...sample.trips[1]!, notes: [{ id: 'notatka', text: 'zgubieni na sukach, chlopiec odprowadził za 2 mandarynki' }], known: ['Znany fakt.'] };
  const other = { ...sample.trips[0]!, notes: [{ id: 'inna', text: 'piwo x3' }] };
  const stop = trip.stops[0]!;
  // Znaczniki idą po kolei przez wszystkie wyjazdy: notatki, potem miejsca.
  const next = `n${2 + trip.stops.length}`;
  const { config, asked } = fake([{ facts: [
    { source: 'n1', text: 'Zgubiliśmy się na sukach,  a chłopiec odprowadził nas za dwie mandarynki.' },
    { source: 'n1', text: 'Błądziliśmy po sukach 3 godziny.' },
    { source: 'm2', text: 'Medyna słynie z targów, które działają od 1000 lat.' },
    { source: 'm2', text: 'Znany fakt.' },
    { source: 'x9', text: 'Znikąd.' },
    { source: next, text: 'Wypiliśmy 3 piwa.' },
    { source: next, text: 'Wypiliśmy 2 piwa.' },
  ] }]);
  expect(await composeFacts(config, [trip, other])).toEqual([
    { tripId: trip.id, sourceId: 'notatka', text: 'Zgubiliśmy się na sukach, a chłopiec odprowadził nas za dwie mandarynki.' },
    { tripId: trip.id, sourceId: stop.id, text: 'Medyna słynie z targów, które działają od 1000 lat.' },
    { tripId: other.id, sourceId: 'inna', text: 'Wypiliśmy 3 piwa.' },
  ]);
  expect(asked[0]!.body).toContain('zgubieni na sukach');
  expect(asked[0]!.body).toContain(stop.name);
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
