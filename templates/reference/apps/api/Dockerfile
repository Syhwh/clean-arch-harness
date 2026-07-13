FROM node:22-alpine

RUN corepack enable && corepack prepare pnpm@11.11.0 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/package.json
COPY apps/api/package.json apps/api/package.json
RUN pnpm install --frozen-lockfile

COPY packages/contracts packages/contracts
COPY apps/api apps/api

RUN pnpm --filter @incidentflow/contracts build \
  && pnpm --filter @incidentflow/api build

EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
