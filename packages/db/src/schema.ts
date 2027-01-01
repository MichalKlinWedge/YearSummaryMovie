import type { ConceptPick, LngLat, SceneParams } from '@film/core';
import { FACT_SOURCES, THEMES, TRAVEL_MODES, TRIP_KINDS } from '@film/core/enums';
import { boolean, customType, date, datetime, double, index, int, json, mysqlEnum, mysqlTable, primaryKey, text, tinyint, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';

/** Klucze to UUIDv7 w BINARY(16), w kodzie zwykły tekst. Czasy w UTC. Pola JSON sprawdza Zod przy zapisie. */

const uuid = customType<{ data: string; driverData: Buffer }>({
  dataType: () => 'binary(16)',
  toDriver: (value) => Buffer.from(value.replace(/-/g, ''), 'hex'),
  fromDriver: (value) => Buffer.from(value).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'),
});
const id = () => uuid('id').primaryKey().$defaultFn(newId);
const created = () => datetime('created_at', { mode: 'date', fsp: 3 }).notNull().$defaultFn(() => new Date());
const updated = () => datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().$defaultFn(() => new Date()).$onUpdateFn(() => new Date());

/** UUIDv7: rośnie z czasem, więc klucze nie rozrywają indeksu. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let time = Date.now();
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return Buffer.from(bytes).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export const users = mysqlTable('users', {
  id: id(),
  email: varchar('email', { length: 190 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: mysqlEnum('role', ['admin', 'user']).notNull().default('user'),
  /** Modele Gemini wybrane do tekstów i do lektora; `null` = dobiera aplikacja. */
  aiText: varchar('ai_text', { length: 80 }),
  aiSpeech: varchar('ai_speech', { length: 80 }),
  /** Numer konta Gemini (klucza z .env), z którego idą zapytania. */
  aiAccount: tinyint('ai_account').notNull().default(1),
  createdAt: created(),
});

export const sessions = mysqlTable('sessions', {
  tokenHash: varchar('token_hash', { length: 64 }).primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: datetime('expires_at', { mode: 'date' }).notNull(),
});

/** `shown_*`: środek miejscowości. Tylko on trafia do filmu i do AI, dokładny punkt służy wykrywaniu wyjazdów. */
export const homes = mysqlTable('homes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }).notNull(),
  country: varchar('country', { length: 2 }),
  lat: double('lat').notNull(),
  lng: double('lng').notNull(),
  shownLat: double('shown_lat').notNull(),
  shownLng: double('shown_lng').notNull(),
  from: date('valid_from', { mode: 'string' }),
  to: date('valid_to', { mode: 'string' }),
});

export type ProjectSettings = { homeKm?: number; farKm?: number; aiPhotos?: boolean; weather?: boolean; knownCountries?: string[]; next?: { title: string; when: string }[] };
export const projects = mysqlTable('year_projects', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  year: int('year').notNull(),
  title: varchar('title', { length: 160 }).notNull(),
  settings: json('settings').$type<ProjectSettings>().notNull(),
  /** Ostatnie propozycje koncepcji (AI albo z reguł). */
  concepts: json('concepts').$type<{ picks: ConceptPick[]; ai: boolean } | null>(),
  createdAt: created(),
}, (t) => [index('projects_user').on(t.userId, t.year)]);

export const trips = mysqlTable('trips', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 160 }).notNull(),
  start: date('start_date', { mode: 'string' }).notNull(),
  end: date('end_date', { mode: 'string' }).notNull(),
  kind: mysqlEnum('kind', TRIP_KINDS).notNull().default('inne'),
  rating: int('rating'),
  weight: double('weight'),
  state: mysqlEnum('state', ['proposed', 'confirmed', 'rejected']).notNull().default('proposed'),
  source: mysqlEnum('source', FACT_SOURCES).notNull(),
  externalId: varchar('external_id', { length: 64 }),
  createdAt: created(),
}, (t) => [index('trips_project').on(t.projectId, t.start), uniqueIndex('trips_external').on(t.projectId, t.externalId)]);

