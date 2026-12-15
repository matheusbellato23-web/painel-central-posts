# Dockerfile otimizado para deploy no Coolify (Next.js + Prisma + SQLite)
FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_BASE_PATH=/portal/admin
ENV NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH}
ENV NEXT_TELEMETRY_DISABLED=1
RUN ./node_modules/.bin/prisma generate && ./node_modules/.bin/next build

FROM base AS runner
WORKDIR /app
ARG NEXT_PUBLIC_BASE_PATH=/portal/admin
ENV NODE_ENV=production
ENV NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH}
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV BIND_HOST="0.0.0.0"
ENV DATABASE_URL="file:/app/data/central.db"

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.mjs ./next.config.mjs
COPY --from=builder /app/server.js ./server.js

RUN mkdir -p /app/data /app/public/uploads

EXPOSE 3000

CMD ["node", "prisma/boot.js"]
