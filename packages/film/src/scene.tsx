import type { FilmScene } from '@film/core';

import { AboutScene, AwardsScene, CalendarScene, CardScene, ChapterScene, NextScene, OutroScene, StatsScene, TitleScene } from './scenes/cards.tsx';
import { CountriesScene, EarthScene, StarScene, TrackScene } from './scenes/maps.tsx';
import { BeatScene, ClipScene, MonthsScene, MosaicScene, PhotosScene } from './scenes/photos.tsx';
import { TravelScene } from './scenes/travel.tsx';

export function SceneView({ scene: { view } }: { scene: FilmScene }) {
  switch (view.type) {
    case 'title': return <TitleScene view={view} />;
    case 'chapter': return <ChapterScene view={view} />;
    case 'travel': return <TravelScene view={view} />;
    case 'card': return <CardScene view={view} />;
    case 'photos': return <PhotosScene view={view} />;
    case 'track': return <TrackScene view={view} />;
    case 'clip': return <ClipScene view={view} />;
    case 'stats': return <StatsScene view={view} />;
    case 'calendar': return <CalendarScene view={view} />;
    case 'star': return <StarScene view={view} />;
    case 'countries': return <CountriesScene view={view} />;
    case 'awards': return <AwardsScene view={view} />;
    case 'earth': return <EarthScene view={view} />;
    case 'months': return <MonthsScene view={view} />;
    case 'mosaic': return <MosaicScene view={view} />;
    case 'about': return <AboutScene view={view} />;
    case 'next': return <NextScene view={view} />;
    case 'beat': return <BeatScene view={view} />;
    case 'outro': return <OutroScene view={view} />;
  }
}
