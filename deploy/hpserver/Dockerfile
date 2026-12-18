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
COPY speaking/package.json speaking/pnpm-workspace.yaml speaking/pnpm-lock.yaml speaking/.npmrc ./
COPY speaking/apps/accounts/package.json apps/accounts/
COPY speaking/apps/api/package.json apps/api/
COPY speaking/apps/web/package.json apps/web/
COPY speaking/packages/ai/package.json packages/ai/
COPY speaking/packages/shared/package.json packages/shared/
COPY speaking/packages/ui/package.json packages/ui/
COPY speaking/packages/i18n/package.json packages/i18n/
RUN pnpm install --frozen-lockfile
COPY speaking/ ./
RUN pnpm --filter '@speakingwise/api^...' build \
 && DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @speakingwise/api exec prisma generate \
 && pnpm --filter @speakingwise/api build \
 && DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @speakingwise/accounts exec prisma generate \
 && pnpm --filter @speakingwise/accounts build \
 && test -f apps/accounts/dist/main.js \
 && node -e "require(process.argv[1])" ./apps/accounts/dist/generated/prisma/libquery_engine-*.so.node \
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

FROM runtime AS accounts
WORKDIR /app/speaking/apps/accounts
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "dist/main.js"]

FROM nginx:1.28-alpine AS gateway
COPY --from=build /app/client/dist/ /usr/share/nginx/html/
COPY --from=build /app/speaking/apps/web/dist/ /usr/share/nginx/html/speaking/
COPY deploy/hpserver/nginx.conf /etc/nginx/conf.d/default.conf
