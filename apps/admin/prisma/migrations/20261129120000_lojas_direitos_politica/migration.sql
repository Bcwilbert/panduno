-- CreateEnum
CREATE TYPE "TenantStatus" AS ENUM ('PREPARING', 'READY', 'ERROR', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "PassoStatus" AS ENUM ('PENDING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "EntitlementOrigem" AS ENUM ('TRIAL', 'PAGO');

-- CreateEnum
CREATE TYPE "EntitlementEstado" AS ENUM ('ATIVO', 'EXPIRADO', 'REVOGADO');

-- CreateTable
CREATE TABLE "TenantRegistry" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "status" "TenantStatus" NOT NULL DEFAULT 'PREPARING',
    "dbName" TEXT,
    "dbHost" TEXT,
    "schemaVersion" TEXT,
    "readyAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantRegistry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProvisioningJob" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "proximaTentativaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reservadoPor" TEXT,
    "reservadoAte" TIMESTAMP(3),
    "erro" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProvisioningJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProvisioningStep" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "passo" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "status" "PassoStatus" NOT NULL DEFAULT 'PENDING',
    "execucoes" INTEGER NOT NULL DEFAULT 0,
    "erro" TEXT,
    "iniciadoEm" TIMESTAMP(3),
    "concluidoEm" TIMESTAMP(3),

    CONSTRAINT "ProvisioningStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Module" (
    "id" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Module_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleEntitlement" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "origem" "EntitlementOrigem" NOT NULL,
    "estado" "EntitlementEstado" NOT NULL DEFAULT 'ATIVO',
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3),
    "subscriptionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModuleEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialPolicy" (
    "id" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT false,
    "multaModo" TEXT NOT NULL DEFAULT 'DESCONTO_MESES_RESTANTES',
    "mensalidadeReferenciaCentavos" INTEGER NOT NULL DEFAULT 11990,
    "multaTetoPercentualRestante" INTEGER NOT NULL DEFAULT 50,
    "reembolso" TEXT NOT NULL DEFAULT 'SEM_REEMBOLSO_PROPORCIONAL',
    "avisoPrevioDias" INTEGER NOT NULL DEFAULT 30,
    "retencaoComAvisoDias" INTEGER NOT NULL DEFAULT 30,
    "retencaoSemAvisoDias" INTEGER NOT NULL DEFAULT 0,
    "retencaoFiscalAnos" INTEGER NOT NULL DEFAULT 5,
    "notas" TEXT,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommercialPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyAcceptance" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "aceitoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origem" TEXT NOT NULL,

    CONSTRAINT "PolicyAcceptance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExclusaoProgramada" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "comAviso" BOOLEAN NOT NULL,
    "encerramentoEm" TIMESTAMP(3) NOT NULL,
    "acessoOperacionalAte" TIMESTAMP(3) NOT NULL,
    "exportacaoAte" TIMESTAMP(3),
    "exclusaoEm" TIMESTAMP(3) NOT NULL,
    "policyId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AGENDADA',
    "criadoPor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceladaEm" TIMESTAMP(3),

    CONSTRAINT "ExclusaoProgramada_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantRegistry_clientId_key" ON "TenantRegistry"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ProvisioningJob_idempotencyKey_key" ON "ProvisioningJob"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ProvisioningJob_status_proximaTentativaEm_idx" ON "ProvisioningJob"("status", "proximaTentativaEm");

-- CreateIndex
CREATE INDEX "ProvisioningJob_tenantId_idx" ON "ProvisioningJob"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ProvisioningStep_jobId_passo_key" ON "ProvisioningStep"("jobId", "passo");

-- CreateIndex
CREATE UNIQUE INDEX "Module_chave_key" ON "Module"("chave");

-- CreateIndex
CREATE INDEX "ModuleEntitlement_tenantId_estado_idx" ON "ModuleEntitlement"("tenantId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleEntitlement_tenantId_moduleId_origem_key" ON "ModuleEntitlement"("tenantId", "moduleId", "origem");

-- CreateIndex
CREATE UNIQUE INDEX "CommercialPolicy_versao_key" ON "CommercialPolicy"("versao");

-- CreateIndex
CREATE UNIQUE INDEX "PolicyAcceptance_subscriptionId_policyId_key" ON "PolicyAcceptance"("subscriptionId", "policyId");

-- CreateIndex
CREATE INDEX "ExclusaoProgramada_tenantId_idx" ON "ExclusaoProgramada"("tenantId");

-- CreateIndex
CREATE INDEX "ExclusaoProgramada_status_exclusaoEm_idx" ON "ExclusaoProgramada"("status", "exclusaoEm");

-- AddForeignKey
ALTER TABLE "TenantRegistry" ADD CONSTRAINT "TenantRegistry_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProvisioningJob" ADD CONSTRAINT "ProvisioningJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "TenantRegistry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProvisioningStep" ADD CONSTRAINT "ProvisioningStep_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ProvisioningJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleEntitlement" ADD CONSTRAINT "ModuleEntitlement_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "TenantRegistry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleEntitlement" ADD CONSTRAINT "ModuleEntitlement_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "Module"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyAcceptance" ADD CONSTRAINT "PolicyAcceptance_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyAcceptance" ADD CONSTRAINT "PolicyAcceptance_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "CommercialPolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExclusaoProgramada" ADD CONSTRAINT "ExclusaoProgramada_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "TenantRegistry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Dados iniciais: os dois módulos previstos e a versão 1 da política comercial (valores da seção 03 do PRD).
INSERT INTO "Module" ("id", "chave", "nome") VALUES
  ('mod_checklists', 'CHECKLISTS', 'Checklists e planos de ação'),
  ('mod_whatsapp', 'WHATSAPP', 'Notificações por WhatsApp');

INSERT INTO "CommercialPolicy" ("id", "versao", "ativa", "notas") VALUES
  ('pol_v1', 1, true, 'Versão inicial. Valores configuráveis; revisar com o negócio antes de vender.');
