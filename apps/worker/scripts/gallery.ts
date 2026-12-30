/** Klatki wszystkich rodzajów scen z danych testowych: `node scripts/gallery.ts <katalog> [motyw] [format] [typ,typ]`. */
import { beatView, FRAME, type FilmFormat, sceneMs, sceneView, type StoryScene, type ThemeName } from '@film/core';
import { sample } from '@film/core/fixture';
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

import { startAssets } from '../src/assets.ts';
import { bundleFilm } from '../src/bundle.ts';
import { demoPhotos } from './demo-photos.ts';

const dataDir = path.resolve(import.meta.dirname, '../../../data');
const out = path.resolve(process.argv[2]!);
const theme = (process.argv[3] ?? 'atlas') as ThemeName;
const format = (process.argv[4] ?? '16:9') as FilmFormat;
const only = process.argv[5]?.split(',');
const photos = path.join(dataDir, 'cache', 'demo');
if ((await readdir(photos).catch(() => [])).length === 0) await demoPhotos(photos);
const names = await readdir(photos);
await mkdir(out, { recursive: true });
const assets = await startAssets(dataDir);
for (const [i, photo] of sample.trips.flatMap((trip) => trip.photos).entries()) {
  const name = names[(i * 5) % names.length]!;
  const size = await sharp(path.join(photos, name)).metadata();
  Object.assign(photo, { url: `${assets.base}/cache/demo/${name}`, width: size.width, height: size.height });
}
type Case = { name: string; type: StoryScene['type']; tripId?: string; params?: StoryScene['params']; at: number[]; text?: string };
const cases: Case[] = [
  { name: 'title', type: 'title', at: [0.6] }, { name: 'chapter', type: 'chapter', params: { heading: 'Kwiecień: żółć ąęśź' }, at: [0.6] },
  { name: 'travel', type: 'travel', tripId: 'maroko', params: { pass: true }, at: [0.15, 0.55, 0.95], text: 'Polecieliśmy do Marrakeszu, 2 824 kilometry w jedną stronę.' }, { name: 'car', type: 'travel', tripId: 'tatry', at: [0.5] },
  { name: 'card', type: 'card', tripId: 'maroko', params: { rank: 1 }, at: [0.9] }, { name: 'kenburns', type: 'photos', tripId: 'baltyk', at: [0.3] },
  { name: 'collage', type: 'photos', tripId: 'praga', params: { layout: 'collage' }, at: [0.8] }, { name: 'polaroids', type: 'photos', tripId: 'barcelona', params: { layout: 'polaroids' }, at: [0.95] },
  { name: 'track', type: 'track', tripId: 'tatry', at: [0.6] }, { name: 'stats', type: 'stats', at: [0.95] }, { name: 'calendar', type: 'calendar', at: [0.7] }, { name: 'star', type: 'star', at: [0.45, 0.95] },
  { name: 'countries', type: 'countries', at: [0.9] }, { name: 'awards', type: 'awards', at: [0.15] }, { name: 'earth', type: 'earth', at: [0.5] }, { name: 'months', type: 'months', at: [0.4] },
  { name: 'mosaic', type: 'mosaic', at: [0.25, 0.9] }, { name: 'about', type: 'about', tripId: 'maroko', at: [0.6], text: 'Marrakesz słynie z targów i ogrodów.' }, { name: 'next', type: 'next', at: [0.3] }, { name: 'beat', type: 'beat', at: [0.2, 0.32] }, { name: 'outro', type: 'outro', at: [0.6] },
];
const serveUrl = await bundleFilm(dataDir);
const chromiumOptions = { gl: 'angle' as const };
const browser = await openBrowser('chrome', { chromiumOptions });
const jobs = cases.filter((each) => !only || only.includes(each.name)).flatMap((each) => each.at.map((at, i) => ({ ...each, at, file: `${each.name}${i || ''}` })));
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const params = job.params ?? {};
    const view = job.type === 'beat' ? beatView(sample, params) : sceneView({ type: job.type, params, ...(job.tripId ? { tripId: job.tripId } : {}) }, sample);
    if (!view) throw new Error(`Brak obrazu: ${job.name}`);
    const inputProps = { scene: { key: job.name, view, text: job.text ?? '', ms: sceneMs(view, job.text ?? '') }, theme, format, subtitles: true, mapBase: assets.mapBase };
    try {
      const composition = await selectComposition({ serveUrl, id: 'scena', inputProps, puppeteerInstance: browser });
      await renderStill({ composition, serveUrl, inputProps, output: path.join(out, `${job.file}.jpeg`), imageFormat: 'jpeg', frame: Math.floor((composition.durationInFrames - 1) * job.at), scale: 640 / Math.max(FRAME[format].width, FRAME[format].height), puppeteerInstance: browser, timeoutInMilliseconds: 60_000 });
    } catch (error) {
      console.error(job.file, String((error as Error).message).slice(0, 300));
    }
  }
}));
await browser.close({ silent: true });
assets.close();
process.exit(0);