export const stops = mysqlTable('trip_stops', {
  id: id(),
  tripId: uuid('trip_id').notNull().references(() => trips.id, { onDelete: 'cascade' }),
  position: int('position').notNull(),
  name: varchar('name', { length: 160 }).notNull(),
  country: varchar('country', { length: 2 }),
  lat: double('lat').notNull(),
  lng: double('lng').notNull(),
  from: date('from_date', { mode: 'string' }),
  to: date('to_date', { mode: 'string' }),
}, (t) => [index('stops_trip').on(t.tripId, t.position)]);

/** Dodatkowe miejsce startu: stąd jedzie część osób, reszta wyrusza z domu. Punkt jest od razu tym, który widać w filmie. */
export const tripStarts = mysqlTable('trip_starts', {
  id: id(),
  tripId: uuid('trip_id').notNull().references(() => trips.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 160 }).notNull(),
  country: varchar('country', { length: 2 }),
  lat: double('lat').notNull(),
  lng: double('lng').notNull(),
}, (t) => [index('starts_trip').on(t.tripId)]);

/** Przejazd między postojami (`null` = dom, a przy `startId` tamto miejsce startu) albo ślad GPX (`track`). */
export const legs = mysqlTable('trip_legs', {
  id: id(),
  tripId: uuid('trip_id').notNull().references(() => trips.id, { onDelete: 'cascade' }),
  position: int('position').notNull(),
  fromStopId: uuid('from_stop_id').references(() => stops.id, { onDelete: 'cascade' }),
  toStopId: uuid('to_stop_id').references(() => stops.id, { onDelete: 'cascade' }),
  startId: uuid('start_id').references(() => tripStarts.id, { onDelete: 'cascade' }),
  mode: mysqlEnum('mode', TRAVEL_MODES).notNull(),
  km: double('km').notNull(),
  date: date('date', { mode: 'string' }),
  track: boolean('track').notNull().default(false),
  name: varchar('name', { length: 160 }),
  line: json('line').$type<LngLat[] | null>(),
  ascentM: int('ascent_m'),
  profile: json('profile').$type<{ km: number; ele: number }[] | null>(),
}, (t) => [index('legs_trip').on(t.tripId, t.position)]);

export const people = mysqlTable('people', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 80 }).notNull(),
  /** Zgoda na imię w filmie i w danych dla AI. */
  consent: boolean('consent').notNull().default(true),
}, (t) => [uniqueIndex('people_name').on(t.userId, t.name)]);

export const tripPeople = mysqlTable('trip_people', {
  tripId: uuid('trip_id').notNull().references(() => trips.id, { onDelete: 'cascade' }),
  personId: uuid('person_id').notNull().references(() => people.id, { onDelete: 'cascade' }),
  /** Skąd jedzie ta osoba; `null` = z domu. */
  startId: uuid('start_id').references(() => tripStarts.id, { onDelete: 'set null' }),
}, (t) => [primaryKey({ columns: [t.tripId, t.personId] })]);

export const media = mysqlTable('media', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  tripId: uuid('trip_id').references(() => trips.id, { onDelete: 'set null' }),
  type: mysqlEnum('type', ['photo', 'video']).notNull(),
  state: mysqlEnum('state', ['new', 'ready', 'failed']).notNull().default('new'),
  error: varchar('error', { length: 255 }),
  name: varchar('name', { length: 255 }).notNull(),
  /** Katalog pliku w `data/`: oryginał, wersja do filmu i miniatura. */
  dir: varchar('dir', { length: 255 }).notNull(),
  original: varchar('original', { length: 80 }).notNull(),
  sha256: varchar('sha256', { length: 64 }).notNull(),
  takenAt: datetime('taken_at', { mode: 'date' }),
  takenLocal: varchar('taken_local', { length: 19 }),
  tz: varchar('tz', { length: 64 }),
  lat: double('lat'),
  lng: double('lng'),
  /** Czas albo miejsce wzięte z dat wyjazdu, a nie z pliku. */
  guessed: boolean('guessed').notNull().default(false),
  width: int('width'),
  height: int('height'),
  seconds: double('seconds'),
  sharpness: double('sharpness'),
  dhash: varchar('dhash', { length: 16 }),
  score: double('score').notNull().default(0.5),
  favorite: boolean('favorite').notNull().default(false),
  hidden: boolean('hidden').notNull().default(false),
  hiddenWhy: mysqlEnum('hidden_why', ['user', 'duplicate', 'blurry']),
  caption: varchar('caption', { length: 255 }),
  createdAt: created(),
}, (t) => [uniqueIndex('media_sha').on(t.projectId, t.sha256), index('media_trip').on(t.tripId, t.takenAt)]);

