# Panduno

Gestão para pequenos e médios restaurantes. Projeto em desenvolvimento.

| Parte | Domínio | Onde está | Status |
|---|---|---|---|
| Landing page | https://panduno.com.br | `apps/landing` | no ar |
| Central administrativa | https://panduno.center | `apps/admin` | v1 pronta, aguardando deploy |
| Sistema do cliente (Checklists e os outros módulos) | a definir | `apps/app` | depois |

## Mapa do repositório

```
apps/
  landing/        site estático (HTML/CSS/JS + GSAP + Lenis)
  landing-qa/     scripts de QA visual (Playwright)
  admin/          central administrativa (Next.js + Prisma + Better Auth), panduno.center
infra/
  landing/        stack Docker Swarm + nginx da landing
  kvm/            como a KVM é organizada e como migrar
brand/            kit de marca (logos, fontes, tokens) e brand book
docs/             PRD, arquitetura, roadmap e decisões
```

## Central administrativa (`apps/admin`)

Desenvolvimento local:

```bash
cd apps/admin
cp .env.example .env          # preencha DATABASE_URL e BETTER_AUTH_SECRET
npm install
npx prisma migrate dev        # aplica as migrações no Postgres local
CREATE_OWNER_PASSWORD='...' npm run create-owner -- --email voce@exemplo.com --name "Seu Nome"
npm run dev
```

- O cadastro público está desligado. O primeiro proprietário nasce pelo script `create-owner`; os demais, pela página Usuários.
- `POST /api/leads` recebe os cadastros da landing (CORS, honeypot e limite por IP). `GET /api/health` confere o app e o banco.
- A imagem é construída pelo GitHub Actions (`.github/workflows/admin.yml`) e publicada em `ghcr.io/bcwilbert/panduno-admin`. Ao subir, o container roda `prisma migrate deploy`. Para criar o proprietário em produção: `docker exec -it <container> npm run create-owner -- --email ... --name ...` com `CREATE_OWNER_PASSWORD` no ambiente.

## Regras

- **Nenhum segredo entra no git.** Senhas e tokens ficam em `.env` no servidor. O repositório só guarda `.env.example`.
- Este repositório é **público por enquanto**. Ele vai virar privado depois. Mesmo assim, escreva sempre como se fosse público.
- As mensagens de commit são em português e explicam o porquê da mudança.

Leia `docs/` antes de mexer.
