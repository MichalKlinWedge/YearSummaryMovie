import { estimateBeat, type FilmProps, MAP_BASE } from '@film/core';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { run } from '../ffmpeg.ts';
import { BLURRY, dhash, hashDistance, open, sharpnessOf } from '../image.ts';
import { describe as name, duplicates } from '../jobs/detect.ts';
import { mix } from '../jobs/render.ts';
import { composeMusic, type Mood, MOODS, MUSIC_RATE } from '../music.ts';

let dir = '';
beforeAll(async () => void (dir = await mkdtemp(path.join(tmpdir(), 'film-'))));
afterAll(async () => rm(dir, { recursive: true, force: true }));

const skyline = (shift: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#8ab"/><path d="M0 700 L${300 + shift} 300 L600 720 L${1000 + shift} 420 L1600 760 V1000 H0Z" fill="#354"/><circle cx="${1200 + shift}" cy="200" r="80" fill="#fe9"/></svg>`);
const other = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#fff"/><rect x="100" y="100" width="500" height="800" fill="#222"/><rect x="900" y="50" width="300" height="600" fill="#711"/></svg>');

describe('zdjęcia', () => {
  it('odróżnia ostre od rozmytych, także spokojne kadry', async () => {
    const calm = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#9cd"/><rect y="600" width="1600" height="400" fill="#268"/></svg>');
    for (const picture of [skyline(0), calm]) {
      expect(await sharpnessOf(open(picture))).toBeGreaterThan(BLURRY);
      expect(await sharpnessOf(open(await sharp(picture).blur(30).png().toBuffer()))).toBeLessThan(BLURRY);
    }
  });
  it('z serii zostawia najostrzejsze, a z różnych pór dnia wszystkie', async () => {
    const [a, b, c] = await Promise.all([skyline(0), skyline(12), other].map((each) => dhash(open(each))));
    expect(hashDistance(a!, b!)).toBeLessThanOrEqual(6);
    expect(hashDistance(a!, c!)).toBeGreaterThan(12);
    expect(duplicates([{ id: 'a', at: 0, dhash: a!, rank: 1 }, { id: 'b', at: 5_000, dhash: b!, rank: 2 }, { id: 'c', at: 6_000, dhash: c!, rank: 0 }, { id: 'd', at: 3_600_000, dhash: a!, rank: 0 }])).toEqual(['a']);
  });
});

it('nazywa wyjazd', () => {
  const place = (each: string, country: string, population = 5000) => ({ name: each, country, population, from: '2026-05-01', to: '2026-05-03', shots: 5 });
  const span = { start: '2026-05-01', end: '2026-05-05' };
  expect(name([place('Marrakesz', 'MA', 800_000), place('Essaouira', 'MA')], span)).toEqual({ title: 'Maroko', kind: 'miasto' });
  expect(name([place('Hel', 'PL'), place('Jastarnia', 'PL')], span).title).toBe('Hel i Jastarnia');
  expect(name([place('Praga', 'CZ', 1_000_000)], span).title).toBe('Praga');
});

it('znajduje tempo muzyki', () => {
  const rate = 11_025;
  const samples = new Float32Array(rate * 30);
  for (let beat = 0; beat < 60; beat += 1) for (let i = 0; i < 900; i += 1) samples[Math.round((beat * 60 * rate) / 124) + i] = Math.sin(i / 3) * Math.exp(-i / 200);
  expect(estimateBeat(samples, rate)!.bpm - 124).toBeLessThan(0.3);
  expect(estimateBeat(samples, rate)!.bpm - 124).toBeGreaterThan(-0.3);
  expect(estimateBeat(new Float32Array(rate * 30), rate)).toBeNull();
});

describe('podkład od aplikacji', { timeout: 30_000 }, () => {
  const made = new Map<string, ReturnType<typeof composeMusic>>();
  const track = (mood: Mood, seed: number) => made.get(`${mood}${seed}`) ?? made.set(`${mood}${seed}`, composeMusic(mood, seed)).get(`${mood}${seed}`)!;
  it.each(MOODS)('%s: ma pełne takty, równą głośność i pętlę bez trzasku', (mood) => {
    const { left, right, bpm } = track(mood, 7);
    expect(left.length).toBe(right.length);
    expect(((left.length / MUSIC_RATE) * bpm) / 240).toBeCloseTo(48, 3);
    const level = Math.sqrt(left.reduce((sum, value) => sum + value * value, 0) / left.length);
    expect(level).toBeGreaterThan(0.1);
    expect(level).toBeLessThan(0.2);
    expect(left.length / MUSIC_RATE).toBeGreaterThan(90);
    expect(Math.abs(left[0]! - left.at(-1)!)).toBeLessThan(0.05);
  });
  it.each([1, 2, 3, 7])('w tanecznym rytm słychać od pierwszej sekundy (ziarno %i)', (seed) => {
    const { left, bpm } = track('rytm', seed);
    const beat = estimateBeat(Float32Array.from({ length: 40 * 11_025 }, (_, i) => left[4 * i]!), 11_025)!;
    expect(Math.abs(beat.bpm - bpm)).toBeLessThan(0.3);
    expect(beat.offsetS).toBeLessThan(0.05);
  });
  it('to samo ziarno daje ten sam utwór, inne inny', () => {
    const [a, b, c] = [track('rytm', 1), composeMusic('rytm', 1), track('rytm', 2)].map(({ left }) => Buffer.from(left.buffer));
    expect(a!.equals(b!)).toBe(true);
    expect(a!.equals(c!)).toBe(false);
  });
});

describe('miks dźwięku', { timeout: 30_000 }, () => {
  const scene = (key: string, audio: boolean): FilmProps['scenes'][number] => ({ key, ms: 5000, text: '', view: { type: 'chapter', heading: key }, ...(audio ? { audio: { url: 'glos.wav', ms: 3000 } } : {}) });
  const props = (audio: boolean, music: boolean): FilmProps => ({ scenes: [scene('a', false), scene('b', audio), scene('c', false)], theme: 'atlas', format: '16:9', subtitles: true, mapBase: MAP_BASE, ...(music ? { music: { url: 'muzyka.wav', volume: 0.4, skipS: 1 } } : {}) });
  /** Głośność pasma (dB) w przedziale czasu. */
  const level = async (file: string, from: number, to: number, band: string) => {
    const raw = await run('ffmpeg', ['-ss', String(from), '-t', String(to - from), '-i', file, '-af', band, '-ac', '1', '-f', 'f32le', '-']);
    const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    return 20 * Math.log10(Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length) + 1e-9);
  };
  it('lektor wchodzi w swojej scenie, a muzyka pod nim cichnie', async () => {
    const file = path.join(dir, 'miks.wav');
    await run('ffmpeg', ['-f', 'lavfi', '-i', 'sine=1000:d=3', '-af', 'volume=4', path.join(dir, 'glos.wav')]);
    await run('ffmpeg', ['-f', 'lavfi', '-i', 'sine=200:d=6', '-af', 'volume=4', path.join(dir, 'muzyka.wav')]);
    const { inputs, filter } = mix(props(true, true), 15, (url) => path.join(dir, url));
    await run('ffmpeg', ['-f', 'lavfi', '-i', 'color=s=16x16:d=15', ...inputs, '-filter_complex', filter, '-map', '[dzwiek]', '-t', '15', file]);
    const [voice, music] = ['highpass=f=700,highpass=f=700', 'lowpass=f=300,lowpass=f=300'];
    expect(await level(file, 6, 8, voice!) - await level(file, 2, 4, voice!)).toBeGreaterThan(20);
    expect(await level(file, 2, 4, music!) - await level(file, 6.5, 8, music!)).toBeGreaterThan(5);
  });
  it('działa bez lektora, bez muzyki i bez niczego', async () => {
    await writeFile(path.join(dir, 'x'), '');
    for (const [audio, music] of [[false, true], [true, false], [false, false]] as const) {
      const { inputs, filter } = mix(props(audio, music), 15, (url) => path.join(dir, url));
      const out = await run('ffmpeg', ['-f', 'lavfi', '-i', 'color=s=16x16:d=15', ...inputs, '-filter_complex', filter, '-map', '[dzwiek]', '-t', '15', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
      expect(out.length / 2 / 8000, `lektor ${audio}, muzyka ${music}`).toBeCloseTo(15, 1);
    }
  });
});
