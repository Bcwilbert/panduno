#!/bin/sh
# Restaura UMA loja num banco isolado e confere o resultado. Nunca toca no banco de produção da loja:
# o destino precisa ter nome diferente do original. Não troca nada em produção: só prova que o backup serve.
#
# Uso: restore-tenant.sh <pasta-do-backup-da-loja> [banco-destino]
#   ex.: restore-tenant.sh /srv/panduno/backups/tenants/2026-12-01/lj_ab12... restore_ensaio_1
# Variáveis: PG_CONTAINER, PG_USER (como no backup-tenants.sh) e RESTORE_MEDIA_DIR (padrão /tmp/panduno-restore).
# Confere: checksums, versão do schema, linhas por tabela e quantidade de arquivos de mídia. Sai com 1 se algo diferir.
set -eu
PASTA=${1:?Uso: restore-tenant.sh <pasta-do-backup-da-loja> [banco-destino]}
PG_USER=${PG_USER:-panduno}
C=${PG_CONTAINER:?Defina PG_CONTAINER (ex.: o container do Postgres de produção ou panduno-dev-db): o script não escolhe sozinho}
[ -n "$C" ] || { echo "container do Postgres não encontrado (defina PG_CONTAINER)" >&2; exit 1; }
[ -f "$PASTA/meta.env" ] || { echo "$PASTA não parece uma pasta de backup de loja (sem meta.env)" >&2; exit 1; }
. "$PASTA/meta.env"
DESTINO=${2:-restore_${DB}_$(date +%Y%m%d%H%M%S)}
[ "$DESTINO" != "$DB" ] || { echo "Recusado: o destino não pode ser o banco original ($DB)." >&2; exit 1; }
case "$DESTINO" in *[!a-z0-9_]*) echo "Nome de banco destino inválido: use só a-z, 0-9 e _." >&2; exit 1;; esac
MEDIA_DIR=${RESTORE_MEDIA_DIR:-/tmp/panduno-restore}/$DESTINO

psqlc() { docker exec "$C" psql -U "$PG_USER" -v ON_ERROR_STOP=1 -At -F '	' "$@"; }
ERROS=0
falha() { echo "  FALHOU: $*" >&2; ERROS=$((ERROS + 1)); }

echo "Loja $TENANT: restaurando $DB em $DESTINO"
(cd "$PASTA" && sha256sum -c SHA256SUMS >/dev/null) || { echo "Checksum do backup não confere. Abortando." >&2; exit 1; }
echo "  checksums ok"

psqlc -d postgres -c "CREATE DATABASE \"$DESTINO\""
docker exec -i "$C" pg_restore -U "$PG_USER" -d "$DESTINO" --no-owner --no-privileges < "$PASTA/db.dump"

VERSAO=$(psqlc -d "$DESTINO" -c "SELECT nome FROM _panduno_migracoes ORDER BY nome DESC LIMIT 1")
if [ "$VERSAO" = "$SCHEMA_VERSION" ]; then echo "  schema $VERSAO ok"; else falha "versão do schema: esperado $SCHEMA_VERSION, restaurado $VERSAO"; fi

TOTAL=0
while IFS='	' read -r TABELA ESPERADO; do
  [ -n "$TABELA" ] || continue
  TOTAL=$((TOTAL + 1))
  ATUAL=$(psqlc -d "$DESTINO" -c "SELECT count(*) FROM \"$TABELA\"")
  [ "$ATUAL" = "$ESPERADO" ] || falha "tabela $TABELA: esperado $ESPERADO linhas, restaurado $ATUAL"
done < "$PASTA/contagens.tsv"
echo "  $TOTAL tabelas conferidas"

mkdir -p "$MEDIA_DIR"
tar -xzf "$PASTA/media.tar.gz" -C "$MEDIA_DIR"
ARQ=$(find "$MEDIA_DIR" -type f ! -name '*.meta' | wc -l)
[ "$ARQ" = "$ARQUIVOS_MIDIA" ] && echo "  mídia: $ARQ arquivos ok" || falha "mídia: esperado $ARQUIVOS_MIDIA arquivos, restaurado $ARQ"

if [ "$ERROS" -eq 0 ]; then
  echo "RESTAURAÇÃO CONFERIDA: $DESTINO (mídia em $MEDIA_DIR). Quando terminar o ensaio: DROP DATABASE \"$DESTINO\"; rm -rf $MEDIA_DIR"
else
  echo "RESTAURAÇÃO COM DIVERGÊNCIAS ($ERROS). O banco $DESTINO foi mantido para análise." >&2
  exit 1
fi
