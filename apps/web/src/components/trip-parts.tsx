'use client';

import { type TravelMode, TRAVEL_LABEL, TRAVEL_MODES } from '@film/core';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { addNote, editLeg, editStop, mergeTrip, moveStop } from '@/actions/year';

import { Act, ActionForm, CityField, useAct } from './ui';

export function Stops({ tripId, stops }: { tripId: string; stops: { id: string; name: string; when: string; at: string }[] }) {
  const [pending, act] = useAct();
  // Miejsce w kluczu: po zapisaniu nowego formularz sam się zamyka.
  const [moving, setMoving] = useState('');
  return (
    <ol className="space-y-2">
      {stops.map((stop, i) => (
        <li key={stop.id}>
          <div className="flex items-center gap-1.5">
            <span className="w-5 text-right text-sm text-soft tabular-nums">{i + 1}</span>
            <input key={stop.name} className="field" aria-label={`Postój ${i + 1}`} defaultValue={stop.name} disabled={pending} onBlur={(event) => event.target.value.trim() !== stop.name && act(() => editStop(tripId, stop.id, { name: event.target.value }))} />
            <span className="hidden w-32 shrink-0 text-xs text-soft sm:block">{stop.when}</span>
            <button type="button" className="btn btn-plain btn-icon" aria-label="Wyżej" disabled={pending || i === 0} onClick={() => act(() => editStop(tripId, stop.id, { move: -1 }))}>↑</button>
            <button type="button" className="btn btn-plain btn-icon" aria-label="Niżej" disabled={pending || i === stops.length - 1} onClick={() => act(() => editStop(tripId, stop.id, { move: 1 }))}>↓</button>
            <button type="button" className="btn btn-plain btn-icon" aria-label={`Usuń ${stop.name}`} disabled={pending} onClick={() => act(() => editStop(tripId, stop.id, { remove: true }))}>×</button>
          </div>
          <div className="mt-1.5 ml-6.5">
            <button type="button" className="text-sm underline" aria-expanded={moving === stop.id + stop.at} onClick={() => setMoving(moving === stop.id + stop.at ? '' : stop.id + stop.at)}>{moving === stop.id + stop.at ? 'Anuluj zmianę miejsca' : 'Zmień miejsce'}</button>
            {moving === stop.id + stop.at ? <ActionForm action={moveStop.bind(null, tripId, stop.id)} submit="Zapisz miejsce" className="mt-2 space-y-3"><CityField label={`Nowe miejsce zamiast: ${stop.name}`} /></ActionForm> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Legs({ tripId, legs }: { tripId: string; legs: { id: string; from: string; to: string; mode: TravelMode; km: number; track: boolean; name: string | null }[] }) {
  const [pending, act] = useAct();
  return (
    <ul className="space-y-2">
      {legs.map((leg) => (
        <li key={leg.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-40 flex-1">{leg.track ? `Ślad: ${leg.name ?? 'bez nazwy'}` : `${leg.from} → ${leg.to}`}</span>
          <select className="field w-auto" aria-label="Środek transportu" value={leg.mode} disabled={pending} onChange={(event) => act(() => editLeg(tripId, leg.id, { mode: event.target.value as TravelMode }))}>{TRAVEL_MODES.map((mode) => <option key={mode} value={mode}>{TRAVEL_LABEL[mode]}</option>)}</select>
          <input key={leg.km} className="field w-24 text-right tabular-nums" type="number" min={0} step="any" aria-label="Kilometry" defaultValue={leg.km} disabled={pending || leg.track} onBlur={(event) => event.target.valueAsNumber !== leg.km && act(() => editLeg(tripId, leg.id, { km: event.target.valueAsNumber }))} /><span className="text-soft">km</span>
          {leg.track ? <Act className="btn btn-plain btn-icon" aria-label="Usuń ślad" run={editLeg.bind(null, tripId, leg.id, { remove: true })} ask="Usunąć ten ślad z wyjazdu?">×</Act> : null}
        </li>
      ))}
    </ul>
  );
}

const QUESTIONS = ['Co było najlepsze?', 'Co poszło nie po myśli?', 'Co was zaskoczyło?', 'Co jedliście i gdzie?', 'Kogo spotkaliście?', 'Z czego się śmialiście?'];
/** Notatki to jedyne źródło anegdot dla lektora, stąd pytania pomocnicze. */
export function NoteForm({ tripId, answered }: { tripId: string; answered: string[] }) {
  const [question, setQuestion] = useState('');
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-1.5">{QUESTIONS.filter((each) => !answered.includes(each)).map((each) => <button key={each} type="button" aria-pressed={each === question} onClick={() => setQuestion(each === question ? '' : each)} className={`btn btn-plain ${each === question ? 'border-ink bg-ink text-white hover:border-ink' : ''}`}>{each}</button>)}</div>
      <ActionForm action={addNote.bind(null, tripId)} submit="Dodaj notatkę" className="space-y-3" reset>
        <input type="hidden" name="question" value={question} />
        <textarea className="field" name="text" rows={3} required maxLength={4000} aria-label={question || 'Notatka'} placeholder={question || 'Co warto zapamiętać z tego wyjazdu?'} />
      </ActionForm>
    </>
  );
}

export function Merge({ tripId, others }: { tripId: string; others: { id: string; label: string }[] }) {
  const router = useRouter();
  const [into, setInto] = useState('');
  const [pending, act] = useAct();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1"><span className="label">Połącz z innym wyjazdem</span><select className="field" value={into} onChange={(event) => setInto(event.target.value)}><option value="">Wybierz</option>{others.map((trip) => <option key={trip.id} value={trip.id}>{trip.label}</option>)}</select></label>
      <button type="button" className="btn" disabled={!into || pending} onClick={() => act(() => mergeTrip(tripId, into), () => router.refresh())}>Połącz</button>
    </div>
  );
}
