'use client';

import { type FilmProps, framesOf, PHOTO_LAYOUTS, type PhotoLayout, SCENE_LABEL, type SceneParams, type StoryScene, type TextIssue, type ViewType } from '@film/core';
import type { PlayerRef } from '@remotion/player';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { addScene, makeVoice, moveScene, proposeMusic, relayFilm, removeFilm, removeScene, saveFilm, saveScene, setMusic, writeTexts } from '@/actions/film';

import { FilmOptions, type Options, type Voice } from './film-options';
import type { TripChoice } from './trip-picker';
import { Act, ActionForm, Field, say, useAct } from './ui';

const Preview = dynamic(() => import('./preview'), { ssr: false, loading: () => <div className="aspect-video animate-pulse rounded-lg bg-sand" /> });

type EditorScene = StoryScene & { ms: number; dropped: boolean; unvoiced: boolean; /** Jest nagranie obecnego tekstu obecnym głosem. */ voiced: boolean; issues: TextIssue[]; facts: { id: string; text: string; used: boolean }[] };
type EditorTrip = { id: string; title: string; photos: { id: string; thumb: string }[]; clips: { id: string; seconds: number }[]; legs: { id: string; track: boolean; label: string; first: boolean }[] };
type Addable = { type: ViewType; tripIds: string[] | null }[];
type EditorFilm = Options & { id: string; name: string; kind: 'film' | 'short'; music: { name: string; volume: number; skipS: number; bpm: number | null; own: boolean } | null };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
/** Formularz ustawień; nazwa i przyciski zapisu są poza nim, na górze strony. */
const FORM = 'scenariusz';
const HEADED: ReadonlySet<ViewType> = new Set(['title', 'chapter', 'card', 'photos', 'track', 'clip', 'stats', 'star', 'countries', 'awards', 'about', 'next', 'outro', 'mosaic']);

