#!/bin/sh
set -eu
cd /srv/kitchen
test "$#" -eq 1
test -s "$1"
docker compose -f compose.prod.yml up -d db
docker compose -f compose.prod.yml exec -T db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_restore --single-transaction --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$1"
docker compose -f compose.prod.yml up -d app caddy
