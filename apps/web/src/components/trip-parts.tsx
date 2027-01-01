'use client';

import { type TravelMode, TRAVEL_LABEL, TRAVEL_MODES } from '@film/core';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { addNote, addStart, editLeg, editStop, mergeTrip, moveStop, removeStart, setPersonStart } from '@/actions/year';

import { Act, ActionForm, CityField, Field, useAct } from './ui';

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

type Member = { id: string; name: string; startId: string | null };
/** Miejsca, z których jedzie część osób; kto nie jest przypisany, rusza z domu. */
export function Starts({ tripId, home, starts, people }: { tripId: string; home: string; starts: { id: string; name: string }[]; people: Member[] }) {
  const [pending, act] = useAct();
  return (
    <div className="space-y-3">
      <div><h3 className="text-base">Inne miejsca startu</h3><p className="hint">Gdy część osób jedzie skądinąd. Pozostali ruszają z: {home}.</p></div>
      {starts.length > 0 ? (
        <ul className="space-y-3">
          {starts.map((start) => (
            <li key={start.id} className="rounded-lg border border-line p-3">
              <div className="flex items-center gap-2"><span className="min-w-0 flex-1 font-medium">{start.name}</span><Act className="btn btn-plain btn-icon" aria-label={`Usuń miejsce startu: ${start.name}`} run={removeStart.bind(null, tripId, start.id)} ask={`Usunąć miejsce startu „${start.name}” razem z jego przejazdami?`}>×</Act></div>
              {people.length > 0 ? (
                <div role="group" aria-label={`Kto jedzie z: ${start.name}`} className="mt-2 flex flex-wrap gap-1.5">
                  {people.map((person) => {
                    const here = person.startId === start.id;
                    return <button key={person.id} type="button" aria-pressed={here} disabled={pending} onClick={() => act(() => setPersonStart(tripId, person.id, here ? null : start.id))} className={`btn btn-plain ${here ? 'border-ink bg-ink text-white hover:border-ink' : ''}`}>{person.name}</button>;
                  })}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <details>
        <summary className="text-sm font-medium">Dodaj miejsce startu</summary>
        <ActionForm action={addStart.bind(null, tripId)} submit="Dodaj miejsce startu" reset className="mt-3 space-y-3">
          <CityField label="Skąd" />
          {people.length > 0 ? (
            <fieldset><legend className="label">Kto stamtąd jedzie</legend><div className="flex flex-wrap gap-x-4 gap-y-2">{people.map((person) => <label key={person.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="people" value={person.id} className="h-4 w-4 accent-clay" />{person.name}</label>)}</div></fieldset>
          ) : <p className="hint">Osoby dodasz niżej, w części „Kto był”, a potem przypiszesz je do tego miejsca.</p>}
          <Field label="Środek transportu"><select className="field" name="mode" defaultValue=""><option value="">Dobierz po odległości</option>{TRAVEL_MODES.map((mode) => <option key={mode} value={mode}>{TRAVEL_LABEL[mode]}</option>)}</select></Field>
        </ActionForm>
      </details>
    </div>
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
