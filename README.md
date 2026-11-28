# Panduno

Gestão para pequenos e médios restaurantes. Projeto em desenvolvimento.

| Parte | Domínio | Onde está | Status |
|---|---|---|---|
| Landing page | https://panduno.com.br | `apps/landing` | no ar |
| Central administrativa (com cobrança Stripe) | https://panduno.center | `apps/admin` | cobrança pronta, aguardando deploy e chaves de produção |
| Sistema do cliente (setores, pessoas e, depois, Checklists) | https://app.panduno.com.br | `apps/app` | fundação pronta para revisão (Entrega 1), sem deploy |

## Mapa do repositório

```
apps/
  landing/        site estático (HTML/CSS/JS + GSAP + Lenis)
  landing-qa/     scripts de QA visual (Playwright)
  admin/          central administrativa (Next.js + Prisma + Better Auth), panduno.center
  app/            app do restaurante e worker de provisionamento (Next.js + Prisma + Better Auth), app.panduno.com.br
infra/
  landing/        stack Docker Swarm + nginx da landing
  kvm/            como a KVM é organizada, como migrar e os backups (Center e lojas)
  dev/            ambiente local de teste (Postgres 16, app, worker) e demonstração
brand/            kit de marca (logos, fontes, tokens) e brand book
docs/             PRD, arquitetura, roadmap e decisões
```

## Central administrativa (`apps/admin`)

Desenvolvimento local:

```bash
cd apps/admin
cp .env.example .env          # preencha DATABASE_URL, BETTER_AUTH_SECRET e SETTINGS_ENCRYPTION_KEY
npm install
npx prisma migrate dev        # aplica as migrações no Postgres local
CREATE_OWNER_PASSWORD='...' npm run create-owner -- --email voce@exemplo.com --name "Seu Nome"
npm run dev
```

- O cadastro público está desligado. O primeiro proprietário nasce pelo script `create-owner`; os demais, pela página Usuários.
- `POST /api/leads` recebe os cadastros da landing (CORS, honeypot e limite por IP). `GET /api/health` confere o app e o banco.
- **Cobrança (Stripe).** `/assinar` é a página pública de planos e checkout; `/api/checkout` cria a sessão; `POST /api/stripe/webhook` libera e bloqueia o acesso. O OWNER cadastra as chaves em Pagamentos (cifradas no banco com `SETTINGS_ENCRYPTION_KEY`; as variáveis `STRIPE_*` são reserva). Para testar localmente: Postgres em Docker, `stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to localhost:3000/api/stripe/webhook`, e cole o `whsec_` que ele mostrar. Arquitetura e regra de acesso em `docs/ARQUITETURA.md`.
- A imagem é construída pelo GitHub Actions (`.github/workflows/admin.yml`) e publicada em `ghcr.io/bcwilbert/panduno-admin`. Ao subir, o container roda `prisma migrate deploy`. Para criar o proprietário em produção: `docker exec -it <container> npm run create-owner -- --email ... --name ...` com `CREATE_OWNER_PASSWORD` no ambiente.

## App do produto (`apps/app`)

Ambiente local completo, com as duas lojas de demonstração: `infra/dev/demo.sh` (precisa de Docker). Testes: `cd apps/app && npm test` (unitários) e `npm run test:integracao` (com `infra/dev/up.sh db` no ar). Arquitetura em `docs/ARQUITETURA.md`; backup e restauração por loja em `docs/BACKUP-LOJAS.md`.

## Regras

- **Nenhum segredo entra no git.** Senhas e tokens ficam em `.env` no servidor. O repositório só guarda `.env.example`.
- Este repositório é **público por enquanto**. Ele vai virar privado depois. Mesmo assim, escreva sempre como se fosse público.
- As mensagens de commit são em português e explicam o porquê da mudança.

Leia `docs/` antes de mexer.
