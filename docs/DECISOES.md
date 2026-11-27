# Decisões

## 2026-11-27: Repositório público por enquanto
O GitHub dos repositórios privados estourou a cota do mês. O repositório nasce público e vira privado depois. Por isso nenhum segredo entra no git.

## 2026-11-27: Panduno isolado na KVM 2
Pasta, stack, rede e Postgres próprios, porque o projeto vai para uma KVM 8 depois. Assim a migração não depende dos outros serviços da KVM 2.

## 2026-11-27: Começar pela central administrativa
Ela é a base de tudo: recebe os leads da landing (hoje eles se perdem), guarda planos e assinaturas e é onde o gateway vai ser plugado. O checkout e o app do cliente dependem dela.

## 2026-11-27: Stack confirmada
Next.js + TypeScript + Prisma + Postgres 16 + Better Auth + Tailwind. Ela escala na horizontal, porque a central não guarda estado e roda em várias réplicas. O limite hoje é a KVM 2 (2 vCPU); o próximo passo é a KVM 8 e, mais pra frente, um banco gerenciado.

## 2026-11-27: Gateway = Stripe
O Bruno vai criar uma conta nova com os dados da Panduno. Começamos no modo de teste. As chaves ficam só em /srv/panduno/env, nunca no chat nem no git.

## 2026-11-27: Acesso à central
No começo só o Bruno. O login já nasce com papéis (owner, admin, suporte) para cadastrar a equipe depois sem retrabalho.

## Gateway: comparação feita antes da escolha
Requisitos: checkout simples, cartão + Apple Pay (+ Google Pay e Pix), assinatura recorrente com teste grátis de 7 dias e webhook para liberação automática.

| Gateway | Prós | Contras |
|---|---|---|
| Stripe | Teste grátis e assinatura nativos, Apple/Google Pay prontos, checkout hospedado excelente | Pix sem recorrência; as taxas no BR são um pouco maiores |
| Asaas | Pix, boleto e cartão recorrente, muito usado no BR, taxas boas | Apple Pay limitado; o checkout é menos polido |
| Pagar.me / Mercado Pago | Conhecidos do público BR | API e experiência de assinatura mais trabalhosas |

Recomendação inicial: **Stripe** para cartão, Apple Pay e teste grátis. Depois avaliar o Pix pelo Asaas, se fizer falta.

## 2026-11-27: Acesso do cliente e inadimplência
`Client.acessoLiberado` vale `true` em TRIALING, ACTIVE e PAST_DUE. PAST_DUE mantém o acesso durante as novas tentativas da Stripe; só o cancelamento (ou unpaid) corta. Detalhes em ARQUITETURA.md.

## 2026-11-27: Chaves da Stripe no banco, cifradas
O OWNER cola as chaves em /configuracoes/pagamentos; elas ficam cifradas (AES-256-GCM) na tabela Setting. Variáveis STRIPE_* servem de reserva. Assim trocar de teste para produção não exige redeploy.
