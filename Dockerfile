FROM node:24-bookworm-slim AS code
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/film/package.json packages/film/
RUN npm ci --no-audit --no-fund
COPY . .
RUN mkdir -p data && chown node:node data

FROM code AS web
RUN npm run build --workspace apps/web && chown -R node:node apps/web/.next
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/web
CMD ["node", "../../node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", "3100"]

FROM code AS worker
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
      libnss3 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 libasound2 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 libgbm1 libcups2 libcairo2 libpango-1.0-0 \
  && rm -rf /var/lib/apt/lists/*
# Chromium do renderu trafia do obrazu, żeby pierwszy film nie czekał na pobieranie. Remotion szuka go w katalogu startu.
WORKDIR /app/apps/worker
RUN mkdir -p node_modules && node --input-type=module -e "import { ensureBrowser } from '@remotion/renderer'; await ensureBrowser()" && chown -R node:node node_modules
ENV NODE_ENV=production
USER node
CMD ["node", "src/main.ts"]
