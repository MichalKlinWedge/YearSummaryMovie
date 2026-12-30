import '@fontsource-variable/source-serif-4/index.css';
import '@fontsource-variable/inter/index.css';

import { type FilmProps, type FilmScene, FPS, FRAME, filmFrames, framesOf, LEAD_MS, subtitleLines } from '@film/core';
import { AbsoluteFill, Audio, interpolate, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';

import { linear } from './anim.ts';
import { Look, useLook } from './context.tsx';
import { SceneView } from './scene.tsx';
import { THEME } from './theme.ts';

export type SceneProps = Pick<FilmProps, 'theme' | 'format' | 'subtitles' | 'mapBase'> & { scene: FilmScene };

const FADE = 9;

/** Jedna scena: z takich klipów worker skleja film, więc po poprawce renderuje się tylko zmieniona. */
export function Scene({ scene, theme, mapBase, subtitles }: SceneProps) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const beat = scene.view.type === 'beat';
  const opacity = beat ? 1 : Math.min(linear(frame, -1, FADE), 1 - linear(frame, durationInFrames - FADE, durationInFrames));
  return (
    <Look.Provider value={{ theme: THEME[theme], mapBase }}>
      <AbsoluteFill style={{ background: THEME[theme].bg }}>
        <AbsoluteFill style={{ opacity }}><SceneView scene={scene} /></AbsoluteFill>
        {subtitles && !beat ? <Subtitles scene={scene} /> : null}
      </AbsoluteFill>
    </Look.Provider>
  );
}

function Subtitles({ scene }: { scene: FilmScene }) {
  const { u, t, fps, frames } = useLook();
  const frame = useCurrentFrame();
  const at = (frame / fps) * 1000 - LEAD_MS;
  const voice = scene.audio?.ms ?? Math.max(0, (frames / fps) * 1000 - LEAD_MS * 2);
  const line = subtitleLines(scene.text, voice).find((each) => at >= each.from && at < each.to);
  if (!line) return null;
  return (
    <div style={{ position: 'absolute', left: u * 10, right: u * 10, bottom: u * 4.4, textAlign: 'center' }}>
      <span style={{ background: 'rgba(12,14,18,.78)', color: '#fff', font: `500 ${u * 3.1}px/1.5 ${t.body}`, padding: `${u * 0.5}px ${u * 1.4}px`, borderRadius: u * 0.7, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{line.text}</span>
    </div>
  );
}

export const sceneMeta = ({ props }: { props: SceneProps }) => ({ durationInFrames: framesOf(props.scene.ms), fps: FPS, ...FRAME[props.format] });

/** Cały film z dźwiękiem do podglądu w przeglądarce. W pliku dźwięk miksuje ffmpeg tak samo: muzyka cichnie pod lektorem. */
export function Film({ scenes, music, ...look }: FilmProps) {
  let from = 0;
  const placed = scenes.map((scene) => {
    const entry = { scene, from, frames: framesOf(scene.ms) };
    from += entry.frames;
    return entry;
  });
  const lead = Math.round((LEAD_MS / 1000) * FPS);
  const spoken = placed.flatMap(({ scene, from: start }) => (scene.audio ? [[start + lead, start + lead + Math.round((scene.audio.ms / 1000) * FPS)] as const] : []));
  const total = filmFrames(scenes);
  const volume = (frame: number) => {
    const near = Math.min(...spoken.map(([a, b]) => (frame >= a && frame <= b ? 0 : Math.min(Math.abs(frame - a), Math.abs(frame - b)))), 99);
    return (music?.volume ?? 0) * interpolate(near, [0, 12], [DUCK, 1], { extrapolateRight: 'clamp' }) * linear(frame, 0, 20) * (1 - linear(frame, total - 60, total));
  };
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {placed.map(({ scene, from: start, frames }) => (
        <Sequence key={`${scene.key}-${look.theme}-${look.format}`} from={start} durationInFrames={frames} premountFor={FPS}>
          <Scene scene={scene} {...look} />
          {scene.audio ? <Sequence from={lead}><Audio src={scene.audio.url} /></Sequence> : null}
        </Sequence>
      ))}
      {music ? <Audio src={music.url} loop startFrom={Math.round(music.skipS * FPS)} volume={volume} /> : null}
    </AbsoluteFill>
  );
}
/** Głośność muzyki pod lektorem. */
export const DUCK = 0.28;

export const filmMeta = ({ props }: { props: FilmProps }) => ({ durationInFrames: Math.max(1, filmFrames(props.scenes)), fps: FPS, ...FRAME[props.format] });
