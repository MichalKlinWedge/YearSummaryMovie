import { TRAVEL_MODES, TRIP_KINDS } from '@film/core';
import { z } from 'zod';

/** Plik roku z Expedition Plannera (albo innego programu): tylko to, co się wydarzyło, bez planów niezrobionych. */

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const At = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };
export const YearFile = z.object({
  format: z.literal('film-roku'),
  version: z.literal(1),
  year: z.number().int(),
  trips: z.array(z.object({
    id: z.string().min(1).max(64),
    title: z.string().min(1),
    start: Day,
    end: Day,
    kind: z.enum(TRIP_KINDS).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    /** `lodging`: nazwa to obiekt noclegowy, więc film pokaże najbliższą miejscowość. */
    stops: z.array(z.object({ id: z.string(), name: z.string().min(1), country: z.string().length(2).optional(), ...At, from: Day.optional(), to: Day.optional(), lodging: z.boolean().optional() })).max(60),
    /** `null` to dom. Bez `km` liczy się odległość w linii prostej. */
    legs: z.array(z.object({ from: z.string().nullable(), to: z.string().nullable(), mode: z.enum(TRAVEL_MODES), km: z.number().nonnegative().optional(), date: Day.optional() })).max(120).default([]),
    tracks: z.array(z.object({ name: z.string(), mode: z.enum(['walk', 'bike']).default('walk'), km: z.number().nonnegative(), date: Day.optional(), line: z.array(z.tuple([z.number(), z.number()])).min(2), ascentM: z.number().int().optional() })).max(100).default([]),
    people: z.array(z.string().min(1)).max(30).default([]),
    notes: z.array(z.object({ id: z.string(), date: Day.optional(), text: z.string().min(1) })).max(500).default([]),
    photos: z.array(z.object({ url: z.url(), name: z.string(), at: z.iso.datetime({ offset: true }).optional(), caption: z.string().optional() })).max(2000).default([]),
  })).max(200),
  next: z.array(z.object({ title: z.string().min(1), when: z.string() })).max(10).default([]),
});
export type YearFile = z.infer<typeof YearFile>;
