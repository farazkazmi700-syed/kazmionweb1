# syntax=docker/dockerfile:1
ARG WORKSPACE_IMAGE=workspace
FROM redis:7.2-bookworm AS redis-runtime
FROM nginx:stable-bookworm AS web-runtime
FROM axllent/mailpit:v1.27 AS mail-runtime

FROM node:22-bookworm-slim AS workspace
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
ENV HUSKY=0
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
RUN --mount=type=secret,id=registry_ca,required=false \
  if [ -r /run/secrets/registry_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca; fi; \
  npm install --global pnpm@11.25.0
ARG SITE_URL
ARG GA4_MEASUREMENT_ID
ARG GOOGLE_SITE_VERIFICATION
ENV SITE_URL=$SITE_URL GA4_MEASUREMENT_ID=$GA4_MEASUREMENT_ID GOOGLE_SITE_VERIFICATION=$GOOGLE_SITE_VERIFICATION
WORKDIR /workspace
COPY . .
RUN --mount=type=secret,id=registry_ca,required=false \
  if [ -r /run/secrets/registry_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca; fi; \
  pnpm config set fetch-retries 5 && \
  pnpm config set fetch-retry-mintimeout 10000 && \
  pnpm config set fetch-retry-maxtimeout 120000 && \
  pnpm config set fetch-timeout 300000 && \
  pnpm config set network-concurrency 4 && \
  for attempt in 1 2 3; do \
    pnpm install --frozen-lockfile && break; \
    if [ "$attempt" = 3 ]; then exit 1; fi; \
  done && \
  pnpm db:generate && pnpm build && rm -rf /pnpm/store
RUN chown -R node:node /workspace
USER node

FROM ${WORKSPACE_IMAGE} AS application
FROM postgres:16-bookworm AS standalone
ARG SITE_URL
ENV SITE_URL=$SITE_URL
RUN groupadd --gid 10001 kazlytics && useradd --uid 10001 --gid kazlytics --create-home --shell /usr/sbin/nologin kazlytics
COPY --from=application /usr/local/bin/node /usr/local/bin/node
COPY --from=application /usr/local/lib/node_modules/pnpm /usr/local/lib/node_modules/pnpm
RUN ln -s /usr/local/lib/node_modules/pnpm/bin/pnpm.mjs /usr/local/bin/pnpm
COPY --from=application --chown=kazlytics:kazlytics /workspace /workspace
COPY --from=redis-runtime /usr/local/bin/redis-server /usr/local/bin/redis-cli /usr/local/bin/
COPY --from=web-runtime /usr/sbin/nginx /usr/sbin/nginx
COPY --from=web-runtime /etc/nginx/mime.types /etc/nginx/mime.types
COPY --from=mail-runtime /mailpit /usr/local/bin/mailpit
COPY --chmod=755 deploy/standalone/start.sh /usr/local/bin/kazlytics-start
COPY --chmod=755 deploy/standalone/init-db.sh /docker-entrypoint-initdb.d/10-kazlytics.sh
COPY deploy/standalone/nginx.conf /etc/nginx/kazlytics.conf
WORKDIR /workspace
EXPOSE 5173
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=10s --timeout=4s --start-period=45s CMD ["node", "-e", "fetch('http://127.0.0.1:5173/api/v1/health/ready',{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["/usr/local/bin/kazlytics-start"]
CMD []
