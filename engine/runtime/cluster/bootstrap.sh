#!/bin/sh
# Sourced once by the official PostgreSQL entrypoint on an empty data volume.
# Values never appear in command lines, manifests, or the statement log.
(
  set -eu
  export BOS_LOGIN_API="$(cat /keys/api)" BOS_LOGIN_RUNNER="$(cat /keys/runner)"
  export BOS_TENANT="$(cat /keys/tenant)"
  psql -X -v ON_ERROR_STOP=1 -U postgres -d bos <<'SQL'
\getenv app BOS_LOGIN_API
\getenv runner BOS_LOGIN_RUNNER
\getenv tenant BOS_TENANT
CREATE ROLE bos_api LOGIN PASSWORD :'app';
CREATE ROLE bos_runner LOGIN PASSWORD :'runner';
\i /docker-entrypoint-initdb.d/02-schema.sql.in
SQL
)
