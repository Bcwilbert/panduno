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
| `checkout.session.completed` (pagamento único) e `checkout.session.async_payment_succeeded` | Se tiver algum produto avulso ligado e estiver pago (ou com cupom de 100%), envia o link da entrega por e-mail |
| `customer.subscription.created/updated/deleted` | Sincroniza a assinatura |
| `invoice.paid`, `invoice.payment_failed` | Sincroniza a assinatura da fatura (renovação paga ou cobrança falha) |

Em todo evento a central busca o estado atual da assinatura na Stripe em vez de confiar no corpo do evento, então eventos fora de ordem não fazem o status regredir. Idempotência: os ids dos eventos processados ficam em `StripeEvent`. Erro de processamento devolve 500 (a Stripe reenvia; os tratadores são idempotentes); assinatura inválida devolve 400.

**Regra de acesso (`Client.acessoLiberado`).** É o que o app do cliente vai consultar. Fica `true` se o cliente tem alguma assinatura em `TRIALING`, `ACTIVE` ou `PAST_DUE`. Fica `false` em `CANCELED` (inclui `unpaid`, `incomplete_expired` e `paused` da Stripe) e `INCOMPLETE`. `PAST_DUE` mantém o acesso de propósito: é a janela em que a Stripe ainda tenta cobrar de novo (Smart Retries); cortar na primeira falha de cartão perde cliente bom. Quando as tentativas acabam, a Stripe cancela a assinatura (confira em Configurações de Billing > Recuperação de pagamentos que a ação final é cancelar) e o acesso cai sozinho.

**Produtos avulsos (pagamento único).** São quatro: Kit Preço Certo, Fichas de montagem (oferta extra na mesma compra), Kit Texto Certo e Motion no Papo, cada um ligado pela variável com o código dele na Stripe (`KIT_`, `FICHAS_`, `TEXTO_` e `MOTION_STRIPE_PRODUCT_ID`). A compra nasce num Payment Link da Stripe, que redireciona para `/kit?session_id={CHECKOUT_SESSION_ID}`. A página e os downloads (`/api/kit/...`) consultam a sessão na Stripe a cada acesso e só abrem o que estiver entre os itens pagos dela, se ela estiver concluída (`complete`) e não estiver `unpaid` (cupom de 100% também abre). O webhook envia o mesmo link por e-mail, uma vez por compra (trava `kit_email:<sessão>` em `StripeEvent`); sem SMTP ou com envio recusado, devolve 500 e a Stripe reenvia. Os arquivos ficam em `/srv/panduno/data/kit`, volume só leitura: nunca no git nem na imagem, que são públicos; se faltar um, o resto da compra continua sendo entregue e o erro vai para o log. O Kit Preço Certo, o Kit Texto Certo e o Motion no Papo têm uma página de comandos, em `/kit/comando-da-nota?session_id=...`, `/kit/texto-certo?session_id=...` e `/kit/motion-no-papo?session_id=...`, com a mesma conferência e um cabeçalho que bloqueia pedidos de rede. A central não guarda dados do comprador. Reembolso não fecha o link. Os downloads são a única rota em `src/pages/api`: nas rotas de `src/app` o Next descarta o `Content-Length`. Código: `src/lib/kit.ts` e `src/lib/produtos.ts`.

**Resumo dos produtos (Painel).** Os produtos vêm de `src/lib/produtos.ts`. Preço, quantidade e total são lidos da Stripe e ficam 5 minutos na memória: só entram compras concluídas, pagas e acima de R$ 0, menos os reembolsos. Pessoas cadastradas vêm de `Lead`, um WhatsApp por pessoa. Gasto em campanha e conteúdos ficam em `ProdutoDia`, gravados pelo servidor com `scripts/gravar-resumo.ts`; não há rota para isso. Código: `src/lib/resumo-produtos.ts`.

**Customer Portal.** O botão "Abrir portal do cliente" (página do cliente, OWNER/ADMIN) cria uma sessão do portal e abre/copia o link. A configuração do portal é criada pela API na primeira vez (faturas, trocar cartão, cancelar no fim do período) e o id fica em `Setting`.

