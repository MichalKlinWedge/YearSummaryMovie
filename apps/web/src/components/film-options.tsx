'use client';

import { CONCEPT_LABEL, CONCEPTS, counted, FILM_LENGTHS, THEME_LABEL, THEMES, TONE_LABEL, TONES } from '@film/core';
import { useState } from 'react';

import { type TripChoice, TripPicker } from './trip-picker';
import { Field } from './ui';

export type Options = { title: string; concept: string; lengthS: number; format: string; tone: string; voice: string; theme: string; subtitles: boolean; tripIds: string[] | null };
export type Voice = { name: string; label: string; /** Ile scen filmu nie ma nagrania tym głosem; brak, gdy film nie ma jeszcze tekstów. */ missing?: number };
const LENGTH: Record<number, string> = { 60: '1 minuta', 180: '3 minuty', 300: '5 minut', 600: '10 minut' };

/** Pola filmu, wspólne dla nowego i zmiany istniejącego. */
export function FilmOptions({ value, voices, trips, short = false }: { value: Options; trips: readonly TripChoice[]; voices: readonly Voice[]; short?: boolean }) {
  const [picked, setPicked] = useState(value.voice);
  const missing = short || picked === value.voice ? undefined : voices.find((voice) => voice.name === picked)?.missing;
  return (
    <>
      <Field label="Tytuł"><input className="field" name="title" defaultValue={value.title} required maxLength={160} /></Field>
      <TripPicker trips={trips} value={value.tripIds} open />
      <div className={short ? 'hidden' : 'grid gap-3 sm:grid-cols-2'}>
        <Field label="Sposób opowieści"><select className="field" name="concept" defaultValue={value.concept}>{CONCEPTS.map((id) => <option key={id} value={id}>{CONCEPT_LABEL[id].name}</option>)}</select></Field>
        <Field label="Długość"><select className="field" name="lengthS" defaultValue={short ? 60 : value.lengthS}>{FILM_LENGTHS.map((length) => <option key={length} value={length}>{LENGTH[length]}</option>)}</select></Field>
        <Field label="Ton lektora"><select className="field" name="tone" defaultValue={value.tone}>{TONES.map((tone) => <option key={tone} value={tone}>{TONE_LABEL[tone]}</option>)}</select></Field>
        <Field label="Głos"><select className="field" name="voice" defaultValue={value.voice} onChange={(event) => setPicked(event.target.value)}>{voices.map((voice) => <option key={voice.name} value={voice.name}>{voice.name}, {voice.label}</option>)}</select></Field>
      </div>
      <div role="status" className={missing === undefined ? 'hidden' : undefined}>
        {missing === undefined ? null : missing === 0 ? <p className="hint">Wszystkie sceny są już nagrane tym głosem.</p> : <p className="text-sm font-medium text-clay-deep">Tym głosem trzeba nagrać {counted(missing, 'scenę', 'sceny', 'scen')}. Po zapisaniu użyj „Nagraj lektora”, inaczej w filmie nie będzie tam lektora. Dotychczasowe nagrania zostaną, więc możesz wrócić do poprzedniego głosu.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kolory i mapa"><select className="field" name="theme" defaultValue={value.theme}>{THEMES.map((theme) => <option key={theme} value={theme}>{THEME_LABEL[theme]}</option>)}</select></Field>
        <Field label="Kształt"><select className="field" name="format" defaultValue={value.format}><option value="16:9">Poziomy 16:9 (telewizor)</option><option value="9:16">Pionowy 9:16 (telefon)</option></select></Field>
      </div>
      <label className={short ? 'hidden' : 'flex items-center gap-2 text-sm font-medium'}><input type="checkbox" name="subtitles" defaultChecked={value.subtitles} className="h-4 w-4 accent-clay" />Napisy z tekstem lektora</label>
    </>
  );
}