export function Editor({ film, props, seconds, scenes, trips, choices, addable, voices, ai }: { film: EditorFilm; props: FilmProps; seconds: number; scenes: EditorScene[]; trips: EditorTrip[]; /** Wszystkie wyjazdy roku, także spoza filmu. */ choices: TripChoice[]; addable: Addable; voices: readonly Voice[]; ai: boolean }) {
  const player = useRef<PlayerRef>(null);
  const [selected, setSelected] = useState(scenes[0]?.key ?? null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [adding, setAdding] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const added = useRef<string | null>(null);
  const router = useRouter();
  const [, act] = useAct();
  const scene = scenes.find((each) => each.key === selected) ?? scenes[0];
  // Nowy obiekt przy każdym odświeżeniu przeładowałby podgląd, więc zmienia się tylko z treścią.
  const print = JSON.stringify(props);
  const stable = useMemo(() => JSON.parse(print) as FilmProps, [print]);
  const starts = new Map<string, number>();
  let frame = 0;
  for (const each of props.scenes) {
    starts.set(each.key, frame);
    frame += framesOf(each.ms);
  }
  const names = new Map(choices.map((trip) => [trip.id, trip.title]));
  const unvoiced = scenes.filter((each) => each.unvoiced && !each.dropped).length;
  const short = film.kind === 'short';
  const pick = (key: string) => {
    setSelected(key);
    const at = starts.get(key);
    // Kawałek za początkiem, żeby zamiast wejścia widać było scenę.
    if (at !== undefined) player.current?.seekTo(at + 24);
  };
  const label = (each: EditorScene) => `${SCENE_LABEL[each.type]}${each.tripId ? `: ${names.get(each.tripId) ?? 'usunięty wyjazd'}` : each.params.heading ? `: ${each.params.heading}` : ''}`;
  const remove = (each: EditorScene, i: number) => {
    if (!window.confirm(`Usunąć scenę ${i + 1} (${label(each)})${each.text ? ' razem z tekstem' : ''}?`)) return;
    if (each.key === scene?.key) setSelected((scenes[i + 1] ?? scenes[i - 1])?.key ?? null);
    act(() => removeScene(film.id, each.key));
  };
  // Nowa scena pojawia się na liście dopiero po odświeżeniu danych.
  useEffect(() => {
    if (!added.current || !scenes.some((each) => each.key === added.current)) return;
    list.current?.querySelector(`[data-scene="${added.current}"]`)?.scrollIntoView({ block: 'nearest' });
    added.current = null;
  }, [scenes, selected]);
  const save = async (state: Awaited<ReturnType<typeof saveFilm>>, form: FormData) => {
    const result = await saveFilm(film.id, state, form);
    if (!result?.value) return result;
    if (result.done) say(result.done);
    router.push(`/film/${result.value}`);
    return null;
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline gap-x-4"><h1>{film.name}</h1><p className="text-soft tabular-nums">{clock(seconds)}{!short && seconds < film.lengthS * 0.85 ? `, krócej niż ${clock(film.lengthS)}, bo tyle jest materiału` : ''}</p></div>
      <section className="card p-4" aria-label="Scenariusz">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-60 flex-1"><span className="label">Nazwa scenariusza</span><input key={film.name} form={FORM} name="name" className="field" defaultValue={film.name} maxLength={160} /></label>
          <button form={FORM} className="btn" disabled={unsaved}>Zapisz</button>
          <button form={FORM} name="copy" value="1" className="btn" disabled={unsaved}>Zapisz jako nowy</button>
          {short ? null : <button type="button" className="btn" disabled={unsaved} onClick={() => router.push(`/film/${film.id}/porownaj`)}>Porównaj sposoby opowieści</button>}
        </div>
        <p className="hint mt-2">{unsaved ? 'Najpierw zapisz albo cofnij zmiany w otwartej scenie.' : 'Scenariusz to wybrane wyjazdy, sceny, teksty, lektor, muzyka i ustawienia filmu. „Zapisz jako nowy” tworzy drugi z obecnymi ustawieniami, a ten zostawia bez zmian.'}</p>
      </section>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <div className="overflow-hidden rounded-xl bg-ink">{props.scenes.length > 0 ? <Preview props={stable} player={player} /> : <p className="p-8 text-center text-sm text-white">Dodaj pierwszą scenę.</p>}</div>
          {scene && !short ? <ScenePanel key={`${scene.key}${scene.text}${JSON.stringify(scene.params)}${scene.locked}`} film={film} scene={scene} trip={trips.find((trip) => trip.id === scene.tripId)} trips={trips} ai={ai} onRemove={() => remove(scene, scenes.indexOf(scene))} onUnsaved={setUnsaved} /> : null}
        </div>
        <div className="space-y-6">
          {short ? null : (
            <section className="card">
              <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
                <h2 className="mr-auto">Sceny ({scenes.length})</h2>
                <button type="button" className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}>Dodaj scenę</button>
                <Act run={writeTexts.bind(null, film.id, undefined)} ask="Napisać od nowa teksty wszystkich niezatwierdzonych scen?">Napisz teksty</Act>
                <Act className="btn" disabled={unvoiced === 0 || !ai} title={ai ? undefined : 'Lektor potrzebuje klucza GEMINI_API_KEY w pliku .env'} run={makeVoice.bind(null, film.id)}>{unvoiced > 0 ? `Nagraj lektora (${unvoiced})` : 'Lektor nagrany'}</Act>
              </div>
              {adding ? <AddScene film={film} scenes={scenes} label={label} current={scene} trips={trips} addable={addable} unsaved={unsaved} onClose={() => setAdding(false)} onAdded={(key) => { added.current = key; setSelected(key); setAdding(false); }} /> : null}
              {scenes.length === 0 ? <p className="hint p-4">Film nie ma scen. Dodaj pierwszą albo użyj „Ułóż sceny od nowa” w ustawieniach filmu.</p> : null}
              <ol ref={list} className="max-h-[34rem] overflow-y-auto p-2">
                {scenes.map((each, i) => (
                  <li key={each.key} data-scene={each.key} draggable onDragStart={() => setDragged(each.key)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (dragged && dragged !== each.key) act(() => moveScene(film.id, dragged, i)); setDragged(null); }} className={`flex items-center gap-1 ${dragged === each.key ? 'opacity-40' : ''}`}>
                    <button type="button" aria-current={each.key === scene?.key ? 'true' : undefined} onClick={() => pick(each.key)} className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${each.key === scene?.key ? 'bg-sand' : 'hover:bg-paper'} ${each.dropped ? 'text-soft' : ''}`}>
                      <span className="w-6 text-right text-xs text-soft tabular-nums">{i + 1}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{label(each)}</span>{each.text ? <span className="block truncate text-soft">{each.text}</span> : null}</span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {each.dropped ? <span className="pill">{each.tripId && !trips.some((trip) => trip.id === each.tripId) ? 'poza filmem' : 'brak danych'}</span> : each.issues.some((issue) => issue.level === 'error') ? <span className="pill bg-clay text-white">sprawdź</span> : each.locked ? <span className="pill">zatwierdzone</span> : null}
                        {each.voiced ? <span className="pill bg-sea text-white">nagrane</span> : each.unvoiced ? <span className="pill">do nagrania</span> : null}
                      </span>
                      <span className="text-xs text-soft tabular-nums">{clock(each.ms / 1000)}</span>
                    </button>
                    <button type="button" className="btn btn-quiet btn-icon" aria-label={`Usuń scenę ${i + 1}: ${label(each)}`} title="Usuń scenę" onClick={() => remove(each, i)}>×</button>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <Music film={film} />
          <details className="card p-5" open={short}>
            <summary className="font-display text-xl font-semibold">Ustawienia filmu</summary>
            <ActionForm id={FORM} action={save} submit="Zapisz" className="mt-4 space-y-4"><FilmOptions key={JSON.stringify(film.tripIds)} value={film} trips={choices} voices={voices} short={short} /></ActionForm>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
              {short ? <Act run={writeTexts.bind(null, film.id, undefined)} disabled={!ai}>Napisy od AI</Act> : <Act run={relayFilm.bind(null, film.id)} ask="Ułożyć sceny od nowa według sposobu opowieści i długości? Zatwierdzone teksty zostaną tam, gdzie scena się powtórzy, a sceny dodane ręcznie i własna kolejność znikną.">Ułóż sceny od nowa</Act>}
              <Act className="btn btn-quiet" run={removeFilm.bind(null, film.id)} ask="Usunąć ten scenariusz razem z nagraniami i gotowymi plikami?">Usuń scenariusz</Act>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

function ScenePanel({ film, scene, trip, trips, ai, onRemove, onUnsaved }: { film: EditorFilm; scene: EditorScene; trip: EditorTrip | undefined; trips: EditorTrip[]; ai: boolean; onRemove: () => void; onUnsaved: (unsaved: boolean) => void }) {
  const [text, setText] = useState(scene.text);
  const [params, setParams] = useState<SceneParams>(scene.params);
  const [pending, act] = useAct();
  const put = (change: { [K in keyof SceneParams]?: SceneParams[K] | undefined }) => setParams((old) => Object.fromEntries(Object.entries({ ...old, ...change }).filter(([, value]) => value !== undefined && value !== '')) as SceneParams);
  const changed = text !== scene.text || JSON.stringify(params) !== JSON.stringify(scene.params);
  const pool = trip?.photos ?? trips.flatMap((each) => each.photos);
  const choosing = ['photos', 'card', 'about', 'title', 'mosaic'].includes(scene.type);
  const legs = trip?.legs.filter((leg) => leg.track === (scene.type === 'track')) ?? [];
  useEffect(() => {
    onUnsaved(changed);
    return () => onUnsaved(false);
  }, [changed, onUnsaved]);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);
  const save = () => act(() => saveScene(film.id, scene.key, { ...(text !== scene.text ? { text } : {}), params }), () => say('Scena zapisana.'));
  return (
    <section className="card space-y-5 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto">{SCENE_LABEL[scene.type]}{trip ? `: ${trip.title}` : ''}</h2>
        <button type="button" className="btn btn-quiet" onClick={onRemove}>Usuń scenę</button>
      </div>
      {scene.dropped ? <p className="text-sm text-clay-deep">Ta scena nie pokaże się w filmie, {scene.tripId && !trip ? 'bo jej wyjazdu nie ma w tym filmie' : 'bo brakuje do niej danych'}.</p> : null}
      <div>
        <Field label="Tekst lektora"><textarea className="field" rows={4} maxLength={3000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Bez tekstu scena idzie z samą muzyką." /></Field>
        {scene.voiced || scene.unvoiced ? <p className="mt-2 text-sm text-soft">{text.trim() !== scene.text.trim() ? 'Po zapisaniu zmienionego tekstu lektora trzeba nagrać od nowa.' : scene.voiced ? 'Lektor nagrany.' : 'Lektor jeszcze nienagrany.'}</p> : null}
        <ul className="mt-2 space-y-1 text-sm">{text === scene.text ? scene.issues.map((issue) => <li key={issue.text} className={issue.level === 'error' ? 'font-medium text-clay-deep' : 'text-soft'}>{issue.text}</li>) : null}</ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <Act run={writeTexts.bind(null, film.id, scene.key)} {...(scene.locked ? { ask: 'Zastąpić zatwierdzony tekst nowym?' } : {})}>{ai ? 'Napisz od nowa z AI' : 'Napisz z faktów'}</Act>
          {scene.text ? <Act run={saveScene.bind(null, film.id, scene.key, { locked: !scene.locked })}>{scene.locked ? 'Cofnij zatwierdzenie' : 'Zatwierdź tekst'}</Act> : null}
        </div>
        {scene.facts.length > 0 ? <details className="mt-3 text-sm"><summary className="text-soft">Fakty do tej sceny ({scene.facts.length})</summary><ul className="mt-2 max-h-48 list-disc space-y-1 overflow-auto pl-5">{scene.facts.map((fact) => <li key={fact.id} className={fact.used ? 'font-medium' : ''}>{fact.text}{fact.used ? ' (użyty)' : ''}</li>)}</ul></details> : null}
      </div>
      {HEADED.has(scene.type) ? <Field label={scene.type === 'mosaic' ? 'Rok z mozaiki (cztery cyfry)' : 'Napis na ekranie'} hint="Puste pole daje napis z danych wyjazdu."><input className="field" maxLength={120} value={params.heading ?? ''} onChange={(event) => put({ heading: event.target.value })} /></Field> : null}
      {['chapter', 'about', 'title', 'outro'].includes(scene.type) ? <Field label="Drugi wiersz"><input className="field" maxLength={200} value={params.sub ?? ''} onChange={(event) => put({ sub: event.target.value })} /></Field> : null}
      {legs.length > 1 ? <Field label="Przejazd"><select className="field" value={params.legId ?? legs[0]!.id} onChange={(event) => put({ legId: event.target.value })}>{legs.map((leg) => <option key={leg.id} value={leg.id}>{leg.label}</option>)}</select></Field> : null}
      {scene.type === 'travel' ? <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-clay" checked={params.pass ?? false} onChange={(event) => put({ pass: event.target.checked || undefined })} />Karta pokładowa przed lotem</label> : null}
      {scene.type === 'clip' && trip ? <div className="grid gap-3 sm:grid-cols-3"><Field label="Klip"><select className="field" value={params.clipId ?? trip.clips[0]?.id} onChange={(event) => put({ clipId: event.target.value })}>{trip.clips.map((clip, i) => <option key={clip.id} value={clip.id}>Klip {i + 1}, {Math.round(clip.seconds)} s</option>)}</select></Field><Field label="Od sekundy"><input className="field" type="number" min={0} step={0.5} value={params.startS ?? ''} onChange={(event) => put({ startS: event.target.value === '' ? undefined : event.target.valueAsNumber })} /></Field><Field label="Ile sekund"><input className="field" type="number" min={1} max={30} value={params.lengthS ?? 5} onChange={(event) => put({ lengthS: event.target.value === '' ? undefined : event.target.valueAsNumber })} /></Field></div> : null}
      {scene.type === 'photos' ? <fieldset><legend className="label">Układ</legend><div className="flex flex-wrap gap-2">{PHOTO_LAYOUTS.map((layout: PhotoLayout) => <button key={layout} type="button" aria-pressed={(params.layout ?? 'kenburns') === layout} onClick={() => put({ layout })} className={`btn btn-plain ${(params.layout ?? 'kenburns') === layout ? 'border-ink bg-ink text-white hover:border-ink' : ''}`}>{{ kenburns: 'Pełny kadr', collage: 'Kolaż', polaroids: 'Polaroidy na mapie' }[layout]}</button>)}</div></fieldset> : null}
      {choosing && pool.length > 0 ? (
        <details>
          <summary className="text-sm font-medium">Zdjęcia: {params.photoIds ? `wybrane ${params.photoIds.length}` : 'wybór automatyczny'}</summary>
          <div className="mt-3 grid max-h-72 grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5 overflow-auto">
            {pool.map((photo) => {
              const at = params.photoIds?.indexOf(photo.id) ?? -1;
              return (
                <button key={photo.id} type="button" aria-pressed={at >= 0} aria-label={at >= 0 ? `Zdjęcie ${at + 1} w kolejności, usuń` : 'Dodaj zdjęcie'} onClick={() => { const now = params.photoIds ?? []; const next = at >= 0 ? now.filter((id) => id !== photo.id) : [...now, photo.id].slice(-40); put({ photoIds: next.length > 0 ? next : undefined }); }} className={`relative aspect-square overflow-hidden rounded-md ${at >= 0 ? 'ring-3 ring-clay ring-inset' : ''}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.thumb} alt="" loading="lazy" className={`-z-10 h-full w-full object-cover ${at >= 0 ? 'opacity-80' : ''}`} />
                  {at >= 0 ? <span className="absolute top-1 left-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-clay px-1 text-xs font-semibold text-white">{at + 1}</span> : null}
                </button>
              );
            })}
          </div>
          {params.photoIds ? <button type="button" className="btn mt-2" onClick={() => put({ photoIds: undefined })}>Wróć do wyboru automatycznego</button> : null}
        </details>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={!changed || pending} onClick={save}>Zapisz scenę</button>
        {changed ? <button type="button" className="btn btn-quiet" onClick={() => { setText(scene.text); setParams(scene.params); }}>Cofnij zmiany</button> : null}
      </div>
    </section>
  );
}

