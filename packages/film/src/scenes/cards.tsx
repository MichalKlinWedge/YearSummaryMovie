import type { FilmView } from '@film/core';
import { AbsoluteFill, Img, useCurrentFrame } from 'remotion';

import { ease, enter, linear, mix, noise, pop } from '../anim.ts';
import { useLook } from '../context.tsx';
import { Backdrop, CountUp, Heading, Shot, Stamp, StatRow } from '../parts.tsx';

type Of<T extends FilmView['type']> = { view: Extract<FilmView, { type: T }> };

export function TitleScene({ view }: Of<'title'>) {
  const { t, u, frames, tall } = useLook();
  const frame = useCurrentFrame();
  const columns = tall ? 3 : 5;
  const count = tall ? 15 : 15;
  const tiles = view.images.length === 0 ? [] : Array.from({ length: count }, (_, i) => view.images[i % view.images.length]!);
  return (
    <Backdrop>
      {tiles.length > 0 ? (
        <AbsoluteFill style={{ transform: `scale(${mix(1.25, 1.12, linear(frame, 0, frames))}) rotate(-4deg)`, display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gridAutoRows: '1fr', gap: u * 1.2, padding: u }}>
          {tiles.map((image, i) => <Img key={i} src={image.url} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: u * 0.8, minHeight: 0, opacity: enter(frame, Math.floor(noise(`t${i}`) * 26), 20) }} />)}
        </AbsoluteFill>
      ) : null}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, ${t.bg} 0%, ${t.bg}e6 38%, ${t.bg}55 100%)`, alignItems: 'center', justifyContent: 'center', padding: u * 8 }}>
        <Heading text={view.heading} sub={view.sub} from={10} size={tall ? 12 : 13} center />
      </AbsoluteFill>
    </Backdrop>
  );
}

export function ChapterScene({ view }: Of<'chapter'>) {
  const { t, u } = useLook();
  const frame = useCurrentFrame();
  return (
    <Backdrop>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Heading text={view.heading} {...(view.sub ? { sub: view.sub } : {})} from={2} size={15} center />
        <div style={{ height: u * 0.7, width: u * 26 * ease(frame, 8, 32), background: t.accent, marginTop: u * 3, borderRadius: u }} />
      </AbsoluteFill>
    </Backdrop>
  );
}

export function CardScene({ view }: Of<'card'>) {
  const { t, u, frames, tall } = useLook();
  const frame = useCurrentFrame();
  const slide = ease(frame, 0, 22);
  return (
    <Backdrop>
      {view.image ? (
        <div style={{ position: 'absolute', overflow: 'hidden', ...(tall ? { left: 0, right: 0, top: 0, height: '52%', transform: `translateY(${(slide - 1) * 100}%)` } : { right: 0, top: 0, bottom: 0, width: '54%', clipPath: 'polygon(12% 0, 100% 0, 100% 100%, 0 100%)', transform: `translateX(${(1 - slide) * 100}%)` }) }}>
          <Img src={view.image.url} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${mix(1.14, 1.03, linear(frame, 0, frames))})` }} />
        </div>
      ) : null}
      <div style={{ position: 'absolute', left: u * 7, ...(tall ? { right: u * 7, top: '56%' } : { width: view.image ? '42%' : '80%', top: 0, bottom: u * 8, display: 'flex', flexDirection: 'column', justifyContent: 'center' }) }}>
        {view.rank ? <div style={{ font: `800 ${u * 18}px ${t.display}`, color: t.accent, lineHeight: 0.9, transform: `scale(${mix(0.4, 1, pop(frame, 4))})`, transformOrigin: 'left bottom', opacity: linear(frame, 4, 10), marginBottom: u * 2 }}>{view.rank}</div> : null}
        <Heading text={view.heading} sub={view.sub} from={10} size={view.heading.length > 22 ? 7.2 : 10} />
        <div style={{ marginTop: u * 5 }}><StatRow stats={view.stats} from={24} /></div>
        {view.people.length > 0 ? <div style={{ marginTop: u * 4, font: `500 ${u * 2.6}px ${t.body}`, color: t.ink, opacity: enter(frame, 40) }}>{view.people.join(' · ')}</div> : null}
      </div>
      {view.stamp ? <div style={{ position: 'absolute', right: u * 6, bottom: tall ? '50%' : u * 14 }}><Stamp text={view.stamp} from={46} size={u * 26} /></div> : null}
    </Backdrop>
  );
}