**Fora do escopo por ora.** Invoicing da Stripe para contratos especiais, emissão de NFS-e (a Stripe não emite nota no Brasil), Pix recorrente, Connect e os eventos de risco (disputa, reembolso, alerta de fraude).

## Ecossistema: app do produto, banco por loja e worker (Entrega 1)

```
 Stripe -> webhook (Center) -> TenantRegistry + ProvisioningJob (banco do Center)
                                         |
                              worker (apps/app, scripts/worker.ts)
                                         |  cria banco + role, migra, convida o titular
              +--------------------------+--------------------------+
              v                                                     v
   panduno_identity (identidade)                     panduno_t_<id> (um por loja)
   AppIdentity, TenantMembership, TenantInvite,      Sector, Equipment, SectorMember,
   TenantConnection, TenantProjection, EmailOutbox   TenantSetting, AuditTrail
              ^                                                     ^
              +------------------ app.panduno.com.br ---------------+
                       (apps/app: sessão -> vínculo -> registro de conexões -> pool da loja)
```

**Quem fala com quem.** O app do produto só conhece o banco de identidade e, por loja, a role de execução daquela loja. Ele nunca abre o banco do Center. Tudo que o produto precisa saber do lado comercial (plano, teste, módulos liberados, política aceita) chega por uma **projeção** (`TenantProjection`) que o worker grava. Só o worker tem `CENTER_DATABASE_URL` e `ADMIN_DATABASE_URL`.

**Bancos e credenciais** (cluster Postgres único por enquanto; mover uma loja é trocar a linha de `TenantConnection`):

| Banco | Dono / quem acessa | Conteúdo |
|---|---|---|
| `panduno` (Center) | role do Center; o worker lê e escreve só as tabelas de loja | leads, clientes, planos, assinaturas, `TenantRegistry`, `ProvisioningJob`, módulos, direitos, política comercial |
| `panduno_identity` | role de identidade (app e worker) | quem é quem, vínculos pessoa x loja, convites, registro de conexões, projeções, outbox de e-mail |
| `panduno_t_<hex do id>` | dono: role de provisionamento; execução: `panduno_app_<hex>` | operação de uma loja |

Cada banco de loja tem `REVOKE CONNECT ... FROM PUBLIC` e uma role própria com `CONNECT` só nele, `NOSUPERUSER NOCREATEDB NOCREATEROLE`, limite de conexões e privilégios só de dados (SELECT/INSERT/UPDATE/DELETE), sem DDL e sem acesso a `_panduno_migracoes`. Os bancos fixos (`panduno`, `panduno_identity`, `postgres`, `template1`) também perdem o `CONNECT` público: o teste mostrou que, sem isso, qualquer role de loja entrava pelo banco `postgres`. A identidade de provisionamento/migração (`panduno_prov`: `CREATEDB CREATEROLE`, sem superusuário) é outra credencial, usada só pelo worker. A senha da role de cada loja é gerada uma vez, cifrada (AES-256-GCM, `CONNECTION_ENCRYPTION_KEY`) e guardada em `TenantConnection`; o Center guarda só o destino (`dbName`, `dbHost`, `schemaVersion`).

**Caminho de uma requisição** (`src/lib/contexto.ts`, `src/lib/loja.ts`): sessão do Better Auth -> vínculo `ATIVO` na identidade -> estado da loja (preparando/pronta/suspensa) -> registro de conexões -> pool do banco daquela loja (`src/lib/tenant/pool.ts`: no máximo `TENANT_MAX_POOLS` pools por réplica, `TENANT_POOL_MAX` conexões cada, encerramento do ocioso e revalidação do registro a cada 30 s). O tenant escolhido (cookie `panduno_loja`) é só um palpite: sem vínculo ativo ele é ignorado (cookie) ou negado com mensagem única (parâmetro explícito). Mudar papel, setor ou remover alguém vale na próxima requisição, porque nada disso fica cacheado na sessão.

