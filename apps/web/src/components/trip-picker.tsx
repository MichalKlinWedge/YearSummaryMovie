'use client';

import { useState } from 'react';

export type TripChoice = { id: string; title: string; when: string; people: string[] };
const NOBODY = '';

/** Wyjazdy do filmu. Chip osoby zaznacza wyjazdy, na których była; kilka chipów daje wyjazdy którejkolwiek z tych osób. */
export function TripPicker({ trips, value, open = false }: { trips: readonly TripChoice[]; value: string[] | null; open?: boolean }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(trips.filter((trip) => !value || value.includes(trip.id)).map((trip) => trip.id)));
  const [who, setWho] = useState<readonly string[]>([]);
  if (trips.length === 0) return null;
  const names = [...new Set(trips.flatMap((trip) => trip.people))].sort((a, b) => a.localeCompare(b, 'pl'));
  const chips = names.length > 0 && trips.some((trip) => trip.people.length === 0) ? [...names, NOBODY] : names;
  const byPeople = (next: readonly string[]) => {
    setWho(next);
    setChosen(new Set(trips.filter((trip) => next.length === 0 || next.some((name) => (name === NOBODY ? trip.people.length === 0 : trip.people.includes(name)))).map((trip) => trip.id)));
  };
  const toggle = (id: string) => {
    setWho([]);
    setChosen((old) => new Set(old.has(id) ? [...old].filter((each) => each !== id) : [...old, id]));
  };
  const all = chosen.size === trips.length;
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-sm font-medium ${on ? 'border-ink bg-ink text-white' : 'border-line bg-sheet hover:border-soft'}`;
  return (
    <details open={open}>
      <summary className="text-sm font-medium">Wyjazdy w filmie: {all ? `wszystkie (${trips.length})` : `${chosen.size} z ${trips.length}`}</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" aria-pressed={all && who.length === 0} className={chip(all && who.length === 0)} onClick={() => byPeople([])}>Wszystkie</button>
        {chips.map((name) => <button key={name} type="button" aria-pressed={who.includes(name)} className={chip(who.includes(name))} onClick={() => byPeople(who.includes(name) ? who.filter((each) => each !== name) : [...who, name])}>{name === NOBODY ? 'Bez dodanych osób' : name}</button>)}
        <button type="button" className="px-1 text-sm underline" onClick={() => { setWho([]); setChosen(new Set()); }}>Odznacz wszystkie</button>
      </div>
      {names.length === 0 ? <p className="hint mt-2">Dodaj osoby na stronach wyjazdów, a wybierzesz tu wyjazdy jednym kliknięciem.</p> : null}
      <ul className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-line bg-white p-1">
        {trips.map((trip) => (
          <li key={trip.id}>
            <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-paper">
              <input type="checkbox" name="trips" value={trip.id} checked={chosen.has(trip.id)} onChange={() => toggle(trip.id)} className="mt-0.5 h-4 w-4 shrink-0 accent-clay" />
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1"><span className="font-medium">{trip.title}</span><span className="text-soft">{trip.when}</span>{trip.people.map((name) => <span key={name} className="pill">{name}</span>)}</span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
