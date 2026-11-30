# Herdsay — Next.js standalone + Prisma (PostgreSQL)
FROM node:20-alpine AS deps
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:20-alpine AS builder
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npx next build

FROM node:20-alpine AS runner
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Prisma CLI only for `migrate deploy` at start-up
RUN npm install -g prisma@5.22.0 --no-audit --no-fund
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
# standalone output does not include public/ — images, icons, logo
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
EXPOSE 3000
# Migrate, then start. Seeding runs inside the server on start (src/instrumentation.ts),
# idempotently, so no separate seed step or ts runtime is needed in the image.
CMD ["sh", "-c", "prisma migrate deploy && node server.js"]
