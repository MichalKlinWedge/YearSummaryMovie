import { type FilmProps, filmFrames, FPS, framesOf, LEAD_MS } from '@film/core';
import { dataDir, dataFile, FatalError, films, filmVersions, type FilmSnapshot, loadFilm, renders } from '@film/db';
import type { SceneProps } from '@film/film';
import { type HeadlessBrowser, openBrowser, renderMedia, selectComposition } from '@remotion/renderer';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { access, mkdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { availableParallelism, totalmem } from 'node:os';
import path from 'node:path';

import { bundleFilm, codeHash } from '../bundle.ts';
import type { Context } from '../context.ts';
import { probe, run } from '../ffmpeg.ts';

/**
 * Każda scena renderuje się do osobnego klipu zapamiętanego pod odciskiem jej treści, więc po poprawce liczy się
 * tylko zmieniona. Klipy łączy ffmpeg bez ponownej kompresji, a dźwięk miksuje osobno.
 */

const chromiumOptions = { gl: (process.env.RENDER_GL || (process.platform === 'linux' ? 'swangle' : 'angle')) as 'angle' | 'swangle' };
/** Każda karta przeglądarki z mapą zajmuje ok. 1,5 GB i kilka wątków. */
const concurrency = Number(process.env.RENDER_CONCURRENCY) || Math.max(1, Math.min(6, Math.floor(availableParallelism() / 4), Math.floor(totalmem() / 2 ** 30 / 4)));
export const QUALITY = { draft: { scale: 0.5, crf: 27 }, full: { scale: 1, crf: 18 } } as const;

export async function renderJob(context: Context): Promise<void> {
  const { db, job } = context;
  const { renderId } = job.data as { renderId: string };
  const [row] = await db.select({ render: renders, version: filmVersions }).from(renders).innerJoin(filmVersions, eq(filmVersions.id, renders.versionId)).where(eq(renders.id, renderId));
  if (!row) return;
  const { render, version } = row;
  const report = async (progress: number, step: string) => {
    await Promise.all([db.update(renders).set({ progress, step }).where(eq(renders.id, renderId)), context.progress(progress, step)]);
  };
  await db.update(renders).set({ state: 'running', error: null }).where(eq(renders.id, renderId));
  const { props } = await loadFilm(db, render.filmId, context.urls, { mapBase: context.assets.mapBase, snapshot: version.script as FilmSnapshot });
  if (props.scenes.length === 0) throw new FatalError('Film nie ma żadnej sceny do pokazania.');

  await report(0.01, 'Przygotowanie animacji');
  const serveUrl = await bundleFilm(dataDir());
  const clips = await renderScenes(context, serveUrl, props, render.quality, report);
  await report(0.95, 'Składanie i miks dźwięku');
  const file = `films/${render.filmId}/${String(version.number).padStart(3, '0')}-${render.quality}.mp4`;
  await mkdir(path.dirname(dataFile(file)), { recursive: true });
  await assemble(clips, props, context, dataFile(file));
  const info = await probe(dataFile(file));
  await db.update(renders).set({ state: 'done', progress: 1, step: null, file, bytes: (await stat(dataFile(file))).size, seconds: info.seconds }).where(eq(renders.id, renderId));
  await db.update(films).set({ updatedAt: new Date() }).where(eq(films.id, render.filmId));
}

const exists = (file: string) => access(file).then(() => true, () => false);

async function renderScenes({ assets }: Context, serveUrl: string, props: FilmProps, quality: keyof typeof QUALITY, report: (progress: number, step: string) => Promise<void>): Promise<string[]> {
  const folder = dataFile('cache/clips');
  await mkdir(folder, { recursive: true });
  const { scale, crf } = QUALITY[quality];
  const total = filmFrames(props.scenes);
  const { theme, format, subtitles, mapBase } = props;
  let browser: HeadlessBrowser | null = null;
  let before = 0;
  let told = 0;
  const clips: string[] = [];
  try {
    for (const [i, scene] of props.scenes.entries()) {
      const inputProps: SceneProps = { scene, theme, format, subtitles, mapBase };
      const frames = framesOf(scene.ms);
      // Port serwera plików zmienia się przy każdym starcie, a klucz sceny nie wpływa na obraz.
      const print = JSON.stringify({ ...inputProps, scene: { ...scene, key: '' }, mapBase: '' }).replaceAll(assets.base, '');
      const clip = path.join(folder, `${createHash('sha1').update(`${codeHash}|${scale}|${crf}|${print}`).digest('hex')}.mp4`);
      const step = `Scena ${i + 1} z ${props.scenes.length}`;
      if (await exists(clip)) await utimes(clip, new Date(), new Date());
      else {
        await report(0.02 + 0.92 * (before / total), step);
        browser ??= await openBrowser('chrome', { chromiumOptions });
        const composition = await selectComposition({ serveUrl, id: 'scena', inputProps, puppeteerInstance: browser });
        const temp = clip.replace(/\.mp4$/, `.${process.pid}.tmp.mp4`);
        await renderMedia({
          composition, serveUrl, inputProps, codec: 'h264', crf, scale, muted: true, pixelFormat: 'yuv420p', colorSpace: 'bt709', x264Preset: 'medium', outputLocation: temp, concurrency, puppeteerInstance: browser, chromiumOptions, timeoutInMilliseconds: 90_000, logLevel: 'error',
          onProgress: ({ renderedFrames }) => {
            if (Date.now() - told < 1500) return;
            told = Date.now();
            void report(0.02 + 0.92 * ((before + renderedFrames) / total), step).catch(() => undefined);
          },
        });
        await rename(temp, clip);
      }
      before += frames;
      clips.push(clip);
    }
  } finally {
    await browser?.close({ silent: true });
  }
  return clips;
}

/** Obraz bez kompresji od nowa; muzyka zapętlona i przyciszana, gdy mówi lektor; całość wyrównana do -16 LUFS. */
async function assemble(clips: readonly string[], props: FilmProps, { assets }: Context, target: string): Promise<void> {
  const seconds = filmFrames(props.scenes) / FPS;
  const list = `${target}.lista.txt`;
  await writeFile(list, clips.map((clip) => `file '${clip.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`).join('\n'));
  const local = (url: string) => dataFile(decodeURIComponent(url.slice(assets.base.length + 1)));
  const { inputs, filter } = mix(props, seconds, local);
  const temp = target.replace(/\.mp4$/, '.tmp.mp4');
  await run('ffmpeg', ['-f', 'concat', '-safe', '0', '-i', list, ...inputs, '-filter_complex', filter, '-map', '0:v', '-map', '[dzwiek]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', seconds.toFixed(3), '-movflags', '+faststart', temp]);
  await rename(temp, target);
  await rm(list, { force: true });
}

/** Wejścia i filtr dźwięku; wejście 0 to obraz. */
export function mix(props: FilmProps, seconds: number, local: (url: string) => string): { inputs: string[]; filter: string } {
  const inputs: string[] = [];
  const parts: string[] = [];
  const voices: string[] = [];
  let frame = 0;
  let next = 1;
  for (const scene of props.scenes) {
    if (scene.audio) {
      inputs.push('-i', local(scene.audio.url));
      parts.push(`[${next}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round((frame / FPS) * 1000 + LEAD_MS)}:all=1[g${next}]`);
      voices.push(`[g${next}]`);
      next += 1;
    }
    frame += framesOf(scene.ms);
  }
  const length = seconds.toFixed(3);
  if (voices.length > 0) parts.push(`${voices.join('')}amix=inputs=${voices.length}:normalize=0:duration=longest,apad,atrim=0:${length}${props.music ? ',asplit=2[glos][klucz]' : '[glos]'}`);
  if (props.music) {
    inputs.push('-stream_loop', '-1', '-ss', String(props.music.skipS), '-i', local(props.music.url));
    parts.push(`[${next}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=N/SR/TB,atrim=0:${length},volume=${props.music.volume},afade=t=in:d=0.7,afade=t=out:st=${Math.max(0, seconds - 2).toFixed(3)}:d=2[muzyka]`);
    if (voices.length > 0) parts.push('[muzyka][klucz]sidechaincompress=threshold=0.02:ratio=6:attack=150:release=700[cicho]', '[glos][cicho]amix=inputs=2:normalize=0:duration=first[razem]');
  }
  const end = voices.length > 0 ? (props.music ? '[razem]' : '[glos]') : props.music ? '[muzyka]' : null;
  // Cisza dostaje pustą ścieżkę: niektóre odtwarzacze gubią się przy filmie bez dźwięku.
  // Układ kanałów podany wprost: ffmpeg 5.1 (kontener) gubi go za loudnorm, gdy gra sama muzyka.
  parts.push(end ? `${end}loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo[dzwiek]` : `anullsrc=r=48000:cl=stereo,atrim=0:${length}[dzwiek]`);
  return { inputs, filter: parts.join(';') };
}
