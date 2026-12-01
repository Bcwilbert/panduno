-- Prepara o Postgres de produção para o app do cliente e o worker. Idempotente: pode rodar de novo (também reaplica as senhas e os GRANTs).
-- Hoje o cluster só tem o superusuário "panduno", dono do banco "panduno" (o Center, criado pela central).
--
-- RODE DEPOIS que a central subiu e migrou (os GRANTs abaixo apontam para as tabelas de loja do Center).
-- Rode de novo depois de qualquer migração do Center que crie tabela lida pelo worker.
--
-- As senhas NÃO ficam neste arquivo: entram pelo ambiente do psql (\getenv) ou por -v senha_xxx=...
-- Exemplo (sem deixar a senha em histórico de shell; use um arquivo temporário protegido ou as variáveis do seu terminal):
--   docker exec -i -e SENHA_IDENTITY -e SENHA_PROV -e SENHA_WORKER_CENTER <container-do-postgres> \
--     psql -U panduno -d postgres -v ON_ERROR_STOP=1 -f - < infra/kvm/init-producao.sql
--
-- Papéis:
--   panduno_identity       dono do banco panduno_identity (identidade do produto); usada por app e worker
--   panduno_prov           cria bancos e roles de loja (CREATEDB CREATEROLE, sem superuser); só o worker usa
--   panduno_worker_center  lê e escreve só as tabelas de loja do Center; só o worker usa
\set ON_ERROR_STOP on

\if :{?senha_identity} \else \getenv senha_identity SENHA_IDENTITY \endif
\if :{?senha_prov} \else \getenv senha_prov SENHA_PROV \endif
\if :{?senha_worker_center} \else \getenv senha_worker_center SENHA_WORKER_CENTER \endif
\if :{?senha_identity} \else \echo 'Falta a senha_identity (variável SENHA_IDENTITY).' \quit \endif
\if :{?senha_prov} \else \echo 'Falta a senha_prov (variável SENHA_PROV).' \quit \endif
\if :{?senha_worker_center} \else \echo 'Falta a senha_worker_center (variável SENHA_WORKER_CENTER).' \quit \endif

-- ---- roles (cria se não existe; sempre reaplica a senha) ----
SELECT format('CREATE ROLE panduno_identity LOGIN NOSUPERUSER PASSWORD %L', :'senha_identity')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'panduno_identity') \gexec
SELECT format('ALTER ROLE panduno_identity LOGIN NOSUPERUSER PASSWORD %L', :'senha_identity') \gexec

SELECT format('CREATE ROLE panduno_prov LOGIN CREATEDB CREATEROLE NOSUPERUSER PASSWORD %L', :'senha_prov')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'panduno_prov') \gexec
SELECT format('ALTER ROLE panduno_prov LOGIN CREATEDB CREATEROLE NOSUPERUSER PASSWORD %L', :'senha_prov') \gexec

SELECT format('CREATE ROLE panduno_worker_center LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'senha_worker_center')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'panduno_worker_center') \gexec
SELECT format('ALTER ROLE panduno_worker_center LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'senha_worker_center') \gexec

-- ---- banco de identidade ----
SELECT 'CREATE DATABASE panduno_identity OWNER panduno_identity'
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'panduno_identity') \gexec

-- Mesmo padrão do infra/dev/init/01-roles.sh: ninguém conecta por herança.
REVOKE CONNECT ON DATABASE panduno FROM PUBLIC;
REVOKE CONNECT ON DATABASE panduno_identity FROM PUBLIC;
-- O banco de manutenção também: senão qualquer role de loja entraria por ele. Só o provisionamento precisa.
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE postgres TO panduno_prov;
GRANT CONNECT ON DATABASE panduno_identity TO panduno_identity;
GRANT CONNECT ON DATABASE panduno TO panduno_worker_center;

-- ---- Center: o worker só enxerga o que usa (src/worker/centro.ts) ----
\connect panduno
GRANT USAGE ON SCHEMA public TO panduno_worker_center;
-- Fila e registro de lojas: lê e atualiza (reserva do trabalho, status, destino do banco, versão do schema).
GRANT SELECT, UPDATE ON "TenantRegistry", "ProvisioningJob" TO panduno_worker_center;
-- Diário dos passos: cria a linha de cada passo e atualiza.
GRANT SELECT, INSERT, UPDATE ON "ProvisioningStep" TO panduno_worker_center;
-- Só leitura: dados do cliente, assinatura, plano, direitos por módulo e política aceita.
GRANT SELECT ON "Client", "Subscription", "Plan", "Module", "ModuleEntitlement", "CommercialPolicy", "PolicyAcceptance" TO panduno_worker_center;
-- Tudo o mais do Center (Setting com chaves da Stripe cifradas, User, Session, Lead...) continua fora do alcance dele.
-- Chamados de suporte (migração 20261130100000_chamados_suporte do Center): o worker leva os chamados do app para cá e traz de volta
-- as respostas e o status da equipe. UPDATE nos chamados e nas mensagens serve às bandeiras de cópia e ao status; os prints só entram.
-- Essas tabelas só existem depois que a central migrou: rode este arquivo de novo logo depois de subir a central nova.
GRANT SELECT, INSERT, UPDATE ON "SupportTicket", "SupportMessage" TO panduno_worker_center;
GRANT SELECT, INSERT ON "SupportAttachment" TO panduno_worker_center;
-- Inteligência artificial (migração 20261201090000_ia_configuracao do Center, ADR 0001): o worker copia a configuração para o app.
-- SÓ SELECT e só nesta tabela. A chave da API está cifrada com IA_ENCRYPTION_KEY, que o worker NÃO tem: ele copia o texto cifrado
-- sem abrir. O histórico (AiConfigMudanca) e a Setting continuam fora do alcance dele. Rode de novo depois de subir a central nova.
GRANT SELECT ON "AiConfig" TO panduno_worker_center;
-- Consumo de IA (migração 20261201110000_ia_consumo do Center): o worker grava o resumo por loja e por dia, só números.
GRANT SELECT, INSERT, UPDATE ON "AiConsumoDia" TO panduno_worker_center;
-- Recusa por teto (migração 20261201130000_ia_teto_recusa do Center): o worker leva a anotação do app, só números.
GRANT SELECT, INSERT, UPDATE ON "AiTetoRecusa" TO panduno_worker_center;
