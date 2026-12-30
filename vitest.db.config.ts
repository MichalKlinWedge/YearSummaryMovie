import { defineConfig } from 'vitest/config';

/** Testy na prawdziwym MySQL (`npm run db:up`); każdy zakłada własnego użytkownika i po sobie sprząta. */
export default defineConfig({ test: { include: ['**/*.db.test.ts'], exclude: ['**/node_modules/**'], env: { MIGRATIONS_DIR: 'packages/db/migrations' } } });
