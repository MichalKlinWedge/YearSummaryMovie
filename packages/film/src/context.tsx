import { MAP_BASE } from '@film/core';
import { createContext, useContext } from 'react';
import { useVideoConfig } from 'remotion';

import { THEME, type Theme } from './theme.ts';

export const Look = createContext<{ theme: Theme; mapBase: string }>({ theme: THEME.atlas, mapBase: MAP_BASE });

/** Motyw, wymiary i jednostka `u` (1 % krótszego boku), żeby układ działał w poziomie i w pionie. */
export function useLook() {
  const { theme, mapBase } = useContext(Look);
  const { width, height, durationInFrames, fps } = useVideoConfig();
  return { t: theme, mapBase, width, height, frames: durationInFrames, fps, u: Math.min(width, height) / 100, tall: height > width, low: (Math.min(width, height) / 100) * (height > width ? 22 : 13) };
}
