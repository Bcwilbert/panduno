# Panduno

Gestão para pequenos e médios restaurantes. Projeto em desenvolvimento.

| Parte | Domínio | Onde está | Status |
|---|---|---|---|
| Landing page | https://panduno.com.br | `apps/landing` | no ar |
| Central administrativa | https://panduno.center | `apps/admin` | a construir |
| Sistema do cliente (Checklists e os outros módulos) | a definir | `apps/app` | depois |

## Mapa do repositório

```
apps/
  landing/        site estático (HTML/CSS/JS + GSAP + Lenis)
  landing-qa/     scripts de QA visual (Playwright)
  admin/          central administrativa (panduno.center), ainda vazio
infra/
  landing/        stack Docker Swarm + nginx da landing
  kvm/            como a KVM é organizada e como migrar
brand/            kit de marca (logos, fontes, tokens) e brand book
docs/             PRD, arquitetura, roadmap e decisões
```

## Regras

- **Nenhum segredo entra no git.** Senhas e tokens ficam em `.env` no servidor. O repositório só guarda `.env.example`.
- Este repositório é **público por enquanto**. Ele vai virar privado depois. Mesmo assim, escreva sempre como se fosse público.
- As mensagens de commit são em português e explicam o porquê da mudança.

Leia `docs/` antes de mexer.
