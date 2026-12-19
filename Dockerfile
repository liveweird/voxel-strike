# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS tooling

ENV COREPACK_HOME=/opt/corepack

RUN corepack enable \
    && corepack install --global pnpm@12.30.1 \
    && mkdir -p /workspace/node_modules /workspace/apps/game/node_modules \
    && chown -R node:node /workspace /opt/corepack

WORKDIR /workspace
USER node
RUN pnpm --version

FROM tooling AS build
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/game/package.json ./apps/game/package.json
RUN pnpm install --frozen-lockfile
COPY --chown=node:node apps/game ./apps/game
RUN pnpm check
