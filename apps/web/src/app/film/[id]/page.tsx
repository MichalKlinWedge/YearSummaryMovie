import { hasGemini, VOICES } from '@film/ai';
import { allLegs, checkNarration, factsOf, filmFrames, FPS, onlyTrips, outboundLeg, sceneChoices, sceneFacts, TRAVEL_LABEL } from '@film/core';
import { activity, filmVersions, loadFacts, loadFilm, loadYear, missingWith, renders, shareLinks } from '@film/db';
import { and, desc, eq, gt, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';

import { Activity } from '@/components/activity';
import { Editor } from '@/components/editor';
import { Renders } from '@/components/renders';
import { Shell } from '@/components/shell';
import { ownFilm, tripChoices, webUrls } from '@/lib/server';

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await ownFilm((await params).id)).film.name };
}

export default async function FilmPage({ params }: Props) {
  const { db, project, film: row } = await ownFilm((await params).id);
  const urls = webUrls(row.id);
  const data = onlyTrips(await loadYear(db, project.id, urls), row.tripIds);
  const [{ film, story, props, missingVoice, dropped, recorded }, known, files, jobs, choices] = await Promise.all([
    loadFilm(db, row.id, urls, { data }), loadFacts(db, project.id),
    db.select({ render: renders, number: filmVersions.number }).from(renders).innerJoin(filmVersions, eq(filmVersions.id, renders.versionId)).where(eq(renders.filmId, row.id)).orderBy(desc(renders.createdAt)),
    activity(db, project.id), tripChoices(db, project.id),
  ]);
  const facts = factsOf(known, data);
  const shared = files.length > 0 ? await db.select({ renderId: shareLinks.renderId, until: shareLinks.expiresAt }).from(shareLinks).where(and(inArray(shareLinks.renderId, files.map((each) => each.render.id)), gt(shareLinks.expiresAt, new Date()))) : [];
  const extra = [String(project.year), String(project.year + 1), film.title, film.name, data.home.name];
  const spoken = props.scenes.some((scene) => scene.text.trim() !== '');
  const shown = new Map(props.scenes.map((scene) => [scene.key, scene]));
  return (
    <Shell crumbs={[{ href: `/rok/${project.id}`, label: project.title }, { href: `/rok/${project.id}/filmy`, label: 'Filmy' }]}>
      <Activity projectId={project.id} first={jobs} />
      <Editor
        film={{ id: film.id, kind: film.kind, name: film.name, title: film.title, concept: film.concept, lengthS: film.lengthS, format: film.format, tone: film.tone, voice: film.voice, theme: film.theme, subtitles: film.subtitles, tripIds: film.tripIds, music: film.music ? { name: film.music.name, volume: film.music.volume, skipS: film.music.skipS, bpm: film.music.bpm, own: !film.music.mood } : null }}
        props={props}
        seconds={filmFrames(props.scenes) / FPS}
        ai={hasGemini()}
        voices={VOICES.map((voice) => ({ ...voice, ...(spoken ? { missing: missingWith({ story, dropped, recorded }, voice.name) } : {}) }))}
        choices={choices}
        addable={sceneChoices(data)}
        scenes={story.map((scene) => {
          const usable = sceneFacts(scene, facts);
          return {
            ...scene, ms: shown.get(scene.key)?.ms ?? 0, dropped: dropped.includes(scene.key), unvoiced: missingVoice.includes(scene.key), voiced: Boolean(shown.get(scene.key)?.audio),
            // Scena „O miejscu” może mówić rzeczy spoza faktów, ale liczby nadal muszą się zgadzać.
            issues: checkNarration(scene.text, usable, extra).filter((issue) => scene.type !== 'about' || issue.level === 'error'),
            facts: usable.map((fact) => ({ id: fact.id, text: fact.text, used: scene.factIds.includes(fact.id) })),
          };
        })}
        trips={data.trips.map((trip) => ({
          id: trip.id, title: trip.title, photos: trip.photos.map((photo) => ({ id: photo.id, thumb: photo.url.replace('film.jpg', 'thumb.jpg') })), clips: trip.clips.map((clip) => ({ id: clip.id, seconds: clip.seconds })),
          legs: allLegs(trip).map((leg) => ({ id: leg.id, track: leg.track, label: leg.track ? (leg.name ?? 'Ślad') : `${leg.from.name} → ${leg.to.name} (${TRAVEL_LABEL[leg.mode]})`, first: outboundLeg(trip)?.id === leg.id })),
        }))}
      />
      <Renders filmId={film.id} items={files.map(({ render, number }) => ({ id: render.id, number, quality: render.quality, state: render.state, progress: render.progress, step: render.step, error: render.error, bytes: render.bytes, seconds: render.seconds, when: render.createdAt.toISOString(), sharedUntil: shared.find((link) => link.renderId === render.id)?.until.toISOString() ?? null }))} missingVoice={missingVoice.length} errors={story.filter((scene) => !dropped.includes(scene.key) && scene.type !== 'about' && checkNarration(scene.text, sceneFacts(scene, facts), extra).some((issue) => issue.level === 'error')).length} />
    </Shell>
  );
}
