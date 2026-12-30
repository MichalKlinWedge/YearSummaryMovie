import { boundsOf, type FilmView, fitCamera } from '@film/core';
import { AbsoluteFill, Img, OffthreadVideo, useCurrentFrame } from 'remotion';

import { ease, enter, linear, mix, noise, pop } from '../anim.ts';
import { useLook } from '../context.tsx';
import { FilmMap } from '../map.tsx';
import { Backdrop, type Move, Polaroid, Shot, Tag } from '../parts.tsx';

type Of<T extends FilmView['type']> = { view: Extract<FilmView, { type: T }> };
const MOVES: Move[] = ['in', 'left', 'out', 'right'];

export function PhotosScene({ view }: Of<'photos'>) {
  if (view.layout === 'collage') return <Collage view={view} />;
  if (view.layout === 'polaroids') return <Polaroids view={view} />;
  return <KenBurns view={view} />;
}

function KenBurns({ view }: Of<'photos'>) {
  const { frames } = useLook();
  const frame = useCurrentFrame();
  const each = frames / view.images.length;
  const fade = Math.min(14, each * 0.4);
  const caption = view.images[Math.min(view.images.length - 1, Math.floor(frame / each))]?.caption ?? (frame < each * 1.5 ? view.heading : undefined);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {view.images.map((image, i) => {
        const start = i * each;
        if (frame < start || frame > start + each + fade) return null;
        return <Shot key={image.id} image={image} progress={linear(frame, start, start + each + fade)} move={MOVES[Math.floor(noise(image.id) * 4)]!} style={{ opacity: i === 0 ? 1 : linear(frame, start, start + fade) }} />;
      })}
      {caption ? <Tag key={caption} text={caption} from={Math.floor(frame / each) * each + 4} /> : null}
    </AbsoluteFill>
  );
}

/** Układ kolażu dla 1–9 zdjęć: ile kolumn w kolejnych wierszach. */
const ROWS: Record<number, number[]> = { 1: [1], 2: [2], 3: [1, 2], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [3, 4], 8: [4, 4], 9: [3, 3, 3] };

