'use server';

import { geminiAccounts } from '@film/ai';
import { cityNear, homes, openDb, people, projects, users } from '@film/db';
import { and, count, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { act, Day, placeFrom, type Result, Said, text } from '@/lib/action';
import { checkPassword, endSession, hashPassword, requireUser, startSession } from '@/lib/server';

const Email = z.email('Podaj poprawny adres e-mail.').max(190).transform((value) => value.toLowerCase());
const Password = z.string().min(10, 'Hasło musi mieć co najmniej 10 znaków.').max(200);

/** Pierwsze konto (administrator). Działa tylko, dopóki nie ma żadnego. */
export async function setUp(_: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const db = await openDb();
    const [email, password] = [Email.parse(text(form, 'email')), Password.parse(String(form.get('password') ?? ''))];
    const [known] = await db.select({ n: count() }).from(users);
    if (known!.n > 0) throw new Said('Konto już istnieje, zaloguj się.');
    await db.insert(users).values({ email, passwordHash: await hashPassword(password), role: 'admin' });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    await startSession(db, user!.id);
    redirect('/ustawienia');
  });
}

/** Proste hamowanie prób: po 8 błędach z rzędu dla adresu 15 minut przerwy. */
const failures = new Map<string, { n: number; until: number }>();

export async function logIn(_: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const db = await openDb();
    const email = text(form, 'email').toLowerCase();
    const slow = failures.get(email);
    if (slow && slow.n >= 8 && slow.until > Date.now()) throw new Said('Za dużo prób. Spróbuj za kilkanaście minut.');
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (!(await checkPassword(String(form.get('password') ?? ''), user?.passwordHash))) {
      if (failures.size > 1000) failures.clear();
      failures.set(email, { n: (slow && slow.until > Date.now() ? slow.n : 0) + 1, until: Date.now() + 15 * 60_000 });
      throw new Said('Zły adres albo hasło.');
    }
    failures.delete(email);
    await startSession(db, user!.id);
    redirect('/');
  });
}

export async function logOut(): Promise<void> {
  await endSession(await openDb());
  redirect('/login');
}

export async function changePassword(_: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    if (!(await checkPassword(String(form.get('old') ?? ''), row!.passwordHash))) throw new Said('Obecne hasło jest inne.');
    await db.update(users).set({ passwordHash: await hashPassword(Password.parse(String(form.get('password') ?? ''))) }).where(eq(users.id, user.id));
    return { done: 'Hasło zmienione.' };
  });
}

export async function addUser(_: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    if (user.role !== 'admin') throw new Said('Konta dodaje administrator.');
    const [email, password] = [Email.parse(text(form, 'email')), Password.parse(String(form.get('password') ?? ''))];
    const [known] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (known) throw new Said('Takie konto już jest.');
    await db.insert(users).values({ email, passwordHash: await hashPassword(password) });
    return { done: 'Konto dodane.' };
  });
}

const ModelId = z.string().regex(/^[\w.-]{0,80}$/, 'Wybierz model z listy.');
/** Pusty wybór = model dobiera aplikacja. */
export async function saveModels(_: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    const [aiText, aiSpeech] = [ModelId.parse(text(form, 'aiText')), ModelId.parse(text(form, 'aiSpeech'))];
    await db.update(users).set({ aiText: aiText || null, aiSpeech: aiSpeech || null }).where(eq(users.id, user.id));
    return { done: 'Zapisane. Uruchom zadanie jeszcze raz.' };
  });
}

/** Konto Gemini dla następnych zadań; trwające kończą na poprzednim. */
export async function chooseGemini(id: number): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    const account = geminiAccounts().find((each) => each.id === id);
    if (!account) throw new Said('Nie ma klucza tego konta w pliku .env.');
    await db.update(users).set({ aiAccount: account.id }).where(eq(users.id, user.id));
    return { done: `Następne zadania pójdą z konta „${account.name}”.` };
  });
}

const Home = z.object({ name: z.string().min(1, 'Wybierz miejscowość z listy.').max(120), lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), from: Day.nullable(), to: Day.nullable() });
/** Dokładny punkt służy tylko wykrywaniu; w filmie i dla AI jest środek miejscowości, a przy wpisanych współrzędnych punkt zaokrąglony do ok. 1 km. */
export async function addHome(_: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    const place = placeFrom(form);
    if (!place) throw new Said('Wybierz miejscowość z listy albo podaj współrzędne.');
    const home = Home.parse({ name: place.name, lat: place.lat, lng: place.lng, from: text(form, 'from') || null, to: text(form, 'to') || null });
    if (home.from && home.to && home.from > home.to) throw new Said('Koniec jest przed początkiem.');
    const city = place.typed ? null : cityNear(home, 15);
    const rough = (value: number) => Math.round(value * 100) / 100;
    const shown = place.typed ? { lat: rough(home.lat), lng: rough(home.lng) } : (city ?? home);
    await db.insert(homes).values({ userId: user.id, ...home, country: city?.country ?? place.country, shownLat: shown.lat, shownLng: shown.lng });
    return { done: 'Dom zapisany.' };
  });
}
export async function removeHome(id: string): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    await db.delete(homes).where(and(eq(homes.id, id), eq(homes.userId, user.id)));
  });
}

export async function setConsent(id: string, consent: boolean): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    await db.update(people).set({ consent }).where(and(eq(people.id, id), eq(people.userId, user.id)));
  });
}
export async function removePerson(id: string): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    await db.delete(people).where(and(eq(people.id, id), eq(people.userId, user.id)));
  });
}

export async function addYear(_: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, user } = await requireUser();
    const year = z.coerce.number().int().min(1950, 'Podaj rok.').max(2100, 'Podaj rok.').parse(text(form, 'year'));
    const title = (text(form, 'title') || `Nasz rok ${year}`).slice(0, 160);
    await db.insert(projects).values({ userId: user.id, year, title, settings: {} });
    const [row] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.userId, user.id), eq(projects.year, year), eq(projects.title, title)));
    redirect(`/rok/${row!.id}`);
  });
}