export const mediaAnalysis = mysqlTable('media_analysis', {
  mediaId: uuid('media_id').primaryKey().references(() => media.id, { onDelete: 'cascade' }),
  description: varchar('description', { length: 500 }).notNull(),
  quality: double('quality').notNull(),
  model: varchar('model', { length: 80 }).notNull(),
  createdAt: created(),
});

export const notes = mysqlTable('notes', {
  id: id(),
  tripId: uuid('trip_id').notNull().references(() => trips.id, { onDelete: 'cascade' }),
  date: date('date', { mode: 'string' }),
  question: varchar('question', { length: 160 }),
  text: text('text').notNull(),
  source: mysqlEnum('source', FACT_SOURCES).notNull().default('user'),
  createdAt: created(),
}, (t) => [index('notes_trip').on(t.tripId)]);

export const facts = mysqlTable('facts', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  tripId: uuid('trip_id').references(() => trips.id, { onDelete: 'cascade' }),
  key: varchar('fact_key', { length: 190 }).notNull(),
  text: varchar('text', { length: 1000 }).notNull(),
  value: double('value'),
  unit: varchar('unit', { length: 16 }),
  source: mysqlEnum('source', FACT_SOURCES).notNull(),
  state: mysqlEnum('state', ['proposed', 'confirmed', 'rejected']).notNull(),
}, (t) => [uniqueIndex('facts_key').on(t.projectId, t.key)]);

export const films = mysqlTable('films', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  kind: mysqlEnum('kind', ['film', 'short']).notNull().default('film'),
  /** Nazwa scenariusza: na liście i na planszy tytułowej filmu. */
  name: varchar('name', { length: 160 }).notNull(),
  title: varchar('title', { length: 160 }).notNull(),
  concept: varchar('concept', { length: 32 }).notNull(),
  lengthS: int('length_s').notNull(),
  format: mysqlEnum('format', ['16:9', '9:16']).notNull(),
  tone: varchar('tone', { length: 32 }).notNull(),
  voice: varchar('voice', { length: 40 }).notNull(),
  theme: mysqlEnum('theme', THEMES).notNull(),
  subtitles: boolean('subtitles').notNull().default(true),
  music: json('music').$type<{ file: string; name: string; volume: number; skipS: number; bpm: number | null; /** Nastrój podkładu od aplikacji; brak przy własnym pliku. */ mood?: string } | null>(),
  /** Wyjazdy wybrane do filmu; `null` = wszystkie potwierdzone, także dodane później. */
  tripIds: json('trip_ids').$type<string[] | null>(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index('films_project').on(t.projectId)]);

export const scenes = mysqlTable('scenes', {
  id: id(),
  filmId: uuid('film_id').notNull().references(() => films.id, { onDelete: 'cascade' }),
  position: double('position').notNull(),
  type: varchar('type', { length: 24 }).notNull(),
  tripId: uuid('trip_id').references(() => trips.id, { onDelete: 'cascade' }),
  params: json('params').$type<SceneParams>().notNull(),
  text: text('text').notNull(),
  /** Zatwierdzony tekst: AI go nie zmieni. */
  locked: boolean('locked').notNull().default(false),
  factIds: json('fact_ids').$type<string[]>().notNull(),
}, (t) => [index('scenes_film').on(t.filmId, t.position)]);

