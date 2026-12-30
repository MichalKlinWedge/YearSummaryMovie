import type { NextConfig } from 'next';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Jeden plik .env dla całego repozytorium, wspólny z workerem.
const env = path.resolve(process.cwd(), '../../.env');
if (existsSync(env)) process.loadEnvFile(env);

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  // Czytają pliki obok siebie (lista miast) albo sterują siecią: zostają zwykłymi modułami Node.
  serverExternalPackages: ['all-the-cities', '@photostructure/tz-lookup', 'mysql2'],
  headers: async () => [{ source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'same-origin' }] }],
};
export default config;
