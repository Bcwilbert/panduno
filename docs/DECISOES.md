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

## 2026-11-29: Entrega 1 (fundação do ecossistema). Decisões e parâmetros em aberto

Decisões tomadas na implementação, cada uma reversível. As que dependem do negócio viraram parâmetro (política comercial) e estão marcadas.

- **Identidade do produto em banco próprio (`panduno_identity`)**, com tabelas e cookie próprios (`panduno-app`). Escolhido em vez de um schema dentro do banco do Center porque o produto não precisa de nenhuma credencial do Center, e uma sessão de colaborador nunca fica a um erro de configuração do banco comercial. O custo é um banco a mais para o backup (já coberto em `docs/BACKUP-LOJAS.md`).
- **Uma loja por cliente.** `TenantRegistry.clientId` é único. O PRD pede avaliar a limitação de `Client.email` único antes de vender mais de um contrato ao mesmo titular. Quem tiver duas lojas hoje precisaria de dois e-mails de cliente; a identidade do produto, porém, já aceita uma pessoa em várias lojas (seletor de loja) sem misturar dados.
- **Registro de conexões no banco de identidade, não no Center.** O Center guarda o destino (`dbName`, `dbHost`, `schemaVersion`); a credencial cifrada fica em `TenantConnection`. Assim o app nunca precisa de acesso ao Center.
- **Projeção de direitos em vez de consulta ao Center.** O produto lê `TenantProjection`, gravada pelo worker. Hoje ela é preenchida no provisionamento; a atualização contínua quando o direito muda (`module.entitlement_changed`) entra com a Entrega 3.
- **Worker dentro de `apps/app`**, mesma imagem do app com outro comando. Menos uma imagem para manter. O worker acessa o Center por SQL cru, sem carregar o cliente Prisma do Center.
- **Migrador próprio para os bancos de loja** (SQL versionado + checksum + lock), em vez de `prisma migrate` por banco, que exigiria um processo e um shadow database por loja.
- **Convite do titular sem setores**; o titular enxerga todos por papel. Gerentes só convidam colaboradores para os próprios setores e só concedem revisão se a têm.
- **Remover alguém não mexe na sessão**: o vínculo é conferido a cada requisição, então o acesso à loja acaba na hora. A sessão do Better Auth (que vale para todas as lojas da pessoa) continua.
- **PAST_DUE não provisiona.** Só TRIALING e ACTIVE abrem loja nova. PAST_DUE mantém uma loja que já existe (regra da recuperação já adotada no Center).
- **Falha definitiva do provisionamento** (6 tentativas) deixa a loja em `ERROR`; um novo evento da Stripe recoloca o trabalho na fila.
- **E-mail de convite na outbox**, envio real atrás de `EMAIL_ENVIO_ATIVO`. Sem SMTP o convite fica retido e o titular não recebe nada: antes de abrir ao público, configurar o SMTP e ligar a flag.

### Política comercial (parâmetros em `CommercialPolicy`, versão 1)

| Parâmetro | Valor | Observação |
|---|---|---|
| `multaModo` | `DESCONTO_MESES_RESTANTES` | (Mensal − plano) × meses restantes |
| `mensalidadeReferenciaCentavos` | 11990 | mensalidade do Mensal, base da diferença |
| `multaTetoPercentualRestante` | 50 | vale o menor entre a fórmula e 50% das mensalidades restantes |
| `reembolso` | `SEM_REEMBOLSO_PROPORCIONAL` | exceção legal: arrependimento de 7 dias (art. 49 do CDC) = teste sem cobrança |
| `avisoPrevioDias` | 30 | |
| `retencaoComAvisoDias` | 30 | só leitura + exportação, depois exclusão |
| `retencaoSemAvisoDias` | 0 | sem janela de exportação |
| `retencaoFiscalAnos` | 5 | dados de cobrança do Center |

Pontos que o exemplo do PRD não fecha e foram assumidos:

- **"Meses restantes"** não conta o mês em que a pessoa sai (ele já está pago e não volta). Sair no 4º mês de 12 deixa 8. No 1º mês deixam 11.
- **O teto muda o exemplo.** Anual saindo no mês 4: a fórmula dá (119,90 − 59,90) × 8 = **R$ 480,00**, mas o teto de 50% das 8 mensalidades restantes é 59,90 × 8 × 50% = R$ 239,60. Como vale o menor dos dois, **a multa cobrada com os defaults é R$ 239,60**. Os testes cobrem os dois números. Se a intenção era cobrar R$ 480,00, o teto precisa subir para pelo menos 100% (e mesmo assim o teto de 100% daria R$ 479,20) ou ser calculado sobre outra base. Decisão do negócio.
- **O aceite da política** é gravado (`PolicyAcceptance`) no primeiro estado elegível, com `origem = CHECKOUT_STRIPE`. Isso registra a versão vigente, mas **não prova que a pessoa leu**: o `/assinar` ainda não mostra os termos nem exige o aceite. Antes de vender, exibir as condições no checkout (e, se for o caso, `consent_collection` na Stripe).
- **Exclusão de dados** só agenda (`ExclusaoProgramada`); a operação de apagar, auditada, não existe nesta entrega.

### Ainda sem decisão do negócio
Limites de mídia e de mensagens por loja, prazos de atendimento, política de exportação (formato e canal), meta de RPO/RTO e se o reinício de fidelidade acontece ao trocar de plano.
