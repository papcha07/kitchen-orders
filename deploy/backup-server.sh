#!/bin/sh
set -eu
cd /srv/kitchen
umask 077
mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="backups/kitchen-${stamp}.dump"
docker compose -f compose.prod.yml exec -T db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -Fc --no-owner --no-acl -U "$POSTGRES_USER" "$POSTGRES_DB"' > "${target}.partial"
test -s "${target}.partial"
mv "${target}.partial" "$target"
find backups -type f -name 'kitchen-*.dump' -mtime +6 -delete
