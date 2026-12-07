#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

export NODE_ENV=${NODE_ENV:-development}
export PUBLIC_ORIGIN=${PUBLIC_ORIGIN:-http://127.0.0.1:5173}
export PORT=3000 MCP_PORT=3001 MCP_API_ORIGIN=http://127.0.0.1:3000
data_root=/var/lib/postgresql/data
export PGDATA="$data_root/postgres" POSTGRES_DB=kazlytics POSTGRES_USER=postgres
export POSTGRES_INITDB_ARGS='--auth-local=peer --auth-host=scram-sha-256'
export REDIS_URL=redis://127.0.0.1:6379
export MAIL_FROM=${MAIL_FROM:-Kazlytics <no-reply@kazlytics.local>}
# The public proxy is the sole route from the host to the API.
export TRUST_PROXY_HOPS=${TRUST_PROXY_HOPS:-1}

if [[ "$NODE_ENV" == production ]]; then
  if [[ "$SITE_URL" != https://* || "$SITE_URL" != "$PUBLIC_ORIGIN" || -z "${JWT_SECRET:-}" || -z "${SMTP_URL:-}" ]]; then
    echo 'Production requires matching HTTPS SITE_URL and PUBLIC_ORIGIN, JWT_SECRET and SMTP_URL.' >&2
    exit 1
  fi
fi

mkdir -p "$data_root"
chmod 0755 "$data_root"
install -d -m 0700 -o postgres -g postgres "$PGDATA"
install -d -m 0700 -o kazlytics -g kazlytics "$data_root/redis"
install -d -m 0700 "$data_root/secrets"
persistent_secret() {
  if [[ ! -s "$data_root/secrets/$1" ]]; then
    openssl rand -hex 32 > "$data_root/secrets/$1.tmp"
    mv "$data_root/secrets/$1.tmp" "$data_root/secrets/$1"
  fi
  cat "$data_root/secrets/$1"
}
export POSTGRES_PASSWORD="$(persistent_secret postgres)"
export KAZLYTICS_DB_PASSWORD="$(persistent_secret database)"
export JWT_SECRET="${JWT_SECRET:-$(persistent_secret session)}"
export DATABASE_URL="postgresql://kazlytics:$KAZLYTICS_DB_PASSWORD@127.0.0.1:5432/kazlytics"
mail=false
if [[ -z "${SMTP_URL:-}" ]]; then
  export SMTP_URL=smtp://127.0.0.1:1025
  mail=true
fi

# Validate configuration before starting or migrating persistent services.
gosu kazlytics node --input-type=module -e "import {readConfig} from './apps/api/dist/config.js'; readConfig()"

children=()
database=''
cleanup() {
  trap '' TERM INT
  if (("${#children[@]}")); then
    kill -TERM "${children[@]}" 2>/dev/null || true
    wait "${children[@]}" 2>/dev/null || true
  fi
  if [[ -n "$database" ]]; then
    kill -INT "$database" 2>/dev/null || true
    wait "$database" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 0' TERM INT

docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1 &
database=$!
gosu kazlytics redis-server --bind 127.0.0.1 --dir "$data_root/redis" --appendonly yes &
children+=("$!")
if $mail; then
  gosu kazlytics mailpit --listen "${KAZLYTICS_MAIL_BIND:-127.0.0.1:8025}" --smtp 127.0.0.1:1025 &
  children+=("$!")
fi

for ((attempt=1; attempt<=60; attempt++)); do
  if pg_isready -h 127.0.0.1 -q && [[ "$(redis-cli ping 2>/dev/null)" == PONG ]]; then
    break
  fi
  if ((attempt == 60)); then
    echo 'PostgreSQL or Redis did not become ready.' >&2
    exit 1
  fi
  sleep 1
done

unset POSTGRES_PASSWORD KAZLYTICS_DB_PASSWORD
gosu kazlytics pnpm --filter @sellerscope/api db:migrate
if [[ -n "${DEMO_EMAIL:-}" ]]; then
  gosu kazlytics pnpm --filter @sellerscope/api db:seed
fi

gosu kazlytics node apps/api/dist/main.js &
children+=("$!")
gosu kazlytics node apps/worker/dist/main.js &
children+=("$!")
gosu kazlytics node apps/mcp/dist/main.js &
children+=("$!")
gosu kazlytics nginx -c /etc/nginx/kazlytics.conf -g 'daemon off;' &
children+=("$!")

# Any essential service exit ends the container so its restart policy can act.
for service in "$database" "${children[@]}"; do
  kill -0 "$service" 2>/dev/null || { echo 'A Kazlytics service failed to start.' >&2; exit 1; }
done
wait -n "$database" "${children[@]}" || true
echo 'A Kazlytics service exited.' >&2
exit 1
