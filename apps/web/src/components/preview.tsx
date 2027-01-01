'use client';

import { type FilmProps, filmFrames, FPS, FRAME } from '@film/core';
import { Film } from '@film/film';
import { Player, type PlayerRef } from '@remotion/player';
import type { RefObject } from 'react';

/** Podgląd: ta sama kompozycja co w renderze, odtwarzana w przeglądarce. */
export default function Preview({ props, player, start = 0 }: { props: FilmProps; player: RefObject<PlayerRef | null>; /** Klatka widoczna przed odtworzeniem. */ start?: number }) {
  const { width, height } = FRAME[props.format];
  return <Player ref={player} component={Film} inputProps={props} durationInFrames={Math.max(1, filmFrames(props.scenes))} fps={FPS} initialFrame={start} compositionWidth={width} compositionHeight={height} controls acknowledgeRemotionLicense numberOfSharedAudioTags={6} style={{ width: '100%', maxHeight: '70vh', aspectRatio: `${width} / ${height}` }} />;
}
