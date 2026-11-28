#!/bin/sh
# Backup por loja do Panduno: um pg_dump por banco de loja, o tar da mídia da loja e um inventário.
# Complementa o backup.sh (banco do Center). Também guarda o banco de identidade, que tem os vínculos e o
# registro de conexões. Roda no host da KVM e fala com o Postgres pelo container (docker exec).
#
# Variáveis (todas opcionais):
#   PG_CONTAINER   container do Postgres (obrigatório: sem padrão, pra nunca cair no banco errado)
#   PG_USER        usuário com leitura em todos os bancos (padrão: panduno)
#   IDENTITY_DB    banco de identidade (padrão: panduno_identity)
#   MEDIA_ROOT     raiz da mídia privada (padrão: /srv/panduno/media)
#   BACKUP_DIR     destino (padrão: /srv/panduno/backups/tenants)
#   RETENTION_DAYS quantos dias guardar (padrão: 14)
#
# Saída: $BACKUP_DIR/AAAA-MM-DD/inventario.tsv, identity.dump e, por loja, <tenantId>/{db.dump,media.tar.gz,
# contagens.tsv,meta.env,SHA256SUMS}. A cópia cifrada FORA da VM é um passo separado (ver docs/BACKUP-LOJAS.md).
set -eu
PG_USER=${PG_USER:-panduno}
IDENTITY_DB=${IDENTITY_DB:-panduno_identity}
MEDIA_ROOT=${MEDIA_ROOT:-/srv/panduno/media}
BACKUP_DIR=${BACKUP_DIR:-/srv/panduno/backups/tenants}
RETENTION_DAYS=${RETENTION_DAYS:-14}
C=${PG_CONTAINER:?Defina PG_CONTAINER (ex.: o container do Postgres de produção ou panduno-dev-db): o script não escolhe sozinho}
[ -n "$C" ] || { echo "container do Postgres não encontrado (defina PG_CONTAINER)" >&2; exit 1; }

psqlc() { docker exec "$C" psql -U "$PG_USER" -v ON_ERROR_STOP=1 -At -F '	' "$@"; }

DIA=$(date +%F)
DEST="$BACKUP_DIR/$DIA"
mkdir -p "$DEST"
umask 077

docker exec "$C" pg_dump -U "$PG_USER" -Fc "$IDENTITY_DB" > "$DEST/identity.dump.tmp" && mv "$DEST/identity.dump.tmp" "$DEST/identity.dump"

printf 'tenantId\tdbName\tschemaVersion\tdump_bytes\tarquivos_midia\tfeito_em\n' > "$DEST/inventario.tsv.tmp"
FALHAS=0
psqlc -d "$IDENTITY_DB" -c 'SELECT "tenantId", "dbName", COALESCE("schemaVersion", '"''"') FROM "TenantConnection" ORDER BY "tenantId"' |
while IFS='	' read -r TENANT DB VERSAO; do
  [ -n "$TENANT" ] || continue
  PASTA="$DEST/$TENANT"
  mkdir -p "$PASTA"
  if ! docker exec "$C" pg_dump -U "$PG_USER" -Fc "$DB" > "$PASTA/db.dump.tmp"; then
    echo "FALHA no dump de $TENANT ($DB)" >&2; rm -f "$PASTA/db.dump.tmp"; echo "$TENANT" >> "$DEST/falhas.txt"; continue
  fi
  mv "$PASTA/db.dump.tmp" "$PASTA/db.dump"

  # Contagem de linhas por tabela: é o que o restore-tenant.sh confere depois.
  : > "$PASTA/contagens.tsv"
  for T in $(psqlc -d "$DB" -c "SELECT relname FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace ORDER BY 1"); do
    N=$(psqlc -d "$DB" -c "SELECT count(*) FROM \"$T\"")
    printf '%s\t%s\n' "$T" "$N" >> "$PASTA/contagens.tsv"
  done

  if [ -d "$MEDIA_ROOT/$TENANT" ]; then
    tar -czf "$PASTA/media.tar.gz" -C "$MEDIA_ROOT" "$TENANT"
    ARQ=$(find "$MEDIA_ROOT/$TENANT" -type f ! -name '*.meta' | wc -l)
  else
    tar -czf "$PASTA/media.tar.gz" --files-from /dev/null
    ARQ=0
  fi
  printf 'TENANT=%s\nDB=%s\nSCHEMA_VERSION=%s\nARQUIVOS_MIDIA=%s\nFEITO_EM=%s\n' "$TENANT" "$DB" "$VERSAO" "$ARQ" "$(date -u +%FT%TZ)" > "$PASTA/meta.env"
  (cd "$PASTA" && sha256sum db.dump media.tar.gz contagens.tsv meta.env > SHA256SUMS)
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$TENANT" "$DB" "$VERSAO" "$(wc -c < "$PASTA/db.dump")" "$ARQ" "$(date -u +%FT%TZ)" >> "$DEST/inventario.tsv.tmp"
done
mv "$DEST/inventario.tsv.tmp" "$DEST/inventario.tsv"
if [ -s "$DEST/falhas.txt" ]; then echo "Backup terminou COM FALHAS (ver $DEST/falhas.txt)" >&2; exit 2; fi

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +
echo "Backup das lojas em $DEST ($(($(wc -l < "$DEST/inventario.tsv") - 1)) lojas)"