function Collage({ view }: Of<'photos'>) {
  const { u, frames, tall } = useLook();
  const frame = useCurrentFrame();
  const images = view.images.slice(0, 9);
  const rows = tall ? Array.from({ length: Math.ceil(images.length / 2) }, (_, i) => Math.min(2, images.length - i * 2)) : ROWS[images.length]!;
  let at = 0;
  return (
    <Backdrop>
      <AbsoluteFill style={{ padding: u * 3, gap: u * 1.6, flexDirection: tall || images.length !== 3 ? 'column' : 'row', transform: `scale(${mix(1, 1.035, linear(frame, 0, frames))})` }}>
        {rows.map((count, row) => (
          <div key={row} style={{ flex: images.length === 3 && !tall ? (row === 0 ? 1.4 : 1) : 1, display: 'flex', flexDirection: images.length === 3 && !tall ? 'column' : 'row', gap: u * 1.6, minHeight: 0, minWidth: 0 }}>
            {Array.from({ length: count }, () => {
              const index = at++;
              const image = images[index]!;
              const k = enter(frame, index * 7, 20);
              return (
                <div key={image.id} style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', borderRadius: u * 1.2, opacity: k, transform: `translateY(${(1 - k) * u * 6}px)`, boxShadow: '0 10px 30px rgba(0,0,0,.25)' }}>
                  <Img src={image.url} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${mix(1.15, 1.02, linear(frame, 0, frames))})` }} />
                </div>
              );
            })}
          </div>
        ))}
      </AbsoluteFill>
      {view.heading ? <Tag text={view.heading} /> : null}
    </Backdrop>
  );
}

function Polaroids({ view }: Of<'photos'>) {
  const { t, u, frames, width, height, tall } = useLook();
  const frame = useCurrentFrame();
  const images = view.images.slice(0, 8);
  const step = (frames - 50) / images.length;
  const size = u * (tall ? 46 : images.length > 5 ? 38 : 44);
  // Równomiernie po kadrze z lekkim rozrzutem, żeby kolejne nie przykrywały całych poprzednich.
  const columns = tall ? 2 : Math.ceil(images.length / (images.length > 3 ? 2 : 1));
  const rows = Math.ceil(images.length / columns);
  return (
    <AbsoluteFill>
      {view.at ? <FilmMap state={{ center: [view.at.lng, view.at.lat], zoom: 8.2, pins: [{ at: [view.at.lng, view.at.lat], color: t.accent, size: u * 2.6 }] }} /> : <Backdrop />}
      {images.map((image, i) => {
        const x = ((i % columns) + 0.5 + (noise(`${image.id}x`) - 0.5) * 0.25) / columns;
        const y = (Math.floor(i / columns) + 0.5 + (noise(`${image.id}y`) - 0.5) * 0.18) / rows;
        const from = Math.round(8 + i * step);
        return frame < from ? null : <div key={image.id} style={{ position: 'absolute', left: mix(size * 0.55, width - size * 0.55, x) - size / 2, top: mix(size * 0.6, height - size * 0.72, y) - size * 0.55 }}><Polaroid image={image} size={size} angle={(noise(image.id) - 0.5) * 18} from={from} /></div>;
      })}
      {view.heading ? <Tag text={view.heading} /> : null}
    </AbsoluteFill>
  );
}

/** Rok w 12 sekund: miesiąc na uderzenie, z paskiem postępu roku. */
export function MonthsScene({ view }: Of<'months'>) {
  const { t, u, frames, low } = useLook();
  const frame = useCurrentFrame();
  const each = frames / view.items.length;
  const index = Math.min(view.items.length - 1, Math.floor(frame / each));
  const item = view.items[index]!;
  const start = index * each;
  const punch = 1 + 0.07 * (1 - enter(frame, start, 9));
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Shot key={index} image={item.image} progress={linear(frame, start, start + each)} style={{ transform: `scale(${punch})` }} />
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, rgba(0,0,0,.6), transparent 45%)' }} />
      <div style={{ position: 'absolute', left: u * 6, bottom: low, color: '#fff', font: `700 ${u * 12}px ${t.display}`, lineHeight: 1 }}>{item.month}</div>
      <div style={{ position: 'absolute', left: 0, bottom: 0, height: u * 1.1, width: `${linear(frame, 0, frames) * 100}%`, background: t.accent }} />
    </AbsoluteFill>
  );
}

/** Cyfry 5 × 7: z tylu pól składa się napis z mozaiki. */
const DIGITS: Record<string, string[]> = {
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], 2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], 4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'], 8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};

export function MosaicScene({ view }: Of<'mosaic'>) {
  const { u, width, height, frames, tall } = useLook();
  const frame = useCurrentFrame();
  const digits = (view.text.match(/\d/g) ?? ['2', '0', '2', '6']).slice(0, 4);
  const perRow = tall ? 2 : 4;
  const columns = perRow * 6 - 1;
  const lines = Math.ceil(digits.length / perRow);
  const cell = Math.min((width * 0.88) / columns, (height * 0.74) / (lines * 8 - 1));
  const left = (width - columns * cell) / 2;
  const top = (height - (lines * 8 - 1) * cell) / 2 - u * 3;
  const cells = digits.flatMap((digit, d) => DIGITS[digit]!.flatMap((row, y) => row.split('').flatMap((on, x) => (on === '1' ? [{ x: left + ((d % perRow) * 6 + x) * cell, y: top + (Math.floor(d / perRow) * 8 + y) * cell, id: `${d}-${x}-${y}` }] : []))));
  return (
    <Backdrop>
      <AbsoluteFill style={{ transform: `scale(${mix(1.06, 1, linear(frame, 0, frames))})` }}>
        {cells.map((spot, i) => {
          const from = Math.floor(noise(spot.id) * Math.min(50, frames * 0.35));
          const k = ease(frame, from, from + 26);
          const [fromX, fromY] = [(noise(`${spot.id}a`) - 0.5) * width * 1.6, (noise(`${spot.id}b`) - 0.5) * height * 1.6];
          return <Img key={spot.id} src={view.images[i % view.images.length]!.url} style={{ position: 'absolute', left: spot.x, top: spot.y, width: cell * 0.94, height: cell * 0.94, objectFit: 'cover', borderRadius: cell * 0.1, opacity: Math.min(1, k * 3), transform: `translate(${(1 - k) * fromX}px, ${(1 - k) * fromY}px) rotate(${(1 - k) * 90 * (noise(`${spot.id}c`) - 0.5)}deg) scale(${mix(2, 1, k)})` }} />;
        })}
      </AbsoluteFill>
    </Backdrop>
  );
}

export function ClipScene({ view }: Of<'clip'>) {
  const { fps } = useLook();
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <OffthreadVideo src={view.url} muted startFrom={Math.round(view.startS * fps)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      {view.heading ? <Tag text={view.heading} /> : null}
    </AbsoluteFill>
  );
}

export function BeatScene({ view }: Of<'beat'>) {
  const { t, u, fps, width, height } = useLook();
  const frame = useCurrentFrame();
  let start = 0;
  const cuts = view.cuts.map((cut) => ({ cut, from: Math.round((start / 1000) * fps), to: Math.round(((start += cut.ms) / 1000) * fps) }));
  const now = cuts.find((each) => frame < each.to) ?? cuts.at(-1)!;
  const { cut } = now;
  const k = linear(frame, now.from, now.to);
  const hit = 1 - enter(frame, now.from, 8);
  const move = { punch: `scale(${1.05 + hit * 0.22})`, zoom: `scale(${1.04 + k * 0.2})`, 'pan-left': `scale(1.18) translateX(${mix(5, -5, k)}%)`, 'pan-right': `scale(1.18) translateX(${mix(-5, 5, k)}%)`, tilt: `scale(${1.12 + hit * 0.1}) rotate(${mix(-2.2, 1.4, k)}deg)` }[cut.effect];
  const caption = cut.caption ? (
    <div style={{ position: 'absolute', left: u * 6, right: u * 6, bottom: '18%', textAlign: 'center' }}>
      <span style={{ display: 'inline-block', background: t.accent, color: '#fff', font: `800 ${u * 7.5}px ${t.display}`, padding: `${u}px ${u * 3}px`, borderRadius: u, transform: `scale(${mix(0.7, 1, pop(frame, now.from, 9))}) rotate(-2deg)` }}>{cut.caption}</span>
    </div>
  ) : null;
  if (cut.kind === 'photo') return <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}><AbsoluteFill style={{ transform: move }}><Shot image={cut.image} progress={0} cover /></AbsoluteFill>{caption}</AbsoluteFill>;
  if (cut.kind === 'text') {
    return (
      <Backdrop>
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: u * 6, transform: `scale(${1 + hit * 0.25})` }}>
          <div style={{ font: `800 ${u * (cut.heading.length > 8 ? 16 : 24)}px ${t.display}`, color: t.accent, lineHeight: 1 }}>{cut.heading}</div>
          {cut.sub ? <div style={{ font: `600 ${u * 5.4}px ${t.body}`, color: t.ink, marginTop: u * 3 }}>{cut.sub}</div> : null}
        </AbsoluteFill>
      </Backdrop>
    );
  }
  const line: [number, number][] = [[cut.from.lng, cut.from.lat], [cut.to.lng, cut.to.lat]];
  const camera = fitCamera(boundsOf(line)!, width, height, 0.24, 8);
  const go = ease(frame, now.from + 2, now.to - 4);
  const at: [number, number] = [mix(line[0]![0], line[1]![0], go), mix(line[0]![1], line[1]![1], go)];
  return (
    <AbsoluteFill>
      <FilmMap key={now.from} state={{ ...camera, zoom: camera.zoom + k * 0.25, lines: [{ coordinates: [line[0]!, at], color: t.accent, width: u * 1.1 }], pins: line.map((point) => ({ at: point, color: t.accent2, size: u * 3 })), vehicle: { at, next: [2 * line[1]![0] - line[0]![0], 2 * line[1]![1] - line[0]![1]], mode: cut.mode, size: u * 15 } }} labels={false} />
      {caption}
    </AbsoluteFill>
  );
}
