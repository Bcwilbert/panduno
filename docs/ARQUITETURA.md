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
- **Pagamentos**: Stripe. Os webhooks chegam na central, que atualiza a assinatura e libera ou bloqueia o acesso do cliente (veja "Cobrança" abaixo).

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

## Cobrança (Stripe)

Gateway: Stripe, em reais, Checkout hospedado (redirect), assinatura em modo de cobrança flexível, SDK `stripe` na versão padrão da API que ele traz (sem fixar `apiVersion`).

**Chaves.** Ficam na tabela `Setting`, cifradas com AES-256-GCM (`SETTINGS_ENCRYPTION_KEY`, 32 bytes em base64), editadas só pelo OWNER em `/configuracoes/pagamentos`. A tela nunca devolve o segredo (só os 4 últimos caracteres). Se o banco estiver vazio, valem `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` e `STRIPE_WEBHOOK_SECRET`. O modo (teste ou produção) vem do prefixo da chave secreta. Código: `src/lib/stripe.ts`, `src/lib/cripto.ts`.

**Fluxo de assinatura.**
1. `/assinar` (público) lista os planos ativos que já têm preço na Stripe. O formulário faz POST em `/api/checkout` (limite por IP, honeypot, checagem de origem).
2. A rota cria ou reaproveita o `Client` pelo e-mail e o Customer da Stripe (`Client.stripeCustomerId`) e cria a Checkout Session: `mode=subscription`, `payment_method_collection=always`, `trial_period_days = Plan.trialDias` (se maior que 0), `client_reference_id = Client.id`, metadata `planId`/`clientId`. E-mail que já tem acesso liberado recebe 409 (evita assinatura duplicada e teste grátis repetido).
3. O cliente paga na Stripe e volta em `/assinar/sucesso?session_id=...`, que só confirma (a liberação não depende dessa página).
4. O webhook atualiza `Subscription` e `Client.acessoLiberado`.

**Planos.** Cada plano é um Product na Stripe. Preço é imutável: ao mudar valor ou intervalo, cria-se um Price novo, ele vira o padrão do Product e o antigo é arquivado. Assinaturas antigas continuam no preço antigo e seguem resolvendo para o mesmo plano pelo Product. Desativar o plano arquiva o Product. Código: `src/lib/planos.ts`.

**Webhook** (`POST /api/stripe/webhook`, corpo cru, assinatura verificada com o segredo salvo):

| Evento | O que faz |
|---|---|
| `checkout.session.completed` | Garante o vínculo cliente x customer, marca o lead como convertido e sincroniza a assinatura |
| `customer.subscription.created/updated/deleted` | Sincroniza a assinatura |
| `invoice.paid`, `invoice.payment_failed` | Sincroniza a assinatura da fatura (renovação paga ou cobrança falha) |

Em todo evento a central busca o estado atual da assinatura na Stripe em vez de confiar no corpo do evento, então eventos fora de ordem não fazem o status regredir. Idempotência: os ids dos eventos processados ficam em `StripeEvent`. Erro de processamento devolve 500 (a Stripe reenvia; os tratadores são idempotentes); assinatura inválida devolve 400.

**Regra de acesso (`Client.acessoLiberado`).** É o que o app do cliente vai consultar. Fica `true` se o cliente tem alguma assinatura em `TRIALING`, `ACTIVE` ou `PAST_DUE`. Fica `false` em `CANCELED` (inclui `unpaid`, `incomplete_expired` e `paused` da Stripe) e `INCOMPLETE`. `PAST_DUE` mantém o acesso de propósito: é a janela em que a Stripe ainda tenta cobrar de novo (Smart Retries); cortar na primeira falha de cartão perde cliente bom. Quando as tentativas acabam, a Stripe cancela a assinatura (confira em Configurações de Billing > Recuperação de pagamentos que a ação final é cancelar) e o acesso cai sozinho.

**Customer Portal.** O botão "Abrir portal do cliente" (página do cliente, OWNER/ADMIN) cria uma sessão do portal e abre/copia o link. A configuração do portal é criada pela API na primeira vez (faturas, trocar cartão, cancelar no fim do período) e o id fica em `Setting`.

**Fora do escopo por ora.** Invoicing da Stripe para contratos especiais, emissão de NFS-e (a Stripe não emite nota no Brasil), Pix recorrente, Connect e os eventos de risco (disputa, reembolso, alerta de fraude).
