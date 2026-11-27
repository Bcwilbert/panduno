#!/bin/sh
# Backup diário do Postgres do Panduno. Guarda 14 dias em /srv/panduno/backups.
set -eu
D=/srv/panduno/backups
C=$(docker ps -q -f name=panduno_db | head -1)
[ -n "$C" ] || { echo "panduno_db não está rodando" >&2; exit 1; }
F="$D/panduno-$(date +%F).dump"
docker exec "$C" pg_dump -U panduno -Fc panduno > "$F.tmp" && mv "$F.tmp" "$F"
find "$D" -name 'panduno-*.dump' -mtime +14 -delete
