# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS tooling

ENV COREPACK_HOME=/opt/corepack

RUN corepack enable \
    && corepack install --global pnpm@12.30.1 \
    && mkdir -p /workspace/node_modules /workspace/apps/game/node_modules /workspace/packages/contracts/node_modules /workspace/packages/simulation/node_modules /workspace/packages/voxels/node_modules /workspace/packages/generation/node_modules \
    && chown -R node:node /workspace /opt/corepack

WORKDIR /workspace
COPY --chmod=755 scripts/container-entrypoint.sh /usr/local/bin/voxel-strike-entrypoint
USER node
RUN pnpm --version
ENTRYPOINT ["/usr/local/bin/voxel-strike-entrypoint"]

FROM tooling AS build
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/game/package.json ./apps/game/package.json
COPY --chown=node:node packages/contracts/package.json ./packages/contracts/package.json
COPY --chown=node:node packages/simulation/package.json ./packages/simulation/package.json
COPY --chown=node:node packages/voxels/package.json ./packages/voxels/package.json
COPY --chown=node:node packages/generation/package.json ./packages/generation/package.json
RUN pnpm install --frozen-lockfile
COPY --chown=node:node . .
RUN pnpm check

FROM mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe AS browser-tests

ENV COREPACK_HOME=/opt/corepack

# Use the same pinned Node/Corepack runtime as development and CI builds.
COPY --from=tooling /usr/local/bin/node /usr/local/bin/node
COPY --from=tooling /usr/local/lib/node_modules/corepack /usr/local/lib/node_modules/corepack
COPY --from=tooling /opt/corepack /opt/corepack
RUN node /usr/local/lib/node_modules/corepack/dist/corepack.js enable --install-directory /usr/local/bin \
    && pnpm --version \
    && node --version

WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/game/package.json ./apps/game/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY packages/simulation/package.json ./packages/simulation/package.json
COPY packages/voxels/package.json ./packages/voxels/package.json
COPY packages/generation/package.json ./packages/generation/package.json
RUN pnpm install --frozen-lockfile
COPY . .

CMD ["pnpm", "test:e2e"]
