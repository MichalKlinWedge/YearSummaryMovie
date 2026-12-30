import type { AiConfig } from '@film/ai';
import { aiRuns, type Db, heartbeat, type Job, mediaFile, type Urls } from '@film/db';

import type { AssetServer } from './assets.ts';

/** Wszystko, czego potrzebuje zadanie. */
export type Context = {
  db: Db;
  assets: AssetServer;
  job: Job;
  /** Postęp 0–1 i opis kroku dla ekranu; przy okazji przedłuża blokadę zadania. */
  progress: (progress: number, step?: string) => Promise<void>;
  /** `null` bez klucza GEMINI_API_KEY. */
  ai: (purpose: string) => AiConfig | null;
  urls: Urls;
};

export function createContext(db: Db, assets: AssetServer, job: Job): Context {
  return {
    db, assets, job,
    progress: async (progress, step) => void (await heartbeat(db, job.id, { progress: Math.min(1, progress), ...(step ? { step: step.slice(0, 160) } : {}) })),
    ai: (purpose) => {
      const key = process.env.GEMINI_API_KEY?.trim();
      if (!key) return null;
      return { key, textModel: process.env.AI_MODEL_TEXT || undefined, speechModel: process.env.AI_MODEL_TTS || undefined, onUsage: async (usage) => void (await db.insert(aiRuns).values({ projectId: job.projectId, purpose, ...usage })) };
    },
    urls: { media: (item) => `${assets.base}/${mediaFile(item)}`, file: (path) => `${assets.base}/${path}` },
  };
}
