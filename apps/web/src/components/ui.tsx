'use client';

import { type ComponentProps, type ReactNode, useActionState, useEffect, useRef, useState, useTransition } from 'react';

type Result = { error?: string; done?: string; value?: string } | null;
export const say = (message: string, bad = false) => window.dispatchEvent(new CustomEvent('film-komunikat', { detail: { message, bad } }));

/** Komunikaty w rogu ekranu. */
export function Messages() {
  const [items, setItems] = useState<{ id: number; message: string; bad: boolean }[]>([]);
  useEffect(() => {
    let id = 0;
    const show = (event: Event) => {
      const item = { id: (id += 1), ...(event as CustomEvent<{ message: string; bad: boolean }>).detail };
      setItems((all) => [...all.slice(-3), item]);
      setTimeout(() => setItems((all) => all.filter((each) => each.id !== item.id)), item.bad ? 8000 : 3500);
    };
    window.addEventListener('film-komunikat', show);
    return () => window.removeEventListener('film-komunikat', show);
  }, []);
  return (
    <div aria-live="polite" className="fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2">
      {items.map((item) => <div key={item.id} className={`rounded-lg px-4 py-3 text-sm text-white shadow-lg ${item.bad ? 'bg-clay-deep' : 'bg-ink'}`}>{item.message}</div>)}
    </div>
  );
}

/** Uruchamia akcję i mówi, co z niej wyszło. */
export function useAct() {
  const [pending, start] = useTransition();
  const act = (run: () => Promise<Result>, then?: (result: NonNullable<Result>) => void) => start(async () => {
    const result = await run();
    if (result?.error) say(result.error, true);
    else {
      if (result?.done) say(result.done);
      then?.(result ?? {});
    }
  });
  return [pending, act] as const;
}

export function Act({ run, ask, children, ...rest }: { run: () => Promise<Result>; ask?: string; children: ReactNode } & Omit<ComponentProps<'button'>, 'onClick'>) {
  const [pending, act] = useAct();
  return <button type="button" {...rest} className={rest.className ?? 'btn'} disabled={pending || rest.disabled} onClick={() => (!ask || window.confirm(ask)) && act(run)}>{children}</button>;
}

export function ActionForm({ action, submit, children, className = 'space-y-4', reset = false, id }: { action: (state: Result, form: FormData) => Promise<Result>; submit: string; children?: ReactNode; className?: string; reset?: boolean; /** Dla pól i przycisków spoza formularza (`form={id}`). */ id?: string }) {
  const [state, run, pending] = useActionState(action, null);
  // React czyści pola po akcji; przy błędzie wpisane dane mają zostać.
  const [round, setRound] = useState(0);
  const [, start] = useTransition();
  // Drugie kliknięcie może przyjść, zanim `pending` dotrze do ekranu.
  const busy = useRef(false);
  useEffect(() => {
    busy.current = pending;
  }, [pending]);
  useEffect(() => {
    if (state?.done) say(state.done);
    if (reset && state && !state.error) setRound((n) => n + 1);
  }, [state, reset]);
  return (
    <form key={round} id={id} className={className} onSubmit={(event) => {
      event.preventDefault();
      if (busy.current) return;
      busy.current = true;
      const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
      start(() => run(form));
    }}>
      {children}
      {state?.error ? <p role="alert" className="text-sm font-medium text-clay-deep">{state.error}</p> : null}
      <button className="btn" disabled={pending}>{pending ? 'Chwila…' : submit}</button>
    </form>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint ? <span className="hint mt-1 block">{hint}</span> : null}</label>;
}

type City = { name: string; country: string; lat: number; lng: number; label: string };
/** Miejscowość z listy na serwerze (bez zewnętrznych usług). Do formularza idą `name`, `country`, `lat`, `lng`; gdy miejscowości nie ma na liście, `name` i wpisane współrzędne `at`. */
export function CityField({ label = 'Miejscowość', name = 'name', hint }: { label?: string; name?: string; hint?: string }) {
  const [typed, setTyped] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<City[]>([]);
  const [chosen, setChosen] = useState<City | null>(null);
  useEffect(() => {
    if (typed || chosen || query.trim().length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(() => void fetch(`/api/miasta?q=${encodeURIComponent(query)}`, { signal: stop.signal }).then((response) => response.json()).then(setFound).catch(() => undefined), 200);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [query, chosen, typed]);
  const open = !chosen && query.trim().length >= 2 && found.length > 0;
  if (typed) return (
    <div className="space-y-3">
      <Field label={label}><input className="field" name={name} required maxLength={120} autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} /></Field>
      <Field label="Współrzędne" hint="Szerokość i długość, np. skopiowane z Map Google (prawy przycisk myszy na mapie)."><input className="field" name="at" required autoComplete="off" placeholder="51.1079, 17.0385" /></Field>
      <button type="button" className="text-sm underline" onClick={() => setTyped(false)}>Wróć do wyszukiwania</button>
    </div>
  );
  return (
    <div className="relative">
      <Field label={label} {...(hint ? { hint } : {})}><input className="field" autoComplete="off" value={chosen?.label ?? query} placeholder="Zacznij pisać nazwę" onChange={(event) => { setChosen(null); setQuery(event.target.value); }} /></Field>
      {!chosen ? <button type="button" className="mt-2 text-sm underline" onClick={() => setTyped(true)}>Nie ma jej na liście? Podaj współrzędne</button> : null}
      {open ? (
        <ul className="card absolute z-20 mt-1 max-h-64 w-full overflow-auto py-1 shadow-lg">
          {found.map((city) => <li key={`${city.label}${city.lat}`}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-sand" onClick={() => setChosen(city)}>{city.label}</button></li>)}
        </ul>
      ) : null}
      {chosen ? <><input type="hidden" name={name} value={chosen.name} /><input type="hidden" name="country" value={chosen.country} /><input type="hidden" name="lat" value={chosen.lat} /><input type="hidden" name="lng" value={chosen.lng} /></> : null}
    </div>
  );
}
