# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
ENV HUSKY=0
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
RUN --mount=type=secret,id=registry_ca,required=false \
  if [ -r /run/secrets/registry_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca; fi; \
  npm install --global pnpm@11.25.0
WORKDIR /workspace
COPY . .
RUN --mount=type=secret,id=registry_ca,required=false \
  if [ -r /run/secrets/registry_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca; fi; \
  pnpm install --frozen-lockfile && pnpm db:generate && pnpm build && rm -rf /pnpm/store
RUN chown -R node:node /workspace
USER node
