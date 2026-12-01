#!/bin/sh
# Sobe o ambiente local de teste. Uso: infra/dev/up.sh [db|tudo]   (padrão: tudo)
# O .env (ignorado pelo git) recebe senhas aleatórias e as URLs de conexão montadas com elas.
set -eu
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  r() { openssl rand -hex 16; }
  CENTER=$(r); IDENT=$(r); PROV=$(r); PORTA=54329
  {
    echo "POSTGRES_PASSWORD=$(r)"
    echo "CENTER_DB_PASSWORD=$CENTER"
    echo "IDENTITY_DB_PASSWORD=$IDENT"
    echo "PROV_DB_PASSWORD=$PROV"
    echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)"
    echo "CONNECTION_ENCRYPTION_KEY=$(openssl rand -base64 32)"
    echo "MEDIA_SIGNING_KEY=$(openssl rand -base64 32)"
    echo "SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32)"
    echo "DEMO_SENHA=demo-$(r)"
    echo "DEV_DB_PORT=$PORTA"
    echo "DEV_APP_PORT=3100"
    # Dentro da rede do compose (host "db").
    echo "IDENTITY_DATABASE_URL=postgresql://panduno_identity:$IDENT@db:5432/panduno_identity"
    echo "CENTER_DATABASE_URL=postgresql://panduno_center:$CENTER@db:5432/panduno"
    echo "ADMIN_DATABASE_URL=postgresql://panduno_prov:$PROV@db:5432/postgres"
    # Da máquina de desenvolvimento (testes, demo e migrações do Center).
    echo "HOST_IDENTITY_DATABASE_URL=postgresql://panduno_identity:$IDENT@127.0.0.1:$PORTA/panduno_identity"
    echo "HOST_CENTER_DATABASE_URL=postgresql://panduno_center:$CENTER@127.0.0.1:$PORTA/panduno"
    echo "HOST_ADMIN_DATABASE_URL=postgresql://panduno_prov:$PROV@127.0.0.1:$PORTA/postgres"
  } > .env
  chmod 600 .env
  echo "Criei infra/dev/.env com senhas aleatórias (ignorado pelo git)."
fi
# .env criado antes da demonstração: acrescenta a senha das contas de demo.
grep -q "^DEMO_SENHA=" .env || echo "DEMO_SENHA=demo-$(openssl rand -hex 16)" >> .env
# Chave que cifra a chave da API de IA (Center e app; nunca o worker). .env antigo ganha a variável aqui.
grep -q "^IA_ENCRYPTION_KEY=" .env || echo "IA_ENCRYPTION_KEY=$(openssl rand -base64 32)" >> .env
if [ "${1:-tudo}" = "db" ]; then
  docker compose up -d --wait db
else
  docker compose up -d --build db app worker
fi
