import type { FilmImage, FilmStat } from '@film/core';
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from 'remotion';

import { enter, linear, mix, number, pop } from './anim.ts';
import { useLook } from './context.tsx';

/** Tło planszy: gradient motywu z powoli płynącymi warstwicami jak na mapie. */
export function Backdrop({ children }: { children?: ReactNode }) {
  const { t, width, height, u } = useLook();
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: `linear-gradient(150deg, ${t.bg} 20%, ${t.bg2})` }}>
      <svg width={width} height={height} style={{ position: 'absolute', opacity: 0.35 }}>
        {Array.from({ length: 9 }, (_, i) => (
          <ellipse key={i} cx={width * 0.86 + Math.sin(frame / 90 + i * 0.4) * u * 2} cy={height * 0.12} rx={u * (12 + i * 11)} ry={u * (9 + i * 9)} fill="none" stroke={t.border} strokeWidth={u * 0.16} transform={`rotate(${-18 + i * 2} ${width * 0.86} ${height * 0.12})`} />
        ))}
      </svg>
      {children}
    </AbsoluteFill>
  );
}

export type Move = 'in' | 'out' | 'left' | 'right';
/** Zdjęcie na cały kadr z powolnym ruchem. Gdy kształt mocno nie pasuje do kadru, całe zdjęcie leży na swoim rozmytym tle. */
export function Shot({ image, progress, move = 'in', style, cover = false }: { image: FilmImage; progress: number; move?: Move; style?: CSSProperties; cover?: boolean }) {
  const { width, height } = useLook();
  const fit = image.width / image.height / (width / height);
  const whole = !cover && (fit < 0.62 || fit > 2.1);
  const scale = move === 'in' ? mix(1.04, 1.16, progress) : move === 'out' ? mix(1.16, 1.04, progress) : 1.12;
  const x = move === 'left' ? mix(2.6, -2.6, progress) : move === 'right' ? mix(-2.6, 2.6, progress) : 0;
  const full: CSSProperties = { position: 'absolute', width: '100%', height: '100%' };
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: '#000', ...style }}>
      {whole ? <Img src={image.url} style={{ ...full, objectFit: 'cover', filter: 'blur(40px) brightness(.55)', transform: 'scale(1.2)' }} /> : null}
      <Img src={image.url} style={{ ...full, objectFit: whole ? 'contain' : 'cover', transform: whole ? `scale(${mix(0.94, 0.99, progress)})` : `scale(${scale}) translateX(${x}%)` }} />
    </AbsoluteFill>
  );
}

export function Heading({ text, sub, from = 0, size = 9, center = false }: { text: string; sub?: string; from?: number; size?: number; center?: boolean }) {
  const { t, u } = useLook();
  const frame = useCurrentFrame();
  const words = text.split(' ');
  return (
    <div style={{ textAlign: center ? 'center' : 'left', color: t.ink }}>
      <div style={{ font: `700 ${u * size}px ${t.display}`, lineHeight: 1.08, letterSpacing: '-0.01em' }}>
        {words.map((word, i) => {
          const k = enter(frame, from + i * 3);
          return <span key={i} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: k, transform: `translateY(${(1 - k) * u * 3}px)` }}>{word}{i < words.length - 1 ? ' ' : ''}</span>;
        })}
      </div>
      {sub ? <div style={{ marginTop: u * 1.6, font: `500 ${u * Math.max(size * 0.36, 2.6)}px ${t.body}`, color: t.soft, opacity: enter(frame, from + words.length * 3 + 4) }}>{sub}</div> : null}
    </div>
  );
}

/** Liczba, która dobiega do wartości. */
export function CountUp({ stat, from, length = 34 }: { stat: FilmStat; from: number; length?: number }) {
  const frame = useCurrentFrame();
  const k = interpolate(linear(frame, from, from + length), [0, 1], [0, 1], { easing: (x) => 1 - (1 - x) ** 3 });
  return <>{number(k >= 1 ? stat.value : stat.decimals ? stat.value * k : Math.round(stat.value * k), stat.decimals ?? 0)}</>;
}

export function StatRow({ stats, from, size = 6.5 }: { stats: FilmStat[]; from: number; size?: number }) {
  const { t, u } = useLook();
  const frame = useCurrentFrame();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${u * 2}px ${u * 5}px` }}>
      {stats.map((stat, i) => (
        <div key={stat.label} style={{ opacity: enter(frame, from + i * 5), transform: `translateY(${(1 - enter(frame, from + i * 5)) * u * 2}px)` }}>
          <div style={{ font: `700 ${u * size}px ${t.display}`, color: t.accent, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}><CountUp stat={stat} from={from + i * 5} />{stat.unit ? <span style={{ fontSize: '0.5em' }}> {stat.unit}</span> : null}</div>
          <div style={{ font: `500 ${u * 2.2}px ${t.body}`, color: t.soft, marginTop: u * 0.6 }}>{stat.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Pieczątka z paszportu. */
export function Stamp({ text, from, size, angle = -12 }: { text: string; from: number; size: number; angle?: number }) {
  const { t } = useLook();
  const frame = useCurrentFrame();
  const k = linear(frame, from, from + 7);
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', border: `${size * 0.035}px double ${t.accent}`, outline: `${size * 0.012}px solid ${t.accent}`, outlineOffset: size * 0.03, color: t.accent, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', boxSizing: 'border-box', padding: size * 0.08, opacity: k * 0.92, transform: `rotate(${angle}deg) scale(${mix(2.2, 1, k)})`, background: t.panel }}>
      <div style={{ font: `700 ${size * Math.min(0.17, 1.05 / Math.max(...text.split(' ').map((word) => word.length)))}px ${t.display}`, textTransform: 'uppercase', lineHeight: 1.05 }}>{text}</div>
      <div style={{ font: `600 ${size * 0.075}px ${t.body}`, marginTop: size * 0.05 }}>pierwszy raz</div>
    </div>
  );
}

export function Polaroid({ image, size, angle, from }: { image: FilmImage; size: number; angle: number; from: number }) {
  const { t } = useLook();
  const frame = useCurrentFrame();
  const k = pop(frame, from, 16);
  return (
    <div style={{ width: size, background: '#fffdf8', padding: size * 0.05, paddingBottom: size * (image.caption ? 0.05 : 0.15), boxSizing: 'border-box', boxShadow: '0 18px 45px rgba(0,0,0,.38)', opacity: linear(frame, from, from + 5), transform: `rotate(${angle + (1 - k) * 14}deg) scale(${mix(1.5, 1, k)})` }}>
      <Img src={image.url} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', display: 'block' }} />
      {image.caption ? <div style={{ font: `500 ${size * 0.06}px ${t.body}`, color: '#3a342c', textAlign: 'center', padding: `${size * 0.035}px 0 ${size * 0.02}px`, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{image.caption}</div> : null}
    </div>
  );
}

/** Podpis w lewym dolnym rogu, nad napisami. */
export function Tag({ text, from = 6 }: { text: string; from?: number }) {
  const { t, u, low } = useLook();
  const k = enter(useCurrentFrame(), from);
  return <div style={{ position: 'absolute', left: u * 5, bottom: low, background: t.panel, color: t.ink, font: `600 ${u * 2.8}px ${t.body}`, padding: `${u * 1.1}px ${u * 2.2}px`, borderRadius: u, opacity: k, transform: `translateX(${(1 - k) * -u * 3}px)`, maxWidth: '70%' }}>{text}</div>;
}
