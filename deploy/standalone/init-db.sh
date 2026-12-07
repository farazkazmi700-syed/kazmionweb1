#!/usr/bin/env bash
set -Eeuo pipefail

psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v ON_ERROR_STOP=1 <<'SQL'
\getenv app_password KAZLYTICS_DB_PASSWORD
CREATE ROLE kazlytics LOGIN PASSWORD :'app_password';
ALTER DATABASE kazlytics OWNER TO kazlytics;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
SQL
