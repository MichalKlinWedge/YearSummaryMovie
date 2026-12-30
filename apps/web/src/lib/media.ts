import 'server-only';

import { photoTokens } from '@film/ai';
import { counted, formatNumber } from '@film/core';
import { type Db, media, mediaAnalysis } from '@film/db';
import { and, asc, count, eq, isNotNull, isNull, type SQL } from 'drizzle-orm';

import type { GridItem } from '@/components/media-grid';

export async function gridItems(db: Db, where: SQL | undefined, limit = 300, offset = 0): Promise<{ items: GridItem[]; total: number }> {
  const [rows, [all]] = await Promise.all([
    db.select({ item: media, description: mediaAnalysis.description }).from(media).leftJoin(mediaAnalysis, eq(mediaAnalysis.mediaId, media.id)).where(where).orderBy(asc(media.takenAt), asc(media.id)).limit(limit).offset(offset),
    db.select({ n: count() }).from(media).where(and(where)),
  ]);
  return { total: all!.n, items: rows.map(({ item, description }) => ({ id: item.id, type: item.type, name: item.name, when: item.takenLocal, favorite: item.favorite, hidden: item.hidden, why: item.hiddenWhy, caption: item.caption, tripId: item.tripId, guessed: item.guessed, description, ready: item.state === 'ready', error: item.error })) };
}

/** Pytanie przed wysłaniem zdjęć do AI: ile ich jest i ile tokenów to mniej więcej zajmie. */
export async function photoAiAsk(db: Db, projectId: string): Promise<string> {
  const [waiting] = await db.select({ n: count() }).from(media).leftJoin(mediaAnalysis, eq(mediaAnalysis.mediaId, media.id))
    .where(and(eq(media.projectId, projectId), eq(media.type, 'photo'), eq(media.state, 'ready'), eq(media.hidden, false), isNotNull(media.tripId), isNull(mediaAnalysis.mediaId)));
  const { input, output } = photoTokens(waiting!.n);
  return waiting!.n === 0 ? 'Wszystkie zdjęcia z wyjazdów są już ocenione. Sprawdzić jeszcze raz?' : `Wysłać do Google ${counted(waiting!.n, 'miniaturę', 'miniatury', 'miniatur')}? To około ${formatNumber(input)} tokenów wejścia i ${formatNumber(output)} wyjścia.`;
}