**Identidade do produto.** Better Auth no banco `panduno_identity`, com as tabelas `app_identity`, `app_session`, `app_account`, `app_verification` e cookie de prefixo `panduno-app`, sem domínio (vale só em `app.panduno.com.br`). Não compartilha usuário, sessão nem cookie com o Center. Cadastro público desligado: a conta nasce no aceite do convite. Convite: token de 32 bytes (só o sha256 fica no banco), 7 dias, uso único (UPDATE condicional), reenvio revoga o anterior. Quem já tem conta precisa entrar com o e-mail do convite para aceitar.

**Permissões** (`src/lib/permissoes.ts`, matriz da seção 07 do PRD): papéis `TITULAR`, `GERENTE`, `COLABORADOR` e a permissão `revisor`, independente do papel. Páginas e ações do servidor chamam `exigirAcao`; o menu só esconde link. `podeConferirCorrecao` compara a identidade real: quem fez a correção não a confere, mesmo acumulando papéis.

**Provisionamento** (`src/worker/`): o webhook do Center grava `TenantRegistry` (id opaco `lj_<24 hex>`, único por cliente) e `ProvisioningJob` (chave única `provision:<tenantId>`) com `INSERT ... ON CONFLICT DO NOTHING`; evento repetido reencontra a mesma loja. O worker reserva o trabalho com `SELECT ... FOR UPDATE SKIP LOCKED` + reserva com prazo (reserva vencida volta à fila) e executa nove passos, cada um anotado em `ProvisioningStep` e idempotente: `criar_banco`, `criar_role`, `migrar`, `configuracoes_minimas`, `vinculo_titular`, `convite`, `marcador_saude`, `projetar_direitos`, `pronto`. Retoma do último passo confirmado; até 6 tentativas com espera crescente; depois `FAILED` e loja em `ERROR`, e um novo evento do Stripe recoloca na fila. No fim, reavalia a assinatura: se caiu durante a preparação a loja fica `SUSPENDED` em vez de `READY`. O e-mail de convite vai para `EmailOutbox` na mesma transação do convite; o envio real só liga com `EMAIL_ENVIO_ATIVO=true` e SMTP configurado, e o corpo (que traz o link) é apagado depois de enviado.

**Migrações por loja** (`prisma-tenant/migrations`, `src/lib/tenant/migrar.ts`): SQL versionado, aplicado banco a banco pelo worker sob lock consultivo, uma transação por migração, registrado em `_panduno_migracoes` (nome + checksum; migração alterada depois de aplicada é recusada). A versão aplicada vai para `TenantRegistry.schemaVersion`. Para evoluir o schema: gerar nova pasta com `prisma migrate diff` e rodar o passo `migrar` nas lojas existentes (primeiro numa loja de teste, depois em lote; o passo é idempotente e reaplica os privilégios).

**Direitos por módulo** (`apps/admin/src/lib/lojas.ts`): `Module` (CHECKLISTS, WHATSAPP) e `ModuleEntitlement` (origem TRIAL/PAGO, início, fim, estado). TRIALING concede Checklists e WhatsApp até o fim do teste; ACTIVE concede Checklists pago e expira o teste; PAST_DUE mantém; CANCELED revoga e suspende a loja. `Client.acessoLiberado` continua sendo recalculado como antes. O WhatsApp pago (adicional de R$ 19,90) fica para a Entrega 3.

**Política comercial** (`apps/admin/src/lib/politica-comercial.ts`): `CommercialPolicy` versionada (v1 criada pela migração), `PolicyAcceptance` por contrato e funções puras `calcularMulta`, `teveAvisoPrevio` e `calcularRetencao`. `ExclusaoProgramada` só agenda e registra: nenhuma exclusão automática existe.

**Mídia privada** (`src/lib/storage`): interface `ArmazenamentoPrivado`; implementação local em disco (`MEDIA_ROOT/<tenantId>/<chave>`, chaves validadas contra `..`) e URL assinada (HMAC, 60 s por padrão) servida por `/api/media/<tenantId>/<chave>` só depois de checar sessão + vínculo com a loja da URL. Trocar por S3/MinIO = nova classe implementando a interface em `armazenamento()`.