export function StatsScene({ view }: Of<'stats'>) {
  const { t, u, tall } = useLook();
  const frame = useCurrentFrame();
  const columns = tall ? 2 : Math.min(3, view.items.length);
  return (
    <Backdrop>
      <AbsoluteFill style={{ padding: `${u * 9}px ${u * 8}px ${u * 14}px`, justifyContent: 'center', gap: u * 6 }}>
        <Heading text={view.heading} size={8} />
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: u * 3 }}>
          {view.items.map((item, i) => {
            const k = pop(frame, 12 + i * 11);
            const long = String(Math.round(item.value)).length + (item.unit?.length ?? 0) > 6;
            return (
              <div key={item.label} style={{ background: t.panel, borderRadius: u * 2, padding: `${u * 3}px ${u * 3.4}px`, opacity: linear(frame, 12 + i * 11, 18 + i * 11), transform: `scale(${mix(0.85, 1, k)})`, boxShadow: '0 10px 30px rgba(0,0,0,.12)' }}>
                <div style={{ font: `700 ${u * (long || tall ? 8 : 11)}px ${t.display}`, color: i % 2 === 0 ? t.accent : t.accent2, lineHeight: 1, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}><CountUp stat={item} from={14 + i * 11} />{item.unit ? <span style={{ fontSize: '0.45em' }}> {item.unit}</span> : null}</div>
                <div style={{ font: `500 ${u * 2.6}px ${t.body}`, color: t.soft, marginTop: u * 1.2 }}>{item.label}</div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Backdrop>
  );
}

const MONTH = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

export function CalendarScene({ view }: Of<'calendar'>) {
  const { t, u, tall, frames } = useLook();
  const frame = useCurrentFrame();
  const away = new Set<string>();
  for (const span of view.spans) for (let at = Date.parse(span.from); at <= Date.parse(span.to); at += 86_400_000) away.add(new Date(at).toISOString().slice(0, 10));
  const start = Date.UTC(view.year, 0, 1);
  const sweep = linear(frame, 14, Math.max(60, frames - 60));
  const count = Math.round(view.daysAway * Math.min(1, linear(frame, 14, Math.max(60, frames - 60))));
  const cell = u * (tall ? 2.9 : 3.1);
  return (
    <Backdrop>
      <AbsoluteFill style={{ padding: `${u * 6}px ${u * 7}px ${u * 12}px`, justifyContent: 'center', gap: u * 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap' }}>
          <Heading text={String(view.year)} size={9} />
          <div style={{ font: `700 ${u * 6}px ${t.display}`, color: t.accent, fontVariantNumeric: 'tabular-nums' }}>{count} <span style={{ font: `500 ${u * 2.8}px ${t.body}`, color: t.soft }}>dni poza domem</span></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${tall ? 3 : 6}, 1fr)`, gap: `${u * 3}px ${u * 2.5}px` }}>
          {MONTH.map((name, month) => {
            const first = (new Date(Date.UTC(view.year, month, 1)).getUTCDay() + 6) % 7;
            const days = new Date(Date.UTC(view.year, month + 1, 0)).getUTCDate();
            return (
              <div key={name} style={{ opacity: enter(frame, month * 2) }}>
                <div style={{ font: `600 ${u * 2.1}px ${t.body}`, color: t.ink, marginBottom: u * 0.8 }}>{name}</div>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(7, ${cell}px)`, gap: u * 0.35 }}>
                  {Array.from({ length: first }, (_, i) => <span key={`p${i}`} />)}
                  {Array.from({ length: days }, (_, i) => {
                    const at = Date.UTC(view.year, month, i + 1);
                    const on = away.has(new Date(at).toISOString().slice(0, 10));
                    const lit = on ? linear(sweep * 366, (at - start) / 86_400_000, (at - start) / 86_400_000 + 9) : 0;
                    return <span key={i} style={{ width: cell, height: cell, borderRadius: u * 0.45, background: lit > 0 ? t.accent : t.border, opacity: lit > 0 ? 1 : 0.28, transform: `scale(${lit > 0 && lit < 1 ? 1 + 0.5 * Math.sin(lit * Math.PI) : 1})` }} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Backdrop>
  );
}

export function AwardsScene({ view }: Of<'awards'>) {
  const { t, u, frames, tall } = useLook();
  const frame = useCurrentFrame();
  const each = frames / view.items.length;
  const index = Math.min(view.items.length - 1, Math.floor(frame / each));
  const item = view.items[index]!;
  const at = Math.round(index * each);
  return (
    <Backdrop>
      {item.image ? <Shot image={item.image} progress={linear(frame, at, at + each)} style={{ opacity: enter(frame, at, 12) }} /> : null}
      <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(0,0,0,.72), rgba(0,0,0,.15) 75%)' }} />
      <div key={index} style={{ position: 'absolute', left: u * 8, right: u * 8, top: 0, bottom: u * 8, display: 'flex', flexDirection: tall ? 'column' : 'row', alignItems: tall ? 'flex-start' : 'center', justifyContent: tall ? 'center' : 'flex-start', gap: u * 6 }}>
        <svg width={u * 26} height={u * 32} viewBox="0 0 100 124" style={{ transform: `scale(${mix(0.3, 1, pop(frame, at + 3))}) rotate(${(1 - pop(frame, at + 3)) * -40}deg)`, flexShrink: 0 }}>
          <path d="M28 66L18 120L38 108L50 122L62 108L82 120L72 66Z" fill={t.accent2} />
          <circle cx={50} cy={44} r={42} fill={t.accent} stroke="#fff" strokeWidth={4} />
          <path d="M50 18L58 35L77 37L63 50L67 69L50 59L33 69L37 50L23 37L42 35Z" fill="#fff" />
        </svg>
        <div style={{ color: '#fff' }}>
          <div style={{ font: `600 ${u * 3.4}px ${t.body}`, opacity: enter(frame, at + 6) }}>{item.label}</div>
          <div style={{ font: `700 ${u * 10}px ${t.display}`, lineHeight: 1.1, margin: `${u}px 0 ${u * 1.6}px`, opacity: enter(frame, at + 10) }}>{item.title}</div>
          <div style={{ font: `500 ${u * 3.2}px ${t.body}`, opacity: enter(frame, at + 16) * 0.9 }}>{item.detail}</div>
        </div>
      </div>
    </Backdrop>
  );
}

export function AboutScene({ view }: Of<'about'>) {
  const { t, u, frames } = useLook();
  const frame = useCurrentFrame();
  return (
    <Backdrop>
      {view.image ? <Shot image={view.image} progress={linear(frame, 0, frames)} move="right" /> : null}
      {view.image ? <AbsoluteFill style={{ background: `linear-gradient(0deg, ${t.bg} 4%, ${t.bg}cc 26%, transparent 62%)` }} /> : null}
      <div style={{ position: 'absolute', left: u * 7, right: u * 7, bottom: u * 16 }}><Heading text={view.heading} {...(view.sub ? { sub: view.sub } : {})} from={8} size={11} /></div>
    </Backdrop>
  );
}

/** Tablica odlotów z klapkami: litery przewijają się, aż trafią na właściwą. */
export function NextScene({ view }: Of<'next'>) {
  const { t, u, tall } = useLook();
  const frame = useCurrentFrame();
  const letters = 'AĄBCĆDEĘFGHIJKLŁMNŃOÓPRSŚTUWYZŹŻ0123456789';
  const columns = tall ? 14 : 22;
  return (
    <Backdrop>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: u * 5, paddingBottom: u * 8 }}>
        <Heading text={view.heading} size={9} center />
        <div style={{ background: '#14161a', borderRadius: u * 1.6, padding: u * 3, boxShadow: '0 20px 60px rgba(0,0,0,.4)' }}>
          {view.items.map((item, row) => (
            <div key={item.title} style={{ display: 'flex', alignItems: 'center', gap: u * 0.4, margin: `${u * 0.9}px 0` }}>
              {item.title.toLocaleUpperCase('pl').slice(0, columns).padEnd(columns).split('').map((letter, i) => {
                const stop = 16 + row * 14 + i * 1.6;
                const spinning = frame < stop && letter !== ' ';
                const shown = spinning ? letters[Math.floor(noise(`${row}-${i}-${Math.floor(frame / 2)}`) * letters.length)] : letter;
                return <span key={i} style={{ width: u * 3.5, height: u * 5.4, background: 'linear-gradient(#2b2f36 49%, #111318 50%, #23272d 52%)', color: '#ffd166', font: `600 ${u * 3.8}px/${u * 5.4}px ${t.body}`, textAlign: 'center', borderRadius: u * 0.4 }}>{shown}</span>;
              })}
              <span style={{ marginLeft: u * 2, font: `500 ${u * 2.4}px ${t.body}`, color: '#fff', opacity: enter(frame, 30 + row * 14), whiteSpace: 'nowrap', width: u * 18 }}>{item.when}</span>
            </div>
          ))}
        </div>
      </AbsoluteFill>
    </Backdrop>
  );
}

export function OutroScene({ view }: Of<'outro'>) {
  const { t, u, frames } = useLook();
  const frame = useCurrentFrame();
  return (
    <Backdrop>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', padding: u * 8 }}>
        <Heading text={view.heading} {...(view.sub ? { sub: view.sub } : {})} size={11} center />
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, top: u * 3, textAlign: 'center', font: `400 ${u * 1.7}px ${t.body}`, color: t.soft, opacity: enter(frame, 30) }}>{view.credits.join(' · ')}</div>
      <AbsoluteFill style={{ background: '#000', opacity: linear(frame, frames - 24, frames - 2) }} />
    </Backdrop>
  );
}
