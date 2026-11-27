# Arquitetura

## Visão geral

```
                Traefik (KVM, TLS Let's Encrypt)
                 |                 |                  |
     panduno.com.br         panduno.center      app.panduno.center (futuro)
       landing (nginx)     admin (Next.js)        app do cliente
                                 |
                       Postgres próprio do Panduno
                       (volume em /srv/panduno/data)
```

- A **landing** continua estática. O formulário vai fazer POST na API da central (`/api/leads`), para que os contatos caiam direto no painel.
- A **central** é uma aplicação Next.js (App Router, TypeScript) com o Prisma por cima do Postgres. O login vale só para a equipe interna.
- **Pagamentos**: os webhooks do gateway chegam na central, que atualiza a assinatura e libera ou bloqueia o acesso do cliente.

## Isolamento na KVM (preparado para migrar)

Tudo do Panduno mora em **uma pasta** e roda em **uma stack**:

```
/srv/panduno/
  landing/        arquivos estáticos (rsync de apps/landing)
  stack/          stack.yml + nginx.conf (cópia de infra/)
  env/            segredos (pg_password, .env da central), fora do git, chmod 700
  data/postgres/  volume do banco
  backups/        pg_dump diário
```

- A **rede overlay própria** se chama `panduno-net`. Só o serviço web entra também na rede do Traefik.
- O **Postgres é próprio** (não usa o Postgres compartilhado da KVM 2), então migrar não puxa nada de outro projeto.
- **Migrar para a KVM 8** = `pg_dump` + `rsync /srv/panduno` + `docker stack deploy` + trocar o IP no DNS. O roteiro completo está em `infra/kvm/MIGRACAO.md`.

## Tecnologias (proposta, ver DECISOES.md)

| Peça | Escolha | Por quê |
|---|---|---|
| Central | Next.js + TypeScript | Painel, API e webhooks no mesmo lugar; ecossistema grande |
| Banco | Postgres 16 | Relacional, ótimo para planos e assinaturas |
| ORM | Prisma | Migrações versionadas no git |
| Autenticação | Better Auth (e-mail + senha, 2FA depois) | Roda dentro do próprio app, sem depender de um serviço externo |
| Interface | Tailwind + tokens da marca | Reaproveita a paleta da landing |
| Deploy | Imagem Docker construída no GitHub Actions (GHCR) e Swarm na KVM | Não pesa a KVM 2 com builds |