**Backup e restauração por loja**: `infra/kvm/backup-tenants.sh` e `restore-tenant.sh`; procedimento em `docs/BACKUP-LOJAS.md`.

**Produção do app e Loja Modelo.** O app (`app.panduno.com.br`) e o worker rodam na mesma stack da central (`infra/stack.yml`, serviços `app` e `worker`, imagem `ghcr.io/bcwilbert/panduno-app`). O worker usa no Center a role `panduno_worker_center`, com GRANT só nas tabelas de loja (`infra/kvm/init-producao.sql`), e o provisionamento usa `panduno_prov` (sem superusuário). A **Loja Modelo** é um `Client` com `modelo = true`: loja real, sem assinatura Stripe, sempre `READY` (o passo `pronto` do worker não a suspende), com plano exibido "Loja modelo" e todos os módulos liberados com a origem de direito `MODELO`. A central a marca com o selo "Loja modelo" e a deixa fora de MRR, contadores e conversão. Passo a passo: `infra/kvm/DEPLOY-APP.md`.

**Ambiente local**: `infra/dev/` (Postgres 16, app, worker). `infra/dev/demo.sh` roda a demonstração completa.

**Chamados de suporte.** "Falar com o suporte" no app abre um diálogo (`components/suporte.tsx`) que grava um chamado no banco de identidade (`SupportTicket`, `SupportMessage`, `SupportAttachment`; código legível `SUP-0001` a partir de uma sequência global). O app guarda quem abriu (nome, e-mail e papel congelados), a loja, a página, o user agent e o tamanho da tela; prints (até 3, 5 MB, PNG/JPEG/WebP, tipo conferido pelos bytes, EXIF/GPS removidos) ficam em `bytea`. O titular vê todos os chamados da loja; os demais, só os seus; responder é de quem abriu. Limite de 5 chamados e 20 mensagens por hora por pessoa. O worker (`src/worker/suporte.ts`, ciclo `SUPORTE_INTERVALO_MS`, 15 s) copia chamados, mensagens e prints para o Center e traz de volta as respostas da equipe e o status (vence quem mudou por último). Os ids são os mesmos nas duas pontas e toda cópia é `ON CONFLICT DO NOTHING`. Na central, a página Chamados lista (não lidos primeiro, filtro por status, contador no menu), mostra o detalhe e responde; prints saem por `/api/chamados/anexo/[id]`, só para a equipe logada. Aviso por e-mail/WhatsApp: ponto de ligação em `avisarEquipe` (`apps/app/src/lib/chamados/servico.ts`).


**Módulos no app.** O catálogo (`apps/app/src/lib/modulos.ts`) é a fonte única do que existe: chave (a mesma de `Module`/`TenantProjection.modulos`), nome, descrição, rota inicial, páginas do menu, prefixos de rota e `disponivel` (já construído) ou "em breve". `permissoes.ts` decide quem acessa (`modulosAcessiveis`), quem passa pela tela inicial (`veTelaInicial`: titular, gerente ou 2+ módulos; colaborador com um módulo só entra direto) e a vitrine (`cartoesDeModulos`: Contratado, Não contratado ou Em breve; só titular e gerente veem os dois últimos). A tela inicial é `/`; o Hoje de Checklists vive em `/checklists`. Páginas de módulo chamam `exigirModulo`/`exigirAcaoNaPagina(acao, modulo)`: módulo não contratado por URL volta para `/?aviso=modulo`. A casca mostra só o menu do módulo atual (o módulo vem do caminho, via `moduloDaRota`) e o seletor "Módulo: X" lista os acessíveis mais o Início. "Quero conhecer" abre o diálogo de suporte já como Sugestão e com o assunto preenchido. Módulo novo = uma entrada no catálogo, as páginas sob o prefixo e `exigirModulo` nelas; ele aparece sozinho na tela inicial e no seletor.
