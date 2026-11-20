FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/ ./
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate && npm run build
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
WORKDIR /app/speaking
COPY speaking/ ./
RUN pnpm install --frozen-lockfile
RUN pnpm --filter '@speakingwise/api^...' build \
 && DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @speakingwise/api exec prisma generate \
 && pnpm --filter @speakingwise/api build \
 && pnpm --filter '@speakingwise/web^...' build \
 && pnpm --filter @speakingwise/web build
WORKDIR /app/client
RUN VITE_API_URL= npm run build
COPY deploy/hpserver/bootstrap.cjs /app/bootstrap.cjs
COPY deploy/hpserver/audio-manifest.json /app/audio-manifest.json
WORKDIR /app

FROM build AS runtime
ENV NODE_ENV=production
CMD ["node", "/app/server/dist/src/main.js"]

FROM nginx:1.28-alpine AS gateway
COPY --from=build /app/client/dist/ /usr/share/nginx/html/
COPY --from=build /app/speaking/apps/web/dist/ /usr/share/nginx/html/speaking/
COPY deploy/hpserver/nginx.conf /etc/nginx/conf.d/default.conf
