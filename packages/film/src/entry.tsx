import { MAP_BASE } from '@film/core';
import { Composition, registerRoot } from 'remotion';

import { Scene, sceneMeta, type SceneProps } from './film.tsx';

const empty: SceneProps = { theme: 'atlas', format: '16:9', subtitles: true, mapBase: MAP_BASE, scene: { key: 'pusta', ms: 1000, text: '', view: { type: 'chapter', heading: 'Film roku' } } };

registerRoot(() => <Composition id="scena" component={Scene} calculateMetadata={sceneMeta} defaultProps={empty} width={1920} height={1080} fps={30} durationInFrames={30} />);
