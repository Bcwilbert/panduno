# Roadmap

## Fase 0: Fundação (agora)
- [x] Domínios panduno.com.br e panduno.center
- [x] Landing no ar
- [ ] E-mail contato@panduno.com.br (aguardando a verificação da GoDaddy)
- [x] Repositório no GitHub
- [x] Pasta `/srv/panduno` na KVM 2, rede `panduno-net` e Postgres 16 próprio (stack `panduno`)
- [x] Backup diário do banco (cron 6h30 na KVM, `infra/kvm/backup.sh`, guarda 14 dias)

## Fase 1: Central administrativa v1
- [x] Login da equipe (Better Auth, papéis OWNER/ADMIN/SUPPORT, página de usuários)
- [x] Leads: o formulário da landing grava na central, e o painel lista, filtra e marca o status de cada lead
- [x] Central no ar em https://panduno.center (stack `panduno`, serviço `admin`, imagem GHCR pública)
- [ ] Clientes (restaurantes)
- [ ] Planos (cadastro de preço, período e recursos)
- [ ] Assinaturas (lista e status, por enquanto sem cobrança)
- [ ] Política de privacidade publicada (a landing depende dela)

## Fase 2: Checkout e cobrança
- [ ] Escolha do gateway
- [ ] Página de planos e checkout (cartão, Apple Pay, Google Pay, Pix)
- [ ] Teste grátis de 7 dias no premium e depois a cobrança recorrente
- [ ] Webhooks: confirmação de pagamento libera o acesso automaticamente; inadimplência bloqueia

## Fase 3: Sistema do cliente
- [ ] App do cliente com o primeiro módulo: Checklists

## Fase 4: Maliá
- [ ] Chat no site que tira dúvidas sobre o sistema, os planos e o pagamento