/** Nagranie należy do tekstu (odcisk), nie do sceny: cofnięta poprawka znajduje stare nagranie. */
export const narrations = mysqlTable('narrations', {
  filmId: uuid('film_id').notNull().references(() => films.id, { onDelete: 'cascade' }),
  hash: varchar('hash', { length: 40 }).notNull(),
  file: varchar('file', { length: 255 }).notNull(),
  ms: int('ms').notNull(),
  model: varchar('model', { length: 80 }).notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.filmId, t.hash] })]);

/** Migawka filmu z chwili zlecenia renderu. */
export const filmVersions = mysqlTable('film_versions', {
  id: id(),
  filmId: uuid('film_id').notNull().references(() => films.id, { onDelete: 'cascade' }),
  number: int('number').notNull(),
  script: json('script').$type<unknown>().notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex('versions_number').on(t.filmId, t.number)]);

export const renders = mysqlTable('renders', {
  id: id(),
  filmId: uuid('film_id').notNull().references(() => films.id, { onDelete: 'cascade' }),
  versionId: uuid('version_id').notNull().references(() => filmVersions.id, { onDelete: 'cascade' }),
  quality: mysqlEnum('quality', ['draft', 'full']).notNull(),
  state: mysqlEnum('state', ['queued', 'running', 'done', 'failed']).notNull().default('queued'),
  progress: double('progress').notNull().default(0),
  step: varchar('step', { length: 160 }),
  file: varchar('file', { length: 255 }),
  bytes: double('bytes'),
  seconds: double('seconds'),
  error: varchar('error', { length: 1000 }),
  createdAt: created(),
}, (t) => [index('renders_film').on(t.filmId, t.createdAt)]);

export const JOB_TYPES = ['media', 'detect', 'photos_ai', 'concepts', 'script', 'voice', 'render', 'import_ep', 'weather', 'beat', 'facts'] as const;
export type JobType = (typeof JOB_TYPES)[number];
export const jobs = mysqlTable('jobs', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  type: mysqlEnum('type', JOB_TYPES).notNull(),
  data: json('data').$type<Record<string, unknown>>().notNull(),
  state: mysqlEnum('state', ['queued', 'running', 'done', 'failed']).notNull().default('queued'),
  progress: double('progress').notNull().default(0),
  step: varchar('step', { length: 160 }),
  attempts: int('attempts').notNull().default(0),
  runAfter: datetime('run_after', { mode: 'date', fsp: 3 }).notNull().$defaultFn(() => new Date()),
  lockedUntil: datetime('locked_until', { mode: 'date', fsp: 3 }),
  error: varchar('error', { length: 1000 }),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index('jobs_queue').on(t.state, t.runAfter), index('jobs_project').on(t.projectId, t.state)]);

export const aiRuns = mysqlTable('ai_runs', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  purpose: varchar('purpose', { length: 40 }).notNull(),
  account: tinyint('account').notNull().default(1),
  model: varchar('model', { length: 80 }).notNull(),
  inputTokens: int('input_tokens').notNull(),
  outputTokens: int('output_tokens').notNull(),
  ok: boolean('ok').notNull(),
  createdAt: created(),
}, (t) => [index('ai_project').on(t.projectId)]);

/** Dzienny limit modelu na danym koncie Gemini, podany przez Google przy ostatniej odmowie. */
export const aiLimits = mysqlTable('ai_limits', {
  account: tinyint('account').notNull().default(1),
  model: varchar('model', { length: 80 }).notNull(),
  daily: int('daily').notNull(),
  hitAt: datetime('hit_at', { mode: 'date', fsp: 3 }).notNull(),
}, (t) => [primaryKey({ columns: [t.account, t.model] })]);

export const shareLinks = mysqlTable('share_links', {
  id: id(),
  renderId: uuid('render_id').notNull().references(() => renders.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  expiresAt: datetime('expires_at', { mode: 'date' }).notNull(),
  createdAt: created(),
});
