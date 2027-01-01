import { AiError, geminiAccounts } from '@film/ai';
import { claim, connect, dataDir, detectWhenReady, fail, FatalError, finish, heartbeat, type Job, type JobType, openDb, renders } from '@film/db';
import { eq } from 'drizzle-orm';
import { mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import { startAssets } from './assets.ts';
import { type Context, createContext } from './context.ts';
import { conceptsJob, factsJob, photosAiJob, scriptJob, voiceJob } from './jobs/ai.ts';
import { detectJob } from './jobs/detect.ts';
import { beatJob, importJob, weatherJob } from './jobs/extras.ts';
import { mediaJob } from './jobs/media.ts';
import { renderJob } from './jobs/render.ts';

/** Tory kolejki: render zajmuje cały komputer, więc idzie pojedynczo; zdjęcia po kilka naraz. */
const RUN: Record<JobType, (context: Context) => Promise<void>> = { media: mediaJob, detect: detectJob, photos_ai: photosAiJob, concepts: conceptsJob, script: scriptJob, voice: voiceJob, render: renderJob, import_ep: importJob, weather: weatherJob, beat: beatJob, facts: factsJob };
const LANES: { types: JobType[]; count: number }[] = [
  { types: ['media'], count: 4 },
  { types: ['detect', 'import_ep', 'beat', 'weather'], count: 1 },
  { types: ['photos_ai', 'concepts', 'facts', 'script', 'voice'], count: 2 },
  { types: ['render'], count: 1 },
];

const root = dataDir();
await mkdir(root, { recursive: true });
const db = await openDb();
const assets = await startAssets(root);
let stopping = false;
const active = new Set<string>();

async function work(job: Job): Promise<void> {
  const beat = setInterval(() => void heartbeat(db, job.id).catch(() => undefined), 15_000);
  const from = Date.now();
  active.add(job.id);
  try {
    await RUN[job.type](await createContext(db, assets, job));
    await finish(db, job.id);
    if (Date.now() - from > 2000) console.log(`${job.type}: gotowe w ${((Date.now() - from) / 1000).toFixed(1)} s`);
  } catch (error) {
    // Zły klucz albo limit dzienny: ponawianie nic nie da.
    const final = error instanceof AiError && error.retryAfterMs === undefined ? new FatalError(error.message) : error;
    const over = await fail(db, job, final, error instanceof AiError ? error.retryAfterMs : undefined);
    console.error(`${job.type}${over ? '' : ' (ponowię)'}: ${error instanceof Error ? error.message : String(error)}`);
    if (job.type === 'render') await db.update(renders).set(over ? { state: 'failed', error: (error instanceof Error ? error.message : String(error)).slice(0, 1000), step: null } : { state: 'queued' }).where(eq(renders.id, String(job.data.renderId)));
  } finally {
    clearInterval(beat);
    active.delete(job.id);
  }
  if (job.type === 'media' || job.type === 'import_ep') await detectWhenReady(db, job.projectId);
}

async function lane(types: JobType[]): Promise<void> {
  while (!stopping) {
    const job = await claim(db, types).catch((error: unknown) => {
      console.error('Kolejka:', error instanceof Error ? error.message : error);
      return null;
    });
    if (job) await work(job).catch((error: unknown) => console.error('Zadanie:', error));
    else await sleep(700);
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => {
  // Przerwane zadanie przejmie następny worker, gdy wygaśnie blokada.
  if (stopping || active.size === 0) process.exit(0);
  stopping = true;
  console.log('Kończę bieżące zadania; Ctrl+C jeszcze raz przerywa od razu.');
});

console.log(`Worker gotowy. Dane: ${root}. Gemini: ${geminiAccounts().map((each) => each.name).join(', ') || 'brak klucza, działam na regułach'}.`);
await Promise.all(LANES.flatMap(({ types, count }) => Array.from({ length: count }, () => lane(types))));
await connect().pool.end();
assets.close();
process.exit(0);
