# Organização na KVM e roteiro de migração

## Hoje (KVM 2: 147.93.36.44)

- A landing roda na stack `panduno-preview` (nginx) e serve `panduno.com.br` e `preview.panduno.center`. Ela vai ser renomeada para a stack `panduno` quando a central entrar.
- O Traefik da KVM 2 usa a rede `GestaoAppNet` e o certresolver `letsencryptresolver`.
- A pasta-alvo é `/srv/panduno/` (estrutura em `docs/ARQUITETURA.md`).

## Migrar para a KVM 8

1. Na máquina nova: Docker Swarm, um Traefik com Let's Encrypt e a rede do Traefik.
2. Na KVM 2, rodar `docker exec <postgres> pg_dump -Fc panduno > /srv/panduno/backups/migracao.dump`.
3. Copiar a pasta: `rsync -a /srv/panduno/ novo:/srv/panduno/`.
4. Na máquina nova: ajustar o nome da rede do Traefik no `stack.yml`, se for diferente, e rodar `docker stack deploy -c stack.yml panduno`.
5. Restaurar o dump com `pg_restore` (se o volume não tiver vindo junto).
6. Trocar o registro A de panduno.com.br e panduno.center para o IP novo (zona na Hostinger, TTL 300).
7. Conferir HTTPS e login, e só então derrubar a stack na KVM 2.
