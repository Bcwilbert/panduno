#!/bin/sh
# Demonstração completa da Entrega 1 no ambiente local:
#   banco -> migrações do Center -> app + worker -> dois eventos Stripe sintéticos por loja (handler real)
#   -> worker abre as lojas -> titulares aceitam o convite, criam setores e convidam um colaborador.
set -eu
cd "$(dirname "$0")"
RAIZ=$(cd ../.. && pwd)
./up.sh db
set -a; . ./.env; set +a
echo "== Migrações do Center"
(cd "$RAIZ/apps/admin" && DATABASE_URL="$HOST_CENTER_DATABASE_URL" npx prisma migrate deploy)
echo "== App e worker"
./up.sh
echo "== Eventos Stripe sintéticos (handler real do webhook)"
(cd "$RAIZ/apps/admin" && DATABASE_URL="$HOST_CENTER_DATABASE_URL" npm run --silent demo:entrega1)
echo "== Aguardando o worker abrir as duas lojas"
for i in $(seq 1 60); do
  n=$(docker exec panduno-dev-db psql -U postgres -d panduno -Atc "SELECT count(*) FROM \"TenantRegistry\" r JOIN \"Client\" c ON c.id = r.\"clientId\" WHERE r.status = 'READY' AND c.email LIKE '%@demo-panduno.test'")
  [ "$n" -ge 2 ] && break
  sleep 2
done
[ "$n" -ge 2 ] || { echo "As lojas não ficaram prontas a tempo. Veja: docker logs panduno-dev-worker" >&2; exit 1; }
echo "== Titulares aceitam o convite, criam setores e convidam colaborador"
docker exec -e DEMO_SENHA="$DEMO_SENHA" panduno-dev-app node_modules/.bin/tsx scripts/demo.ts
echo
echo "App em http://localhost:${DEV_APP_PORT:-3100}  (e-mails ana@/beto@/carlos@/bia@demo-panduno.test; senha em infra/dev/.env, variável DEMO_SENHA)"
