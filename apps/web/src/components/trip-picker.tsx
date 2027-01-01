'use client';

import { type TravelMode, TRAVEL_LABEL, TRAVEL_MODES } from '@film/core';
import { useState } from 'react';

export type TripChoice = { id: string; title: string; when: string; people: string[]; modes: TravelMode[]; /** Dopisek na liście. */ info?: string };
const NOBODY = '';

/** Wybór wyjazdów, do filmu albo do innego zadania (`label`). Chip osoby albo transportu zaznacza pasujące wyjazdy; kilka chipów jednego rodzaju znaczy „którykolwiek”, a osoby i transport muszą pasować razem. */
export function TripPicker({ trips, value, open = false, label = 'Wyjazdy w filmie' }: { trips: readonly TripChoice[]; value: string[] | null; open?: boolean; label?: string }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(trips.filter((trip) => !value || value.includes(trip.id)).map((trip) => trip.id)));
  const [who, setWho] = useState<readonly string[]>([]);
  const [how, setHow] = useState<readonly TravelMode[]>([]);
  if (trips.length === 0) return null;
  const names = [...new Set(trips.flatMap((trip) => trip.people))].sort((a, b) => a.localeCompare(b, 'pl'));
  const chips = names.length > 0 && trips.some((trip) => trip.people.length === 0) ? [...names, NOBODY] : names;
  const modes = TRAVEL_MODES.filter((mode) => trips.some((trip) => trip.modes.includes(mode)));
  const filter = (persons: readonly string[], rides: readonly TravelMode[]) => {
    setWho(persons);
    setHow(rides);
    const withPeople = (trip: TripChoice) => persons.length === 0 || persons.some((name) => (name === NOBODY ? trip.people.length === 0 : trip.people.includes(name)));
    const byRide = (trip: TripChoice) => rides.length === 0 || rides.some((mode) => trip.modes.includes(mode));
    setChosen(new Set(trips.filter((trip) => withPeople(trip) && byRide(trip)).map((trip) => trip.id)));
  };
  const toggle = (id: string) => {
    setWho([]);
    setHow([]);
    setChosen((old) => new Set(old.has(id) ? [...old].filter((each) => each !== id) : [...old, id]));
  };
  const all = chosen.size === trips.length;
  const unfiltered = all && who.length === 0 && how.length === 0;
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-sm font-medium ${on ? 'border-ink bg-ink text-white' : 'border-line bg-sheet hover:border-soft'}`;
  return (
    <details open={open}>
      <summary className="text-sm font-medium">{label}: {all ? `wszystkie (${trips.length})` : `${chosen.size} z ${trips.length}`}</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" aria-pressed={unfiltered} className={chip(unfiltered)} onClick={() => filter([], [])}>Wszystkie</button>
        {chips.map((name) => <button key={name} type="button" aria-pressed={who.includes(name)} className={chip(who.includes(name))} onClick={() => filter(who.includes(name) ? who.filter((each) => each !== name) : [...who, name], how)}>{name === NOBODY ? 'Bez dodanych osób' : name}</button>)}
        <button type="button" className="px-1 text-sm underline" onClick={() => { setWho([]); setHow([]); setChosen(new Set()); }}>Odznacz wszystkie</button>
      </div>
      {modes.length > 0 ? (
        <div role="group" aria-label="Transport" className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm text-soft">Transport:</span>
          {modes.map((mode) => <button key={mode} type="button" aria-pressed={how.includes(mode)} className={chip(how.includes(mode))} onClick={() => filter(who, how.includes(mode) ? how.filter((each) => each !== mode) : [...how, mode])}>{TRAVEL_LABEL[mode]}</button>)}
        </div>
      ) : null}
      {names.length === 0 ? <p className="hint mt-2">Dodaj osoby na stronach wyjazdów, a wybierzesz tu wyjazdy jednym kliknięciem.</p> : null}
      <ul className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-line bg-white p-1">
        {trips.map((trip) => (
          <li key={trip.id}>
            <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-paper">
              <input type="checkbox" name="trips" value={trip.id} checked={chosen.has(trip.id)} onChange={() => toggle(trip.id)} className="mt-0.5 h-4 w-4 shrink-0 accent-clay" />
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1"><span className="font-medium">{trip.title}</span><span className="text-soft">{[trip.when, ...trip.modes.map((mode) => TRAVEL_LABEL[mode])].join(', ')}</span>{trip.people.map((name) => <span key={name} className="pill">{name}</span>)}{trip.info ? <span className="text-soft">({trip.info})</span> : null}</span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
