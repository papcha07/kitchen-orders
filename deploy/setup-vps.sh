#!/bin/sh
set -eu
test "$(id -u)" -eq 0
test -r /srv/kitchen/.env
mkdir -p /srv/kitchen/backups
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl gnupg cron
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' "$(dpkg --print-architecture)" "$VERSION_CODENAME" > /etc/apt/sources.list.d/docker.list
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
if ! swapon --show | grep -q kitchen; then
    install -m 0600 /dev/null /swap-kitchen
    dd if=/dev/zero of=/swap-kitchen bs=1M count=2048 status=none
    chmod 600 /swap-kitchen
    mkswap /swap-kitchen
    swapon /swap-kitchen
    printf '/swap-kitchen none swap sw 0 0\n' >> /etc/fstab
fi
chmod 700 /srv/kitchen
chmod 600 /srv/kitchen/.env
chmod 700 /srv/kitchen/backups
chmod 700 /srv/kitchen/backup-server.sh /srv/kitchen/restore-server.sh
printf '20 2 * * * root cd /srv/kitchen && sh backup-server.sh >> /var/log/kitchen-backup.log 2>&1\n' > /etc/cron.d/kitchen-backup
chmod 644 /etc/cron.d/kitchen-backup
systemctl enable --now cron
