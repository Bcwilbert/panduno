-- CreateEnum
CREATE TYPE "EstadoModelo" AS ENUM ('ATIVO', 'ARQUIVADO');

-- CreateEnum
CREATE TYPE "TipoItem" AS ENUM ('SIM_NAO', 'TEXTO', 'ESCOLHA', 'NUMERO', 'CONTAGEM', 'FOTO');

-- CreateEnum
CREATE TYPE "Exigencia" AS ENUM ('OBRIGATORIO', 'OPCIONAL', 'CRITICO');

-- CreateEnum
CREATE TYPE "Aplicabilidade" AS ENUM ('SETOR', 'EQUIPAMENTO');

-- CreateEnum
CREATE TYPE "Recorrencia" AS ENUM ('PONTUAL', 'DIARIA', 'SEMANAL');

-- CreateEnum
CREATE TYPE "EstadoExecucao" AS ENUM ('PREVISTA', 'ABERTA', 'EM_EXECUCAO', 'ENVIADA', 'EM_REVISAO', 'ENCERRADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "EstadoResposta" AS ENUM ('RESPONDIDA', 'EM_BRANCO');

-- CreateEnum
CREATE TYPE "TipoRevisao" AS ENUM ('PARECER_FOTO', 'DECISAO_ITEM', 'PEDIDO_FOTO');

-- CreateEnum
CREATE TYPE "Veredito" AS ENUM ('PASSED', 'FAILED', 'INCONCLUSIVE');

-- CreateEnum
CREATE TYPE "EstadoAcao" AS ENUM ('ABERTA', 'EM_ANDAMENTO', 'AGUARDANDO_CONFERENCIA', 'VERIFICADA');

-- CreateEnum
CREATE TYPE "TipoEventoAcao" AS ENUM ('ABERTA', 'INICIADA', 'REATRIBUIDA', 'PROVA_ENVIADA', 'DEVOLVIDA', 'VERIFICADA');

-- CreateTable
CREATE TABLE "ChecklistTemplate" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "sectorId" TEXT NOT NULL,
    "estado" "EstadoModelo" NOT NULL DEFAULT 'ATIVO',
    "arquivadoEm" TIMESTAMP(3),
    "criadoPor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChecklistTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemplateVersion" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "objetivo" TEXT NOT NULL DEFAULT '',
    "publicadaEm" TIMESTAMP(3),
    "publicadaPor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemplateItem" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "instrucao" TEXT,
    "tipo" "TipoItem" NOT NULL,
    "exigencia" "Exigencia" NOT NULL DEFAULT 'OBRIGATORIO',
    "unidade" TEXT,
    "casas" INTEGER NOT NULL DEFAULT 0,
    "minimo" DECIMAL(18,6),
    "maximo" DECIMAL(18,6),
    "esperada" BOOLEAN,
    "opcoes" TEXT[],
    "opcoesAceitas" TEXT[],
    "revisaoHumana" BOOLEAN NOT NULL DEFAULT false,
    "fotoMin" INTEGER NOT NULL DEFAULT 0,
    "fotoMax" INTEGER NOT NULL DEFAULT 0,
    "fotoInstrucao" TEXT,
    "aplicabilidade" "Aplicabilidade" NOT NULL DEFAULT 'SETOR',
    "categoriaEquip" TEXT,
    "excluiEquipamento" TEXT[],

    CONSTRAINT "TemplateItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Schedule" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "sectorId" TEXT NOT NULL,
    "recorrencia" "Recorrencia" NOT NULL,
    "diasSemana" INTEGER[],
    "dataPontual" TEXT,
    "inicioHora" TEXT NOT NULL,
    "prazoHora" TEXT NOT NULL,
    "fuso" TEXT NOT NULL,
    "responsavelId" TEXT,
    "inicioVigencia" TEXT NOT NULL,
    "fimVigencia" TEXT,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "criadoPor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleException" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "motivo" TEXT,
    "criadoPor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduleException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Execution" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT,
    "pedidoChave" TEXT,
    "sectorId" TEXT NOT NULL,
    "templateVersionId" TEXT,
    "codigo" TEXT,
    "nomeModelo" TEXT,
    "versaoModelo" INTEGER,
    "diaOperacional" TEXT NOT NULL,
    "fuso" TEXT NOT NULL,
    "previstoEm" TIMESTAMP(3) NOT NULL,
    "prazoEm" TIMESTAMP(3) NOT NULL,
    "estado" "EstadoExecucao" NOT NULL DEFAULT 'PREVISTA',
    "responsavelId" TEXT,
    "assumidaPor" TEXT,
    "assumidaEm" TIMESTAMP(3),
    "abertaEm" TIMESTAMP(3),
    "enviadoEm" TIMESTAMP(3),
    "enviadoPor" TEXT,
    "envioChave" TEXT,
    "encerradoEm" TIMESTAMP(3),
    "atrasadaEm" TIMESTAMP(3),
    "canceladaEm" TIMESTAMP(3),
    "canceladaPor" TEXT,
    "canceladaMotivo" TEXT,
    "resumo" JSONB,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Execution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SnapshotItem" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "sourceItemId" TEXT,
    "ordem" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "equipmentId" TEXT,
    "equipamentoNome" TEXT,
    "titulo" TEXT NOT NULL,
    "instrucao" TEXT,
    "tipo" "TipoItem" NOT NULL,
    "exigencia" "Exigencia" NOT NULL,
    "unidade" TEXT,
    "casas" INTEGER NOT NULL DEFAULT 0,
    "minimo" DECIMAL(18,6),
    "maximo" DECIMAL(18,6),
    "esperada" BOOLEAN,
    "opcoes" TEXT[],
    "opcoesAceitas" TEXT[],
    "revisaoHumana" BOOLEAN NOT NULL DEFAULT false,
    "fotoMin" INTEGER NOT NULL DEFAULT 0,
    "fotoMax" INTEGER NOT NULL DEFAULT 0,
    "fotoInstrucao" TEXT,
    "aplicavel" BOOLEAN NOT NULL DEFAULT true,
    "motivoInaplicavel" TEXT,
    "versaoResposta" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SnapshotItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResponseRevision" (
    "id" TEXT NOT NULL,
    "snapshotItemId" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "estado" "EstadoResposta" NOT NULL,
    "booleano" BOOLEAN,
    "texto" TEXT,
    "escolha" TEXT,
    "numero" DECIMAL(18,6),
    "unidade" TEXT,
    "inteiro" INTEGER,
    "observacao" TEXT,
    "respondidoPor" TEXT NOT NULL,
    "respondidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResponseRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evidence" (
    "id" TEXT NOT NULL,
    "snapshotItemId" TEXT NOT NULL,
    "versaoResposta" INTEGER NOT NULL,
    "chave" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "hashSha256" TEXT NOT NULL,
    "enviadoPor" TEXT NOT NULL,
    "enviadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "substituidaPorId" TEXT,
    "exemplo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "snapshotItemId" TEXT NOT NULL,
    "tipo" "TipoRevisao" NOT NULL,
    "evidenceId" TEXT,
    "versaoResposta" INTEGER NOT NULL,
    "decisao" "Veredito",
    "vereditoOriginal" "Veredito",
    "motivo" TEXT,
    "instrucao" TEXT,
    "destinatarioId" TEXT,
    "atendidoEm" TIMESTAMP(3),
    "revisorId" TEXT NOT NULL,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Action" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "snapshotItemId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "problema" TEXT NOT NULL,
    "causa" TEXT,
    "automatica" BOOLEAN NOT NULL DEFAULT false,
    "responsavelId" TEXT NOT NULL,
    "prazoEm" TIMESTAMP(3) NOT NULL,
    "estado" "EstadoAcao" NOT NULL DEFAULT 'ABERTA',
    "abertaPor" TEXT,
    "corretorId" TEXT,
    "intervencao" TEXT,
    "verificadaPor" TEXT,
    "verificadaEm" TIMESTAMP(3),
    "versao" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Action_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActionEvidence" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "hashSha256" TEXT NOT NULL,
    "enviadoPor" TEXT NOT NULL,
    "enviadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usadaEm" TIMESTAMP(3),
    "exemplo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ActionEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActionEvent" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "tipo" "TipoEventoAcao" NOT NULL,
    "atorId" TEXT,
    "texto" TEXT,
    "de" "EstadoAcao",
    "para" "EstadoAcao" NOT NULL,
    "versao" INTEGER NOT NULL,
    "chave" TEXT,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChecklistTemplate_sectorId_idx" ON "ChecklistTemplate"("sectorId");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateVersion_templateId_numero_key" ON "TemplateVersion"("templateId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateItem_versionId_ordem_key" ON "TemplateItem"("versionId", "ordem");

-- CreateIndex
CREATE INDEX "Schedule_templateId_idx" ON "Schedule"("templateId");

-- CreateIndex
CREATE INDEX "Schedule_sectorId_idx" ON "Schedule"("sectorId");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduleException_scheduleId_data_key" ON "ScheduleException"("scheduleId", "data");

-- CreateIndex
CREATE UNIQUE INDEX "Execution_pedidoChave_key" ON "Execution"("pedidoChave");

-- CreateIndex
CREATE UNIQUE INDEX "Execution_envioChave_key" ON "Execution"("envioChave");

-- CreateIndex
CREATE INDEX "Execution_estado_prazoEm_idx" ON "Execution"("estado", "prazoEm");

-- CreateIndex
CREATE INDEX "Execution_sectorId_diaOperacional_idx" ON "Execution"("sectorId", "diaOperacional");

-- CreateIndex
CREATE UNIQUE INDEX "Execution_scheduleId_previstoEm_key" ON "Execution"("scheduleId", "previstoEm");

-- CreateIndex
CREATE INDEX "SnapshotItem_equipmentId_idx" ON "SnapshotItem"("equipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "SnapshotItem_executionId_ordem_key" ON "SnapshotItem"("executionId", "ordem");

-- CreateIndex
CREATE UNIQUE INDEX "ResponseRevision_snapshotItemId_versao_key" ON "ResponseRevision"("snapshotItemId", "versao");

-- CreateIndex
CREATE UNIQUE INDEX "Evidence_chave_key" ON "Evidence"("chave");

-- CreateIndex
CREATE INDEX "Evidence_snapshotItemId_idx" ON "Evidence"("snapshotItemId");

-- CreateIndex
CREATE INDEX "Review_snapshotItemId_em_idx" ON "Review"("snapshotItemId", "em");

-- CreateIndex
CREATE UNIQUE INDEX "Action_snapshotItemId_key" ON "Action"("snapshotItemId");

-- CreateIndex
CREATE INDEX "Action_estado_prazoEm_idx" ON "Action"("estado", "prazoEm");

-- CreateIndex
CREATE UNIQUE INDEX "Action_executionId_snapshotItemId_key" ON "Action"("executionId", "snapshotItemId");

-- CreateIndex
CREATE UNIQUE INDEX "ActionEvidence_chave_key" ON "ActionEvidence"("chave");

-- CreateIndex
CREATE INDEX "ActionEvidence_actionId_idx" ON "ActionEvidence"("actionId");

-- CreateIndex
CREATE INDEX "ActionEvent_actionId_em_idx" ON "ActionEvent"("actionId", "em");

-- CreateIndex
CREATE UNIQUE INDEX "ActionEvent_actionId_chave_key" ON "ActionEvent"("actionId", "chave");

-- AddForeignKey
ALTER TABLE "ChecklistTemplate" ADD CONSTRAINT "ChecklistTemplate_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "Sector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemplateItem" ADD CONSTRAINT "TemplateItem_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "TemplateVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ChecklistTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "Sector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleException" ADD CONSTRAINT "ScheduleException_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "Sector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "TemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SnapshotItem" ADD CONSTRAINT "SnapshotItem_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResponseRevision" ADD CONSTRAINT "ResponseRevision_snapshotItemId_fkey" FOREIGN KEY ("snapshotItemId") REFERENCES "SnapshotItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_snapshotItemId_fkey" FOREIGN KEY ("snapshotItemId") REFERENCES "SnapshotItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_snapshotItemId_fkey" FOREIGN KEY ("snapshotItemId") REFERENCES "SnapshotItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Action" ADD CONSTRAINT "Action_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Action" ADD CONSTRAINT "Action_snapshotItemId_fkey" FOREIGN KEY ("snapshotItemId") REFERENCES "SnapshotItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionEvidence" ADD CONSTRAINT "ActionEvidence_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "Action"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionEvent" ADD CONSTRAINT "ActionEvent_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "Action"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Fuso da loja: lojas abertas antes desta migração ainda não tinham a configuração.
INSERT INTO "TenantSetting" ("key", "value", "updatedAt") VALUES ('fuso_horario', 'America/Sao_Paulo', CURRENT_TIMESTAMP) ON CONFLICT ("key") DO NOTHING;
