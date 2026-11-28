# Roadmap

## Fase 0: Fundação (agora)
- [x] Domínios panduno.com.br e panduno.center
- [x] Landing no ar
- [x] E-mail contato@panduno.com.br (GoDaddy/Titan)
- [x] Repositório no GitHub
- [x] Pasta `/srv/panduno` na KVM 2, rede `panduno-net` e Postgres 16 próprio (stack `panduno`)
- [x] Backup diário do banco (cron 6h30 na KVM, `infra/kvm/backup.sh`, guarda 14 dias)

## Fase 1: Central administrativa v1
- [x] Login da equipe (Better Auth, papéis OWNER/ADMIN/SUPPORT, página de usuários)
- [x] Leads: o formulário da landing grava na central, e o painel lista, filtra e marca o status de cada lead
- [x] Central no ar em https://panduno.center (stack `panduno`, serviço `admin`, imagem GHCR pública)
- [x] Clientes (restaurantes): lista, detalhe e link do portal da Stripe
- [x] Planos (preço, período, teste grátis e recursos), sincronizados com a Stripe
- [x] Assinaturas (lista com filtro de status) e contadores + MRR no painel
- [ ] Política de privacidade publicada (a landing depende dela)

## Fase 2: Checkout e cobrança
- [x] Escolha do gateway (Stripe)
- [x] Página de planos e checkout hospedado (cartão, Apple Pay, Google Pay) em /assinar
- [ ] Pix (a Stripe não tem recorrência no Pix; avaliar Asaas)
- [x] Teste grátis de 7 dias no premium e depois a cobrança recorrente (cartão coletado no início)
- [x] Webhooks: confirmação de pagamento libera o acesso automaticamente; cancelamento bloqueia
- [ ] Ligar em produção: chaves live, endpoint do webhook cadastrado e portal do cliente configurado na Stripe
- [ ] Eventos de risco (`charge.dispute.created`, `charge.refunded`, `radar.early_fraud_warning.created`)
- [ ] Nota fiscal (NFS-e) e Invoicing da Stripe para contratos especiais: fora do escopo por ora

## Fase 3: Sistema do cliente (app.panduno.com.br)
Entregas do PRD do ecossistema (seção 23):
- [x] **Entrega 1, fundação** (branch `entrega-1-fundacao`, aguardando revisão e publicação): registro de lojas, banco PostgreSQL por loja, identidade própria do produto, papéis e setores, mídia privada, provisionamento por worker, backup e restauração por loja, política comercial configurável
- [ ] Entrega 2: Checklists (modelos, agenda, execução móvel, fotos, revisão humana e ações corretivas)
- [ ] Entrega 3: assinatura e avisos (itens por assinatura, aceite do adicional, WhatsApp)
- [ ] Entrega 4: atendimento e piloto (acesso assistido, PWA, ensaios de operação)
- [ ] Entrega 5: guia e evolução

- [ ] Primeiro deploy do app com a **Loja Modelo** (loja real, sem Stripe, marcada na central): branch `deploy-producao`, passo a passo em `infra/kvm/DEPLOY-APP.md`

Para colocar a Entrega 1 no ar: DNS `app.panduno.com.br`, rota no Traefik, `app.env` e `worker.env`, roles do Postgres, volume de mídia, cron do backup, SMTP, texto das condições no checkout (detalhes no relatório da entrega e em `docs/ARQUITETURA.md`).

## Fase 4: Maliá
- [ ] Chat no site que tira dúvidas sobre o sistema, os planos e o pagamento
