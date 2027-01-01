import { type AiConfig, geminiAccount } from '@film/ai';
import { aiRuns, type Db, heartbeat, type Job, mediaFile, projects, saveLimit, type Urls, users } from '@film/db';
import { eq } from 'drizzle-orm';

import type { AssetServer } from './assets.ts';

/** Wszystko, czego potrzebuje zadanie. */
export type Context = {
  db: Db;
  assets: AssetServer;
  job: Job;
  /** Postęp 0–1 i opis kroku dla ekranu; przy okazji przedłuża blokadę zadania. */
  progress: (progress: number, step?: string) => Promise<void>;
  /** Konto Gemini i modele wybrane w ustawieniach; `null` bez klucza w .env. */
  ai: (purpose: string) => AiConfig | null;
  urls: Urls;
};

export async function createContext(db: Db, assets: AssetServer, job: Job): Promise<Context> {
  const [chosen] = await db.select({ account: users.aiAccount, text: users.aiText, speech: users.aiSpeech }).from(projects).innerJoin(users, eq(users.id, projects.userId)).where(eq(projects.id, job.projectId));
  return {
    db, assets, job,
    progress: async (progress, step) => void (await heartbeat(db, job.id, { progress: Math.min(1, progress), ...(step ? { step: step.slice(0, 160) } : {}) })),
    ai: (purpose) => {
      const account = geminiAccount(chosen?.account);
      if (!account) return null;
      return { key: account.key, textModel: process.env.AI_MODEL_TEXT || undefined, speechModel: process.env.AI_MODEL_TTS || undefined, firstText: chosen?.text ?? undefined, firstSpeech: chosen?.speech ?? undefined, onUsage: async (usage) => void (await db.insert(aiRuns).values({ projectId: job.projectId, purpose, account: account.id, ...usage })), onLimit: async (model, daily) => void (await saveLimit(db, account.id, model, daily)) };
    },
    urls: { media: (item) => `${assets.base}/${mediaFile(item)}`, file: (path) => `${assets.base}/${path}` },
  };
}
