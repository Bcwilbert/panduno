# Deploy do app do cliente (app.panduno.com.br) e da Loja Modelo

Passo a passo para colocar o app e o worker no ar na KVM, ao lado da central. Nada aqui é aplicado sozinho: cada passo é manual.
Premissas: a stack `panduno` já roda com `db` e `admin`, a rede `GestaoAppNet` e o Traefik existem, e o DNS de `app.panduno.com.br` aponta para a KVM.

## 0. Antes de tudo

- Imagem do app: o workflow `.github/workflows/app.yml` publica `ghcr.io/bcwilbert/panduno-app:latest` (e `:<sha>`) quando `apps/app/**` muda no `main`, ou à mão (Actions > app > Run workflow). O pacote precisa estar público no GHCR, como o da central.
- Imagem da central: precisa ser a que traz a migração `20261129180000_loja_modelo` e `20261129180100_origem_modelo` (coluna `Client.modelo` e origem de direito `MODELO`). Suba a central nova primeiro: o `prisma migrate deploy` dela roda na subida.

## 1. Postgres: roles e bancos

Roda uma vez (e de novo se uma migração futura do Center criar tabela lida pelo worker). Idempotente.

```sh
# senhas geradas na hora, só no ambiente do comando (não ficam em arquivo nem no histórico)
export SENHA_IDENTITY=$(openssl rand -hex 24) SENHA_PROV=$(openssl rand -hex 24) SENHA_WORKER_CENTER=$(openssl rand -hex 24)
docker exec -i -e SENHA_IDENTITY -e SENHA_PROV -e SENHA_WORKER_CENTER $(docker ps -qf name=panduno_db) \
  psql -U panduno -d postgres -v ON_ERROR_STOP=1 -f - < infra/kvm/init-producao.sql
```

Guarde as três senhas (cofre de senhas) para montar os env files do passo 2. O script cria `panduno_identity`, `panduno_prov` e `panduno_worker_center`, o banco `panduno_identity`, fecha o `CONNECT` de `PUBLIC` e dá ao worker só os GRANTs das tabelas de loja do Center, mais SELECT em `AiConfig` e SELECT/INSERT/UPDATE em `AiConsumoDia` e `AiTetoRecusa` (inteligência artificial). Rode de novo depois de cada central nova com tabela nova.

## 2. Env files (`/srv/panduno/env/`, `chmod 600`, dono root)

`app.env` (container `app`) e `worker.env` (container `worker`). O banco é o serviço `db` na rede `panduno-net`. As URLs têm o formato `postgresql://<role>:<senha>@db:5432/<banco>`.

| Variável | app | worker | Valor |
|---|---|---|---|
| `NODE_ENV` | sim | sim | `production` |
| `PORT` | sim | não | `3000` |
| `IDENTITY_DATABASE_URL` | sim | sim (igual) | role `panduno_identity`, banco `panduno_identity` |
| `BETTER_AUTH_SECRET` | sim | não | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | sim | não | `https://app.panduno.com.br` |
| `APP_URL` | sim | sim (igual) | `https://app.panduno.com.br` |
| `CONNECTION_ENCRYPTION_KEY` | sim | sim (igual) | `openssl rand -base64 32`. Trocar depois de haver lojas deixa as senhas das roles ilegíveis |
| `MEDIA_ROOT` | sim | não precisa | `/data/media` |
| `MEDIA_SIGNING_KEY` | sim | não | `openssl rand -base64 32` |
| `IA_ENCRYPTION_KEY` | sim | NUNCA | o MESMO valor do `admin.env` (abre a chave da API de IA que o Center guardou cifrada). Diferente da `SETTINGS_ENCRYPTION_KEY` |
| `CENTER_DATABASE_URL` | NUNCA | sim | role `panduno_worker_center`, banco `panduno` |
| `ADMIN_DATABASE_URL` | NUNCA | sim | role `panduno_prov`, banco `postgres` |
| `TENANT_DB_HOST` / `TENANT_DB_PORT` | não | sim | `db` / `5432` |
| `EMAIL_ENVIO_ATIVO` | não | sim | `false` (a mensagem fica na `EmailOutbox`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | não | só se o envio ligar | |

Opcionais: `CENTRAL_URL` (app, padrão `https://panduno.center`), `TENANT_MAX_POOLS`, `TENANT_POOL_MAX`, `TENANT_POOL_OCIOSO_MS` (app), `TENANT_ROLE_CONN_LIMIT`, `WORKER_INTERVALO_MS`, `TURNOS_INTERVALO_MS`, `IA_INTERVALO_MS` (worker, padrão 30000). Reserva de IA, só quando o Center não tem configuração: `IA_RESERVA_FORNECEDOR`, `IA_RESERVA_MODELO`, `IA_RESERVA_CHAVE`, `IA_RESERVA_TETO_LEVANTAMENTO_CENTAVOS`, `IA_RESERVA_TETO_MENSAL_CENTAVOS`, `IA_RESERVA_LOJAS` (app). `IA_FORNECEDOR_SIMULADO` só em ensaio, nunca em produção.

## 3. Pasta de mídia

```sh
mkdir -p /srv/panduno/data/media && chown 1000:1000 /srv/panduno/data/media   # uid 1000 = usuário node da imagem
```

## 4. Subir

```sh
cd /srv/panduno/stack && set -a && . ../env/panduno.env && set +a && docker stack deploy -c stack.yml panduno
docker service logs -f panduno_app      # "prisma migrate deploy" no banco de identidade e depois o Next
docker service logs -f panduno_worker   # "[worker] worker-xxxx no ar"
curl -fsS https://app.panduno.com.br/api/health
```

## 5. Criar a Loja Modelo (central)

Dentro do container da central, que já tem a `DATABASE_URL` do Center:

```sh
docker exec -it -e MODELO_TITULAR_EMAIL=<email-do-bruno> -e MODELO_TITULAR_NOME="<nome>" \
  $(docker ps -qf name=panduno_admin) npm run loja-modelo
```

`MODELO_NOME` é opcional (padrão "Loja Modelo Panduno"). O script cria o cliente marcado como modelo, a loja, o trabalho de provisionamento e libera todos os módulos como cortesia. Imprime `MODELO_TENANT_ID=lj_...`. Pode rodar de novo sem duplicar.

Em até alguns segundos o worker abre a loja. Na central, em Clientes, ela aparece com o selo "Loja modelo" e o status Pronta.

## 6. Popular a Loja Modelo (app)

Depois que a loja estiver Pronta:

```sh
docker exec -it -e MODELO_TENANT_ID=lj_... -e MODELO_FUSO=America/Rio_Branco \
  $(docker ps -qf name=panduno_app) npm run popular-loja-modelo
```

O script aceita o convite do titular (link lido da `EmailOutbox`), cria setores, equipamentos, colaboradores, modelos e agendas e imprime uma tabela papel / e-mail / senha. As senhas só existem no terminal: anote na hora. Pode rodar de novo sem duplicar; contas que já existem mantêm a senha (para trocar, use a tela de Pessoas ou `definirSenha` de `scripts/comum/cenario.ts`).

## 7. Conferir

- Entrar em https://app.panduno.com.br com cada conta da tabela.
- Na central, Painel e Assinaturas não contam a loja modelo.

## Voltar atrás

`docker service rollback panduno_app` (ou `panduno_worker`) volta à imagem anterior. As migrações do banco de identidade e do Center são só aditivas.
