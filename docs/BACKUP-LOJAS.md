# Backup e restauração por loja

O `infra/kvm/backup.sh` cobre só o banco do Center. Para as lojas valem dois scripts novos.

## O que o backup guarda

`infra/kvm/backup-tenants.sh` grava em `/srv/panduno/backups/tenants/AAAA-MM-DD/`:

| Arquivo | Para quê |
|---|---|
| `identity.dump` | banco de identidade: vínculos, convites e o registro de conexões (sem ele não se sabe quem entra em qual loja) |
| `inventario.tsv` | uma linha por loja: id, banco, versão do schema, tamanho do dump, arquivos de mídia, hora |
| `<tenantId>/db.dump` | `pg_dump -Fc` do banco daquela loja |
| `<tenantId>/media.tar.gz` | a pasta de mídia daquela loja (`MEDIA_ROOT/<tenantId>`) |
| `<tenantId>/contagens.tsv` | linhas por tabela no momento do dump |
| `<tenantId>/meta.env`, `SHA256SUMS` | versão do schema, contagem de mídia e checksums |

O banco do Center continua no `backup.sh` diário. Os três juntos (Center + identidade + lojas) formam o backup completo. A lista de lojas vem de `TenantConnection`, então loja nova entra sozinha.

Agendar na KVM (cron do host, depois do `backup.sh` das 6h30):

```
45 6 * * * PG_USER=panduno /srv/panduno/stack/backup-tenants.sh >> /srv/panduno/backups/tenants.log 2>&1
```

Variáveis: `PG_CONTAINER` (obrigatória, sem padrão), `PG_USER`, `IDENTITY_DB`, `MEDIA_ROOT`, `BACKUP_DIR`, `RETENTION_DAYS` (padrão 14). Se o dump de uma loja falhar, o script termina com código 2 e lista a loja em `falhas.txt`.

## Ensaio de restauração (UMA loja, em banco isolado)

```
infra/kvm/restore-tenant.sh /srv/panduno/backups/tenants/2026-12-01/lj_ab12... restore_ensaio_1
```

O script verifica os checksums, cria o banco `restore_ensaio_1` (recusa o nome do banco original), restaura com `pg_restore --no-owner --no-privileges`, confere a versão do schema, as linhas de **todas** as tabelas e a quantidade de arquivos de mídia, e sai com 1 se algo diferir. A mídia é extraída em `RESTORE_MEDIA_DIR` (padrão `/tmp/panduno-restore`). Ele não troca nada em produção. Terminado o ensaio: `DROP DATABASE restore_ensaio_1;` e apague a pasta de mídia.

No ambiente local: `PG_CONTAINER=panduno-dev-db PG_USER=postgres MEDIA_ROOT=<pasta> BACKUP_DIR=/tmp/panduno-backups infra/kvm/backup-tenants.sh`.

## Recuperar de verdade uma loja perdida

1. Restaure em banco isolado com o script e confira que terminou com `RESTAURAÇÃO CONFERIDA`.
2. Com o app parado para aquela loja (ou a loja em `SUSPENDED`), renomeie o banco danificado (`ALTER DATABASE ... RENAME`) e o restaurado para o nome oficial (`panduno_t_<hex>`). Peça ao worker para refazer o passo `migrar` da loja (reaplica privilégios da role de execução, que o dump não traz) e o `marcador_saude`.
3. Substitua a pasta de mídia da loja pela restaurada.
4. Reabra a loja e confira Pessoas, Setores e Equipamentos. Guarde o dano em `DROP DATABASE` só depois de a loja confirmar.

Se o registro de conexões se perdeu, restaure `identity.dump` primeiro (as senhas das roles estão cifradas com `CONNECTION_ENCRYPTION_KEY`: guarde essa chave fora da VM).

## O que ainda falta (não está pronto)

- **Cópia cifrada fora da VM.** Os scripts gravam no disco da própria KVM. Falta o passo que cifra (age/gpg) e envia para fora (rclone para um bucket). Sem ele, perder a VM é perder os backups.
- **Meta de RPO 1 h / RTO 4 h** (PRD seção 06): dump diário não atinge 1 h de perda. Exige WAL contínuo ou dumps mais frequentes; medir no ensaio de carga.
- **Chaves por objeto da mídia** e versionamento coerente da mídia com o dump.
- **Restauração do Center e da identidade** não tem script de ensaio ainda.
