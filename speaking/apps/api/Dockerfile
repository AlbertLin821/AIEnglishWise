# syntax=docker/dockerfile:1

# ── 依賴層 ───────────────────────────────────────────
FROM node:22-alpine AS deps
RUN corepack enable
WORKDIR /app

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/i18n/package.json packages/i18n/
COPY packages/ui/package.json packages/ui/
COPY packages/ai/package.json packages/ai/
COPY apps/web/package.json apps/web/

RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile

# ── 建置層 ───────────────────────────────────────────
FROM deps AS builder
COPY . .

# Prisma client 必須先生成，TypeScript 才有 @prisma/client 的型別可用。
# 產生 client 不需要真的連線，但 prisma.config.ts 會讀 DATABASE_URL，所以給一個建置用的假值。
RUN pnpm --filter "@speakingwise/api^..." build \
  && DATABASE_URL="postgresql://build:build@localhost:5432/build" \
     pnpm --filter @speakingwise/api exec prisma generate \
  && pnpm --filter @speakingwise/api build

# ── 執行層 ───────────────────────────────────────────
FROM node:22-alpine AS runner
RUN corepack enable && apk add --no-cache ffmpeg
WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
# pnpm 的 isolated layout 把各套件放在自己的 node_modules，這些符號連結要一起帶過去
COPY --from=builder /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /app/packages/ai/package.json ./packages/ai/package.json
COPY --from=builder /app/packages/ai/dist ./packages/ai/dist
COPY --from=builder /app/packages/ai/node_modules ./packages/ai/node_modules

EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