/** Lista podaje tylko sceny i wyjazdy, do których są dane. */
function AddScene({ film, scenes, label, current, trips, addable, unsaved, onClose, onAdded }: { film: EditorFilm; scenes: EditorScene[]; label: (scene: EditorScene) => string; current: EditorScene | undefined; trips: EditorTrip[]; addable: Addable; unsaved: boolean; onClose: () => void; onAdded: (key: string) => void }) {
  const [type, setType] = useState<ViewType>(addable.some((each) => each.type === 'photos') ? 'photos' : 'chapter');
  // Bez wyboru: wyjazd i miejsce zaznaczonej sceny.
  const [chosenTrip, setTrip] = useState<string | null>(null);
  const [chosenAfter, setAfter] = useState<string | null>(null);
  const trip = chosenTrip ?? current?.tripId;
  const after = chosenAfter === '' || scenes.some((each) => each.key === chosenAfter) ? chosenAfter! : (current?.key ?? '');
  const [pending, act] = useAct();
  const tripIds = addable.find((each) => each.type === type)?.tripIds ?? null;
  const fitting = trips.filter((each) => tripIds?.includes(each.id));
  const tripId = fitting.some((each) => each.id === trip) ? trip! : fitting[0]?.id;
  return (
    <div className="space-y-3 border-b border-line p-4">
      <Field label="Rodzaj sceny"><select className="field" value={type} onChange={(event) => setType(event.target.value as ViewType)}>{addable.map((each) => <option key={each.type} value={each.type}>{SCENE_LABEL[each.type]}</option>)}</select></Field>
      {tripIds ? <Field label="Wyjazd"><select className="field" value={tripId} onChange={(event) => setTrip(event.target.value)}>{fitting.map((each) => <option key={each.id} value={each.id}>{each.title}</option>)}</select></Field> : null}
      <Field label="Miejsce w filmie"><select className="field" value={after} onChange={(event) => setAfter(event.target.value)}><option value="">Na początku</option>{scenes.map((each, i) => <option key={each.key} value={each.key}>Po scenie {i + 1}. {label(each)}</option>)}</select></Field>
      <p className="hint">{unsaved ? 'Najpierw zapisz albo cofnij zmiany w otwartej scenie.' : 'Tekst, napisy i zdjęcia ustawisz w panelu sceny pod podglądem.'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={pending || unsaved} onClick={() => act(() => addScene(film.id, after || null, type, tripIds ? tripId : undefined), (result) => result.value && onAdded(result.value))}>Dodaj</button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Anuluj</button>
      </div>
    </div>
  );
}

function Music({ film }: { film: EditorFilm }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [, act] = useAct();
  async function upload(file: File) {
    setBusy(true);
    const answer = await fetch(`/api/films/${film.id}/muzyka`, { method: 'POST', body: file, headers: { 'x-file-name': encodeURIComponent(file.name) } }).then((response) => response.json() as Promise<{ error?: string }>).catch(() => ({ error: 'Połączenie przerwane.' }));
    setBusy(false);
    if (answer.error) say(answer.error, true);
    router.refresh();
  }
  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto">Muzyka</h2><Act run={proposeMusic.bind(null, film.id)} {...(film.music?.own ? { ask: 'Zastąpić Twój plik podkładem od aplikacji?' } : {})}>{film.music && !film.music.own ? 'Zaproponuj inną' : 'Zaproponuj'}</Act><button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Wgrywam…' : film.music?.own ? 'Zmień plik' : 'Dodaj plik'}</button></div>
      {film.music ? (
        <>
          <div className="flex items-center gap-2"><p className="mr-auto min-w-0 truncate text-sm">{film.music.name}{film.music.bpm ? `, ${Math.round(film.music.bpm)} uderzeń na minutę` : ''}</p><Act className="btn btn-quiet" run={setMusic.bind(null, film.id, { remove: true })}>Usuń</Act></div>
          {film.music.own ? null : <p className="hint">Skomponowany przez aplikację, więc film możesz publikować bez licencji na muzykę. Zamiast niego możesz dodać własny plik.</p>}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Głośność"><input key={film.music.volume} type="range" min={0} max={1} step={0.05} defaultValue={film.music.volume} className="w-full accent-clay" onPointerUp={(event) => { const volume = event.currentTarget.valueAsNumber; act(() => setMusic(film.id, { volume })); }} onKeyUp={(event) => { const volume = event.currentTarget.valueAsNumber; act(() => setMusic(film.id, { volume })); }} /></Field>
            <Field label="Zacznij od sekundy"><input key={film.music.skipS} type="number" min={0} className="field" defaultValue={film.music.skipS} onBlur={(event) => { const skipS = event.target.valueAsNumber; if (Number.isFinite(skipS) && skipS !== film.music?.skipS) act(() => setMusic(film.id, { skipS })); }} /></Field>
          </div>
        </>
      ) : <p className="hint">Aplikacja może skomponować podkład albo dodaj własny plik MP3, M4A, OGG, WAV lub FLAC (do publikacji wybierz utwór z licencją). Pod lektorem muzyka sama cichnie.</p>}
      <input ref={input} type="file" accept=".mp3,.m4a,.aac,.ogg,.wav,.flac" hidden aria-label="Plik z muzyką" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ''; }} />
    </section>
  );
}
