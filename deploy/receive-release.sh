#!/bin/bash
set -euo pipefail
umask 077
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]] || exit 64
revision=${BASH_REMATCH[1]}
cd /srv/kitchen
exec 9>.deploy.lock
flock -w 60 9
exec </dev/null
# Keep diagnostics on the server, away from public Actions logs.
exec 3>&1 >>deploy.log 2>&1
echo "$(date -u) deploy $revision"
compose=(docker compose -f compose.prod.yml)
check_main() {
    git -C source fetch --quiet origin refs/heads/main
    [[ $(git -C source rev-parse FETCH_HEAD) == "$revision" ]] || {
        echo 'Revision is no longer the tip of main.' >&3
        exit 1
    }
}
healthy() {
    for attempt in {1..30}; do
        if "${compose[@]}" exec -T app python -c "import urllib.request; assert urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=3).status == 200"; then
            return 0
        fi
        sleep 2
    done
    return 1
}
check_main
echo "Building $revision" >&3
git -C source archive "$revision" | docker build --label "org.opencontainers.image.revision=$revision" -t kitchen-app:candidate -
check_main
echo 'Backing up PostgreSQL' >&3
sh backup-server.sh
docker tag kitchen-app:current kitchen-app:previous
docker tag kitchen-app:candidate kitchen-app:current
echo 'Starting application' >&3
if "${compose[@]}" up -d --no-deps app && healthy; then
    printf '%s\n' "$revision" > .revision.tmp
    mv .revision.tmp revision
    echo "Healthy $revision" >&3
else
    echo 'Health check failed. Restoring previous image.' >&3
    docker tag kitchen-app:previous kitchen-app:current
    "${compose[@]}" up -d --no-deps app
    healthy
    exit 1
fi
