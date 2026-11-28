# syntax=docker/dockerfile:1
# Uma imagem só serve o app (node server.js) e o worker (tsx scripts/worker.ts): mesmo código, comandos diferentes.
FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma-tenant ./prisma-tenant
COPY prisma.config.ts prisma.tenant.config.ts ./
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Valores de mentira só para o build; os reais chegam em tempo de execução.
RUN BETTER_AUTH_SECRET=build-only BETTER_AUTH_URL=http://localhost:3000 npm run build

FROM node:22-alpine AS runner
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# node_modules completo: o prisma migrate deploy (identidade) e o worker (tsx) precisam dele.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/prisma-tenant ./prisma-tenant
COPY --from=build --chown=node:node /app/prisma.config.ts /app/prisma.tenant.config.ts /app/package.json /app/tsconfig.json ./
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/src ./src
# Pasta das fotos privadas: o volume vazio herda dono e permissão daqui; sem isso nasce do root e o app (node) não grava.
RUN mkdir -p /data/media && chown node:node /data/media
USER node
EXPOSE 3000
CMD ["node", "server.js"]
