#!/bin/sh
# Roda os testes contra o Postgres do ambiente local (infra/dev). Suba antes: infra/dev/up.sh db
set -eu
cd "$(dirname "$0")/.."
ENV=../../infra/dev/.env
[ -f "$ENV" ] || { echo "Falta infra/dev/.env. Rode infra/dev/up.sh db primeiro." >&2; exit 1; }
set -a; . "$ENV"; set +a
export IDENTITY_DATABASE_URL="$HOST_IDENTITY_DATABASE_URL"
export CENTER_DATABASE_URL="$HOST_CENTER_DATABASE_URL"
export ADMIN_DATABASE_URL="$HOST_ADMIN_DATABASE_URL"
export TENANT_DB_HOST=127.0.0.1 TENANT_DB_PORT="$DEV_DB_PORT"
export APP_URL=http://localhost:3100 BETTER_AUTH_URL=http://localhost:3100
export MEDIA_ROOT="${MEDIA_ROOT:-/tmp/panduno-dev-media}"
# O worker do compose disputaria os trabalhos de provisionamento dos testes: pausa e religa no fim.
if [ "$(docker inspect -f '{{.State.Running}}' panduno-dev-worker 2>/dev/null)" = "true" ]; then
  docker stop panduno-dev-worker >/dev/null
  trap 'docker start panduno-dev-worker >/dev/null' EXIT
fi
[ $# -gt 0 ] || set -- "test/**/*.test.ts"
# Um arquivo por vez: vários testes mexem nas mesmas linhas globais (configuração de IA, saldos do mês).
node --import tsx --test --test-force-exit --test-concurrency=1 --test-timeout=120000 "$@"
